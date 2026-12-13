import type { Prisma, ReferralStatus } from '@prisma/client';
import type { z } from 'zod';
import { links } from '../utils/links.js';
import { prisma } from '../lib/prisma.js';
import { conflict, invalidState, notFound } from '../utils/errors.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { directContext, directContextSelect } from './referralContext.js';
import { describeFiles } from './file.service.js';
import { audit } from './audit.service.js';
import { notifyOrganization } from './notification.service.js';
import { syncRequestStatus } from './supportRequest.service.js';
import { recordWorkflowEvent } from './workflow.service.js';
import type { OrgUser } from '../types/auth.js';
import type { adminReferralListQuery, referralListQuery } from '../validators/supportRequest.validators.js';

/**
 * What an NGO may see about a support request. Reporter identity and contact details stay with
 * the CBO; the NGO gets the need, location and the coordinating CBO's contact.
 */
const ngoRequestSelect = {
  id: true, referenceNumber: true, title: true, description: true, category: true, district: true, community: true,
  peopleAffected: true, urgency: true, requiredServices: true, status: true, responseDeadline: true, createdAt: true,
  subcounty: true, expectedAssistanceDate: true, additionalInformation: true, documentIds: true,
  cbo: { select: { id: true, name: true, email: true, phone: true, district: true } },
} satisfies Prisma.SupportRequestSelect;

// Alternative links and file IDs are for the referring CBO. Receiving NGOs get authorized file
// descriptors on the detail endpoint, without identifiers belonging to other referrals.
function providerFields<T extends { alternativeForId: string | null; documentIds: string[] }>(row: T) {
  const { alternativeForId: _alternative, documentIds: _documents, ...visible } = row;
  return visible;
}

// Every query below is scoped by ngoId = the caller's organisation: an NGO can only ever reach its own referrals.

export async function listReferrals(q: z.infer<typeof referralListQuery>, user: OrgUser) {
  const where: Prisma.ReferralWhereInput = {
    ngoId: user.organizationId,
    ...(q.status && { status: { in: q.status } }),
    ...(q.category && { OR: [{ supportRequest: { category: q.category } }, { category: q.category }] }),
  };
  const [items, total] = await Promise.all([
    prisma.referral.findMany({
      where,
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q),
      include: { cbo: directContextSelect.cbo, service: { select: { name: true } }, supportRequest: { select: ngoRequestSelect }, intervention: { select: { id: true, status: true, progress: true } } },
    }),
    prisma.referral.count({ where }),
  ]);
  return { items: items.map((row) => ({ ...providerFields(row), directCase: directContext(row) })), meta: pageMeta(q, total) };
}

export async function getReferral(id: string, user: OrgUser) {
  const referral = await prisma.referral.findFirst({
    where: { id, ngoId: user.organizationId },
    include: {
      supportRequest: { select: ngoRequestSelect },
      cbo: directContextSelect.cbo,
      service: { select: { name: true } },
      followUps: { orderBy: { createdAt: 'desc' }, select: { id: true, message: true, createdAt: true } },
      respondedBy: { select: { id: true, fullName: true } },
      intervention: { include: { updates: { orderBy: { createdAt: 'desc' }, include: { author: { select: { id: true, fullName: true } } } } } },
    },
  });
  if (!referral) throw notFound('Referral');
  const documents = referral.consentedAt && referral.status !== 'CANCELLED' ? await describeFiles(prisma, referral.documentIds) : [];
  return { ...providerFields(referral), documents, directCase: directContext(referral) };
}

/** NGOs can respond while a referral is pending or waiting on information; the decision is then final. */
const RESPONDABLE: ReferralStatus[] = ['PENDING', 'MORE_INFORMATION_REQUIRED'];

type Response =
  | { kind: 'accept'; note?: string }
  | { kind: 'decline'; reason: string }
  | { kind: 'request-information'; message: string };

export async function respond(id: string, response: Response, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const referral = await tx.referral.findFirst({
      where: { id, ngoId: user.organizationId },
      include: { supportRequest: { select: { id: true, referenceNumber: true, title: true, cboId: true, status: true } } },
    });
    if (!referral) throw notFound('Referral');
    if (!RESPONDABLE.includes(referral.status)) throw invalidState(`This referral has already been ${referral.status.toLowerCase()}`);
    if (referral.supportRequest?.status === 'RESOLVED' || referral.supportRequest?.status === 'CLOSED') {
      throw invalidState('This support request has already been resolved');
    }

    const base = { respondedAt: new Date(), respondedById: user.id };
    const data: Prisma.ReferralUncheckedUpdateManyInput =
      response.kind === 'accept'
        ? { ...base, status: 'ACCEPTED', responseNote: response.note ?? null }
        : response.kind === 'decline'
          ? { ...base, status: 'DECLINED', declineReason: response.reason }
          : { ...base, status: 'MORE_INFORMATION_REQUIRED', informationRequest: response.message, informationReply: null };

    // Only this NGO's row changes; other NGOs' referrals for the same request are untouched.
    const changed = await tx.referral.updateMany({ where: { id, status: referral.status, updatedAt: referral.updatedAt }, data });
    if (!changed.count) throw conflict('The referral changed. Refresh it and try again.');
    const updated = await tx.referral.findUniqueOrThrow({ where: { id } });
    if (referral.supportRequestId) await syncRequestStatus(tx, referral.supportRequestId);

    const ngo = await tx.organization.findUniqueOrThrow({ where: { id: user.organizationId }, select: { name: true } });
    const verb = { accept: 'accepted', decline: 'declined', 'request-information': 'asked for more information on' }[response.kind];
    const cboId = referral.supportRequest?.cboId ?? referral.cboId;
    if (!cboId) throw invalidState('Referral owner is missing');
    await notifyOrganization(tx, cboId, {
      type: `REFERRAL_${updated.status}`,
      title: `${ngo.name} responded`,
      message: `${ngo.name} ${verb} ${referral.supportRequest?.referenceNumber ?? "your direct referral"}.`,
      link: referral.supportRequestId ? links.cboSupportRequest(referral.supportRequestId) : links.cboDirectReferral(id),
    });
    await audit(tx, { actorId: user.id, action: `referral.${response.kind.replace('-', '_')}`, entityType: 'Referral', entityId: id, ipAddress: ip, metadata: { status: updated.status } });
    const eventType = response.kind === 'accept' ? 'REFERRAL_ACCEPTED' : response.kind === 'decline' ? 'REFERRAL_DECLINED' : 'INFORMATION_REQUESTED';
    await recordWorkflowEvent(tx, {
      type: eventType,
      idempotencyKey: `${eventType}:${id}:${(updated.respondedAt ?? updated.updatedAt).toISOString()}`,
      organizationId: cboId,
      actorId: user.id,
      supportRequestId: referral.supportRequestId,
      referralId: id,
    });
    return providerFields(updated);
  });
}

/**
 * Administrator referral monitoring: every referral's state and timing across the platform.
 * Carries the support request's reference and routing only, not the report's reporter details.
 */
export async function adminListReferrals(q: z.infer<typeof adminReferralListQuery>) {
  const and: Prisma.ReferralWhereInput[] = [];
  if (q.status) and.push({ status: { in: q.status } });
  if (q.ngoId) and.push({ ngoId: q.ngoId });
  if (q.cboId) and.push({ OR: [{ supportRequest: { cboId: q.cboId } }, { cboId: q.cboId }] });
  if (q.category) and.push({ OR: [{ supportRequest: { category: q.category } }, { category: q.category }] });
  if (q.overdue) and.push({ status: { in: ['PENDING', 'MORE_INFORMATION_REQUIRED'] }, supportRequest: { responseDeadline: { lt: new Date() } } });
  if (q.search) {
    const s = { contains: q.search, mode: 'insensitive' as const };
    and.push({ OR: [{ supportRequest: { referenceNumber: s } }, { supportRequest: { title: s } }, { ngo: { name: s } }, { supportRequest: { cbo: { name: s } } }, { caseReference: s }, { cbo: { name: s } }] });
  }
  const where: Prisma.ReferralWhereInput = { AND: and };
  const [items, total, byStatus] = await Promise.all([
    prisma.referral.findMany({
      where,
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q),
      select: {
        ...directContextSelect, status: true, createdAt: true, updatedAt: true, respondedAt: true, declineReason: true, informationRequest: true,
        ngo: { select: { id: true, name: true, type: true } },
        supportRequest: {
          select: {
            id: true, referenceNumber: true, title: true, category: true, urgency: true, district: true, status: true, responseDeadline: true,
            cbo: { select: { id: true, name: true } },
          },
        },
        intervention: { select: { id: true, status: true, progress: true } },
      },
    }),
    prisma.referral.count({ where }),
    prisma.referral.groupBy({ by: ['status'], where, _count: { _all: true } }),
  ]);
  const now = Date.now();
  return {
    items: items.map((r) => ({
      ...r,
      directCase: directContext(r),
      overdue: (r.status === 'PENDING' || r.status === 'MORE_INFORMATION_REQUIRED') && !!r.supportRequest?.responseDeadline && r.supportRequest.responseDeadline.getTime() < now,
    })),
    meta: { ...pageMeta(q, total), countsByStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count._all])) as Partial<Record<ReferralStatus, number>> },
  };
}
