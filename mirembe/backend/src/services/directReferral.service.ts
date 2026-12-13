import { Prisma, ReferralStatus, SupportCategory, Urgency } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { badRequest, conflict, invalidState, notFound } from '../utils/errors.js';
import { links, PROVIDER_TYPES } from '../utils/links.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { optionalText, recordId } from '../validators/common.js';
import { referralListQuery } from '../validators/supportRequest.validators.js';
import { audit } from './audit.service.js';
import { recordWorkflowEvent } from './workflow.service.js';
import { assertOwnFiles, describeFiles } from './file.service.js';
import { notifyOrganization } from './notification.service.js';
import type { OrgUser } from '../types/auth.js';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
export const messageBody = z.object({ message: text(3, 2000) });
export const createDirectBody = z.object({
  caseReference: text(2, 120).transform((value) => value.replace(/\s+/g, ' ').toUpperCase()),
  category: z.enum(SupportCategory), ngoId: recordId(), serviceId: recordId(),
  reason: text(5, 2000), needDescription: text(10, 4000),
  district: text(2, 80), subcounty: text(2, 80), community: text(2, 120),
  urgency: z.enum(Urgency), peopleAffected: z.number().int().min(1).max(100000),
  preferredDate: z.iso.date().transform((date) => new Date(date + 'T00:00:00Z')),
  documentIds: z.array(recordId()).max(10).default([]),
  consent: z.literal(true), message: optionalText(2000), alternativeForId: recordId().optional(),
});

const ngoSelect = { id: true, name: true, type: true } as const;
const serviceSelect = { id: true, name: true, category: true } as const;
const own = (user: OrgUser) => ({ origin: 'DIRECT_REFERRAL' as const, cboId: user.organizationId });
const view = {
  ngo: { select: ngoSelect }, service: { select: serviceSelect },
  intervention: { select: { status: true, progress: true, assistanceProvided: true } },
} satisfies Prisma.ReferralInclude;

export async function listDirect(q: z.infer<typeof referralListQuery> & { search?: string; followedUp?: boolean }, user: OrgUser) {
  const where: Prisma.ReferralWhereInput = {
    ...own(user), category: q.category,
    ...(q.status && { status: { in: q.status } }),
    ...(q.followedUp && { AND: [{ OR: [{ followUps: { some: {} } }, { status: 'MORE_INFORMATION_REQUIRED' }] }] }),
    ...(q.search && { OR: [
      { caseReference: { contains: q.search, mode: 'insensitive' } },
      { ngo: { name: { contains: q.search, mode: 'insensitive' } } },
    ] }),
  };
  const [items, total] = await Promise.all([
    prisma.referral.findMany({ where, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q),
      include: { ...view, _count: { select: { followUps: true } } } }),
    prisma.referral.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

export async function getDirect(id: string, user: OrgUser) {
  const row = await prisma.referral.findFirst({
    where: { id, ...own(user) },
    include: {
      ...view,
      followUps: { orderBy: { createdAt: 'desc' }, select: { id: true, message: true, createdAt: true, author: { select: { fullName: true } } } },
      alternatives: { select: { id: true, status: true, ngo: { select: ngoSelect } } },
    },
  });
  if (!row) throw notFound('Referral');
  const [files, history] = await Promise.all([
    describeFiles(prisma, row.documentIds),
    prisma.auditLog.findMany({ where: { entityType: 'Referral', entityId: id },
      orderBy: { createdAt: 'asc' }, select: { id: true, action: true, createdAt: true } }),
  ]);
  return { ...row, files, history };
}

export async function listDirectProviders(category: SupportCategory) {
  return prisma.organization.findMany({
    where: { type: { in: PROVIDER_TYPES }, verificationStatus: 'VERIFIED', services: { some: { isActive: true, category } } },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, type: true, district: true, services: { where: { isActive: true, category }, orderBy: { name: 'asc' }, select: serviceSelect } },
  });
}

export async function createDirect(input: z.infer<typeof createDirectBody>, user: OrgUser, ip?: string) {
  const { consent, alternativeForId, ngoId, serviceId, documentIds, ...details } = input;
  // Consent is checked at the service boundary as well as by the HTTP validator.
  if (!consent) throw badRequest('Consent is required to share this referral');
  try {
    return await prisma.$transaction(async (tx) => {
      const provider = await tx.service.findFirst({
        where: { id: serviceId, organizationId: ngoId, isActive: true, category: details.category,
          organization: { type: { in: PROVIDER_TYPES }, verificationStatus: 'VERIFIED' } }, select: { id: true, organization: { select: { type: true } } },
      });
      if (!provider) throw badRequest('Choose an active service offered by the selected verified NGO or rehabilitation centre');
      if (alternativeForId) {
        const original = await tx.referral.findFirst({ where: { id: alternativeForId, ...own(user) } });
        if (!original) throw notFound('Referral');
        if (original.status !== 'DECLINED') throw invalidState('An alternative referral requires a declined referral');
        if (original.ngoId === ngoId || original.caseReference !== details.caseReference) {
          throw badRequest('Choose a different organisation for the same case reference');
        }
      }
      const files = await assertOwnFiles(tx, user.organizationId, documentIds, 'DIRECT_REFERRAL');
      const referral = await tx.referral.create({
        data: { ...details, ...own(user), ngoId, serviceId, alternativeForId,
          documentIds: files, consentedAt: new Date(), dispatchedById: user.id },
      });
      await audit(tx, { actorId: user.id, action: alternativeForId ? 'referral.alternative_created' : 'referral.direct_created',
        entityType: 'Referral', entityId: referral.id, ipAddress: ip, metadata: { ngoId, alternativeForId: alternativeForId ?? null } });
      if (alternativeForId) await audit(tx, { actorId: user.id, action: 'referral.alternative_sent', entityType: 'Referral',
        entityId: alternativeForId, ipAddress: ip, metadata: { referralId: referral.id, ngoId } });
      await recordWorkflowEvent(tx, {
        type: 'REFERRAL_SUBMITTED', idempotencyKey: `referral-submitted:${referral.id}`, organizationId: user.organizationId,
        actorId: user.id, referralId: referral.id,
        task: { kind: 'FOLLOW_UP', idempotencyKey: `direct-follow-up:${referral.id}` },
      });
      await notifyOrganization(tx, ngoId, { type: 'REFERRAL_RECEIVED', title: 'New direct referral',
        message: 'A community-based organisation sent you a direct referral.', link: links.referral(provider.organization.type, referral.id) });
      return referral;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw conflict('This organisation already has a direct referral for this case reference');
    }
    throw error;
  }
}

export async function followUp(id: string, message: string, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const referral = await tx.referral.findFirst({ where: { id, ...own(user) } });
    if (!referral) throw notFound('Referral');
    const open: ReferralStatus[] = ['PENDING', 'MORE_INFORMATION_REQUIRED', 'ACCEPTED'];
    if (!open.includes(referral.status)) throw invalidState('This referral is closed to follow-ups');
    // Lock the referral through a conditional update so a simultaneous withdrawal or response cannot be overwritten.
    const answering = referral.status === 'MORE_INFORMATION_REQUIRED';
    const changed = await tx.referral.updateMany({
      where: { id, status: referral.status, updatedAt: referral.updatedAt },
      data: answering ? { status: 'PENDING', informationReply: message } : { updatedAt: new Date() },
    });
    if (!changed.count) throw conflict('The referral changed. Refresh it and try again.');
    const item = await tx.referralFollowUp.create({ data: { referralId: id, authorId: user.id, message } });
    await audit(tx, { actorId: user.id, action: answering ? 'referral.information_provided' : 'referral.followed_up',
      entityType: 'Referral', entityId: id, ipAddress: ip, metadata: { followUpId: item.id } });
    await notifyOrganization(tx, referral.ngoId, { type: answering ? 'INFORMATION_PROVIDED' : 'REFERRAL_FOLLOW_UP',
      title: answering ? 'Referral information provided' : 'Direct referral follow-up',
      message: 'The referring CBO sent a message.', link: links.referral('NGO', id) });
    return item;
  });
}
