// Find Support enquiries. A member of the public who searched may leave a phone number or email,
// with explicit consent, so the organisations matching that search can get back to them.
//
// - Not a report: nothing here touches PublicReport, SupportRequest or Referral.
// - Sent only to verified organisations that accept public enquiries and offer a matching public
//   service, at most MAX_RECIPIENTS of them, in the order the person saw them.
// - Each organisation sees its own copy only, never who else received the enquiry.
import type { EnquiryStatus, Prisma } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { notFound } from '../utils/errors.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { WORKSPACE } from '../utils/links.js';
import { audit } from './audit.service.js';
import { searchOrder, searchWhere } from './publicServices.service.js';
import type { OrgUser } from '../types/auth.js';
import type { enquiryBody } from '../validators/publicServices.validators.js';
import type { enquiryListQuery, enquiryUpdateBody } from '../validators/enquiry.validators.js';

export const MAX_RECIPIENTS = 25;
/** Services read to find the first MAX_RECIPIENTS distinct organisations. */
const SERVICE_SCAN = 500;

export const enquiryLink = (type: keyof typeof WORKSPACE) => `${WORKSPACE[type]}/enquiries`;

export async function sendEnquiry(input: z.infer<typeof enquiryBody>) {
  const services = await prisma.service.findMany({
    where: { AND: [searchWhere(input.search), { organization: { acceptsPublicEnquiries: true } }] },
    orderBy: searchOrder(input.search),
    take: SERVICE_SCAN,
    select: { id: true, organization: { select: { id: true, name: true, type: true } } },
  });

  // Distinct organisations, in result order, each with the services of theirs that matched.
  const byOrg = new Map<string, { id: string; name: string; type: keyof typeof WORKSPACE; serviceIds: string[] }>();
  for (const s of services) {
    const o = byOrg.get(s.organization.id);
    if (o) o.serviceIds.push(s.id);
    else if (byOrg.size < MAX_RECIPIENTS) byOrg.set(s.organization.id, { ...s.organization, serviceIds: [s.id] });
  }
  const recipients = [...byOrg.values()];
  // Nobody to send to: store nothing.
  if (recipients.length === 0) return { id: null, sentTo: 0, organisations: [] };

  const enquiry = await prisma.$transaction(async (tx) => {
    const e = await tx.supportEnquiry.create({
      data: {
        name: input.name ?? null, phone: input.phone ?? null, email: input.email ?? null, message: input.message ?? null,
        criteria: input.search as Prisma.InputJsonValue, consentedAt: new Date(),
        recipients: { create: recipients.map((r) => ({ organizationId: r.id, serviceIds: r.serviceIds })) },
      },
      select: { id: true },
    });
    const users = await tx.user.findMany({ where: { organizationId: { in: recipients.map((r) => r.id) }, isActive: true }, select: { id: true, organizationId: true } });
    const typeOf = new Map(recipients.map((r) => [r.id, r.type]));
    if (users.length) {
      await tx.notification.createMany({
        data: users.map((u) => ({
          userId: u.id, type: 'PUBLIC_ENQUIRY', title: 'Someone asked to be contacted',
          message: 'A person searching Find Support matched your services and left their contact details.',
          link: enquiryLink(typeOf.get(u.organizationId!)!),
        })),
      });
    }
    // No contact details in the audit log.
    await audit(tx, { actorId: null, action: 'enquiry.sent', entityType: 'SupportEnquiry', entityId: e.id, metadata: { recipients: recipients.length } });
    return e;
  });
  return { id: enquiry.id, sentTo: recipients.length, organisations: recipients.map((r) => ({ id: r.id, name: r.name })) };
}

const recipientSelect = {
  id: true, status: true, note: true, respondedAt: true, createdAt: true, updatedAt: true, serviceIds: true,
  enquiry: { select: { name: true, phone: true, email: true, message: true, criteria: true, consentedAt: true } },
} satisfies Prisma.SupportEnquiryRecipientSelect;

/** The caller's organisation's enquiries, newest first, with the names of its services that matched. */
export async function listEnquiries(q: z.infer<typeof enquiryListQuery>, user: OrgUser) {
  const where: Prisma.SupportEnquiryRecipientWhereInput = { organizationId: user.organizationId, ...(q.status && { status: q.status }) };
  const [rows, total, counts] = await Promise.all([
    prisma.supportEnquiryRecipient.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q), select: recipientSelect }),
    prisma.supportEnquiryRecipient.count({ where }),
    prisma.supportEnquiryRecipient.groupBy({ by: ['status'], where: { organizationId: user.organizationId }, _count: { _all: true } }),
  ]);
  const serviceIds = [...new Set(rows.flatMap((r) => r.serviceIds))];
  const services = await prisma.service.findMany({ where: { id: { in: serviceIds }, organizationId: user.organizationId }, select: { id: true, name: true, category: true } });
  const byId = new Map(services.map((s) => [s.id, s]));
  return {
    items: rows.map(({ serviceIds: ids, ...r }) => ({ ...r, services: ids.map((id) => byId.get(id)).filter((s) => !!s) })),
    meta: { ...pageMeta(q, total), countsByStatus: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) as Partial<Record<EnquiryStatus, number>> },
  };
}

export async function updateEnquiry(id: string, input: z.infer<typeof enquiryUpdateBody>, user: OrgUser, ip?: string) {
  const current = await prisma.supportEnquiryRecipient.findFirst({ where: { id, organizationId: user.organizationId }, select: { id: true, status: true, respondedAt: true } });
  if (!current) throw notFound('Enquiry');
  const updated = await prisma.supportEnquiryRecipient.update({
    where: { id },
    data: {
      status: input.status,
      ...(input.note !== undefined && { note: input.note }),
      ...(input.status !== 'NEW' && !current.respondedAt && { respondedAt: new Date() }),
    },
    select: recipientSelect,
  });
  await audit(prisma, { actorId: user.id, action: 'enquiry.updated', entityType: 'SupportEnquiryRecipient', entityId: id, ipAddress: ip, metadata: { from: current.status, to: input.status } });
  return updated;
}
