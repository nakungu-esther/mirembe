import type { Prisma, ReferralStatus } from '@prisma/client';
import type { z } from 'zod';
import { links } from '../utils/links.js';
import { prisma } from '../lib/prisma.js';
import { invalidState, notFound } from '../utils/errors.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { audit } from './audit.service.js';
import { notifyOrganization } from './notification.service.js';
import { syncRequestStatus } from './supportRequest.service.js';
import type { OrgUser } from '../types/auth.js';
import type { referralListQuery } from '../validators/supportRequest.validators.js';

/**
 * What an NGO may see about a support request. Reporter identity and contact details stay with
 * the CBO; the NGO gets the need, location and the coordinating CBO's contact.
 */
const ngoRequestSelect = {
  id: true, referenceNumber: true, title: true, description: true, category: true, district: true, community: true,
  peopleAffected: true, urgency: true, requiredServices: true, status: true, responseDeadline: true, createdAt: true,
  cbo: { select: { id: true, name: true, email: true, phone: true, district: true } },
} satisfies Prisma.SupportRequestSelect;

// Every query below is scoped by ngoId = the caller's organisation: an NGO can only ever reach its own referrals.

export async function listReferrals(q: z.infer<typeof referralListQuery>, user: OrgUser) {
  const where: Prisma.ReferralWhereInput = {
    ngoId: user.organizationId,
    ...(q.status && { status: { in: q.status } }),
    ...(q.category && { supportRequest: { category: q.category } }),
  };
  const [items, total] = await Promise.all([
    prisma.referral.findMany({
      where,
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q),
      include: { supportRequest: { select: ngoRequestSelect }, intervention: { select: { id: true, status: true, progress: true } } },
    }),
    prisma.referral.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

export async function getReferral(id: string, user: OrgUser) {
  const referral = await prisma.referral.findFirst({
    where: { id, ngoId: user.organizationId },
    include: {
      supportRequest: { select: ngoRequestSelect },
      respondedBy: { select: { id: true, fullName: true } },
      intervention: { include: { updates: { orderBy: { createdAt: 'desc' }, include: { author: { select: { id: true, fullName: true } } } } } },
    },
  });
  if (!referral) throw notFound('Referral');
  return referral;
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
    if (referral.supportRequest.status === 'RESOLVED' || referral.supportRequest.status === 'CLOSED') {
      throw invalidState('This support request has already been resolved');
    }

    const base = { respondedAt: new Date(), respondedById: user.id };
    const data: Prisma.ReferralUpdateInput =
      response.kind === 'accept'
        ? { ...base, status: 'ACCEPTED', responseNote: response.note ?? null }
        : response.kind === 'decline'
          ? { ...base, status: 'DECLINED', declineReason: response.reason }
          : { ...base, status: 'MORE_INFORMATION_REQUIRED', informationRequest: response.message, informationReply: null };

    // Only this NGO's row changes; other NGOs' referrals for the same request are untouched.
    const updated = await tx.referral.update({ where: { id }, data });
    await syncRequestStatus(tx, referral.supportRequestId);

    const ngo = await tx.organization.findUniqueOrThrow({ where: { id: user.organizationId }, select: { name: true } });
    const verb = { accept: 'accepted', decline: 'declined', 'request-information': 'asked for more information on' }[response.kind];
    await notifyOrganization(tx, referral.supportRequest.cboId, {
      type: `REFERRAL_${updated.status}`,
      title: `${ngo.name} responded`,
      message: `${ngo.name} ${verb} ${referral.supportRequest.referenceNumber} "${referral.supportRequest.title}".`,
      link: links.cboSupportRequest(referral.supportRequestId),
    });
    await audit(tx, { actorId: user.id, action: `referral.${response.kind.replace('-', '_')}`, entityType: 'Referral', entityId: id, ipAddress: ip, metadata: { status: updated.status } });
    return updated;
  });
}
