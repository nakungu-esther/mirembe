// CBO case management beyond creating and dispatching requests: referral tracking, cancelling a
// referral, case outcomes and the "no request left behind" escalation workflow. Every query is
// scoped to the caller's organisation (supportRequest.cboId); NGO decisions and intervention records
// are read here, never changed.
import type { CaseOutcomeStatus, Prisma, ReferralStatus, SupportRequestStatus } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { badRequest, conflict, invalidState, notFound } from '../utils/errors.js';
import { links } from '../utils/links.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { audit } from './audit.service.js';
import { recordWorkflowEvent } from './workflow.service.js';
import { notifyAdmins, notifyOrganization } from './notification.service.js';
import { flagOverdueRequests, syncRequestStatus } from './supportRequest.service.js';
import { assertOwnFiles, describeFiles } from './file.service.js';
import type { OrgUser } from '../types/auth.js';
import type { caseOutcomeBody, escalationListQuery, escalationNoteBody } from '../validators/cbo.validators.js';
import type { referralListQuery } from '../validators/supportRequest.validators.js';

const CLOSED: SupportRequestStatus[] = ['RESOLVED', 'CLOSED'];

// ---------------- Referral tracking ----------------

export async function listCboReferrals(q: z.infer<typeof referralListQuery> & { search?: string }, user: OrgUser) {
  const where: Prisma.ReferralWhereInput = {
    supportRequest: { cboId: user.organizationId, ...(q.category && { category: q.category }) },
    ...(q.status && { status: { in: q.status } }),
    ...(q.search && {
      OR: [
        { ngo: { name: { contains: q.search, mode: 'insensitive' } } },
        { supportRequest: { referenceNumber: { contains: q.search, mode: 'insensitive' } } },
        { supportRequest: { title: { contains: q.search, mode: 'insensitive' } } },
      ],
    }),
  };
  const [items, total] = await Promise.all([
    prisma.referral.findMany({
      where,
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q),
      select: {
        id: true, status: true, createdAt: true, updatedAt: true, respondedAt: true, declineReason: true, informationRequest: true, cancelledAt: true,
        ngo: { select: { id: true, name: true, type: true } },
        supportRequest: { select: { id: true, referenceNumber: true, title: true, status: true, urgency: true, responseDeadline: true } },
        intervention: { select: { id: true, status: true, progress: true } },
      },
    }),
    prisma.referral.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

export async function getCboReferral(id: string, user: OrgUser) {
  const referral = await prisma.referral.findFirst({
    where: { id, supportRequest: { cboId: user.organizationId } },
    select: {
      id: true, status: true, createdAt: true, updatedAt: true, respondedAt: true, declineReason: true, informationRequest: true, informationReply: true,
      responseNote: true, cancellationReason: true, cancelledAt: true,
      ngo: { select: { id: true, name: true, type: true, phone: true, email: true, district: true } },
      respondedBy: { select: { id: true, fullName: true } },
      dispatchedBy: { select: { id: true, fullName: true } },
      supportRequest: { select: { id: true, referenceNumber: true, title: true, status: true, urgency: true, category: true, district: true, community: true, responseDeadline: true } },
      intervention: { select: { id: true, status: true, progress: true, assistanceProvided: true, startDate: true, expectedCompletionDate: true, completionDate: true, updatedAt: true } },
    },
  });
  if (!referral) throw notFound('Referral');
  const history = await prisma.auditLog.findMany({
    where: { entityType: 'Referral', entityId: id },
    orderBy: { createdAt: 'asc' },
    select: { id: true, action: true, createdAt: true },
  });
  return { ...referral, history };
}

const CANCELLABLE: ReferralStatus[] = ['PENDING', 'MORE_INFORMATION_REQUIRED'];

/**
 * The CBO withdraws a referral the organisation has not yet answered. Accepted or declined referrals
 * are the organisation's decision and cannot be changed by the CBO.
 */
export async function cancelReferral(id: string, reason: string, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const referral = await tx.referral.findFirst({
      where: { id, OR: [{ supportRequest: { cboId: user.organizationId } }, { origin: 'DIRECT_REFERRAL', cboId: user.organizationId }] },
      include: { supportRequest: { select: { referenceNumber: true } }, ngo: { select: { type: true } } },
    });
    if (!referral) throw notFound('Referral');
    if (!CANCELLABLE.includes(referral.status)) {
      throw invalidState('Only referrals still waiting for an answer can be cancelled; the organisation has already decided');
    }
    const changed = await tx.referral.updateMany({ where: { id, status: referral.status, updatedAt: referral.updatedAt }, data: { status: 'CANCELLED', cancellationReason: reason, cancelledAt: new Date() } });
    if (!changed.count) throw conflict('The referral changed. Refresh it and try again.');
    const updated = await tx.referral.findUniqueOrThrow({ where: { id } });
    if (referral.supportRequestId) await syncRequestStatus(tx, referral.supportRequestId);
    await notifyOrganization(tx, referral.ngoId, {
      type: 'REFERRAL_CANCELLED',
      title: 'Referral withdrawn',
      message: `${referral.supportRequest?.referenceNumber ?? 'A direct referral'} was withdrawn by the CBO: ${reason}`,
      link: links.referral(referral.ngo.type, id),
    });
    await audit(tx, { actorId: user.id, action: 'referral.cancelled', entityType: 'Referral', entityId: id, ipAddress: ip, metadata: { reason } });
    return updated;
  });
}

// ---------------- Case outcomes ----------------

/**
 * Records the CBO's confirmed outcome. A request is only resolved as successfully supported once an
 * organisation has completed its intervention: an accepted referral is not an outcome. Unresolved
 * and partial outcomes keep the request open and alert the administrators; closing with an explanation
 * is explicit and also reported to them, so nothing is closed silently.
 */
export async function recordOutcome(requestId: string, input: z.infer<typeof caseOutcomeBody>, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.supportRequest.findFirst({
      where: { id: requestId, cboId: user.organizationId },
      include: { referrals: { select: { intervention: { select: { id: true, status: true } } } } },
    });
    if (!request) throw notFound('Support request');
    if (CLOSED.includes(request.status)) throw invalidState('This request is already resolved or closed');

    const interventions = request.referrals.flatMap((r) => (r.intervention ? [r.intervention] : []));
    if (input.interventionId && !interventions.some((i) => i.id === input.interventionId)) {
      throw badRequest('That intervention does not belong to this request', { field: 'interventionId' });
    }
    if (input.status === 'SUCCESSFULLY_SUPPORTED') {
      const completed = interventions.filter((i) => i.status === 'COMPLETED');
      if (completed.length === 0) throw invalidState('A request can only be marked successfully supported after an organisation has completed its intervention');
      if (input.interventionId && !completed.some((i) => i.id === input.interventionId)) {
        throw invalidState('The selected intervention has not been completed yet');
      }
    }
    const documentIds = await assertOwnFiles(tx, user.organizationId, input.documentIds, 'CASE_OUTCOME');
    const outcome = await tx.caseOutcome.create({
      data: {
        supportRequestId: requestId, interventionId: input.interventionId, status: input.status, assistanceReceived: input.assistanceReceived,
        peopleSupported: input.peopleSupported, description: input.description, remainingNeeds: input.remainingNeeds,
        followUpRequired: input.followUpRequired, followUpDate: input.followUpRequired ? input.followUpDate : null, documentIds, confirmedById: user.id,
      },
    });

    const now = new Date();
    const closes = input.status === 'SUCCESSFULLY_SUPPORTED' || input.status === 'CLOSED_WITH_EXPLANATION';
    await tx.supportRequest.update({
      where: { id: requestId },
      data: {
        outcomeSummary: input.description,
        outcomeConfirmedAt: now,
        ...(closes && {
          status: input.status === 'SUCCESSFULLY_SUPPORTED' ? 'RESOLVED' : 'CLOSED',
          resolvedAt: now,
          unresolvedReason: null,
        }),
      },
    });
    if (input.status !== 'SUCCESSFULLY_SUPPORTED') {
      await notifyAdmins(tx, {
        type: input.status === 'CLOSED_WITH_EXPLANATION' ? 'REQUEST_CLOSED_WITH_EXPLANATION' : 'OUTCOME_NOT_MET',
        title: input.status === 'CLOSED_WITH_EXPLANATION' ? 'Request closed with an explanation' : 'Need not fully met',
        message: `${request.referenceNumber}: ${input.status.toLowerCase().replaceAll('_', ' ')}. ${input.description.slice(0, 200)}`,
        link: links.adminSupportRequest(requestId),
      });
    }
    await audit(tx, { actorId: user.id, action: 'support_request.outcome_recorded', entityType: 'SupportRequest', entityId: requestId, ipAddress: ip, metadata: { status: input.status, outcomeId: outcome.id } });
    await recordWorkflowEvent(tx, {
      type: 'OUTCOME_CONFIRMED', idempotencyKey: `outcome-confirmed:${outcome.id}`, organizationId: user.organizationId,
      actorId: user.id, supportRequestId: requestId,
    });
    return outcome;
  });
}

export async function listOutcomes(q: { page: number; pageSize: number; status?: CaseOutcomeStatus; search?: string }, user: OrgUser) {
  const where: Prisma.CaseOutcomeWhereInput = {
    supportRequest: { cboId: user.organizationId, ...(q.search && { OR: [{ referenceNumber: { contains: q.search, mode: 'insensitive' } }, { title: { contains: q.search, mode: 'insensitive' } }] }) },
    ...(q.status && { status: q.status }),
  };
  const [items, total] = await Promise.all([
    prisma.caseOutcome.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...pageArgs(q),
      include: {
        supportRequest: { select: { id: true, referenceNumber: true, title: true, status: true, category: true } },
        intervention: { select: { id: true, assistanceProvided: true, ngo: { select: { name: true } } } },
        confirmedBy: { select: { id: true, fullName: true } },
      },
    }),
    prisma.caseOutcome.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

export async function getOutcome(id: string, user: OrgUser) {
  const outcome = await prisma.caseOutcome.findFirst({
    where: { id, supportRequest: { cboId: user.organizationId } },
    include: {
      supportRequest: { select: { id: true, referenceNumber: true, title: true, status: true, category: true, district: true, community: true } },
      intervention: { select: { id: true, assistanceProvided: true, status: true, completionDate: true, ngo: { select: { id: true, name: true } } } },
      confirmedBy: { select: { id: true, fullName: true } },
    },
  });
  if (!outcome) throw notFound('Outcome');
  return { ...outcome, files: await describeFiles(prisma, outcome.documentIds) };
}

// ---------------- No request left behind ----------------

type EscalationReason = 'ALL_DECLINED' | 'NO_RESPONSE' | 'FAILED_INTERVENTION' | 'OVERDUE' | 'ESCALATED';

/**
 * Every open request of this CBO that needs attention, with the reasons why: all organisations
 * declined, no answer within the response period, a failed intervention, an intervention past its
 * expected completion date, or escalated by the administrator. Closed requests are never listed;
 * unresolved ones stay here until an outcome is recorded.
 */
export async function listEscalations(q: z.infer<typeof escalationListQuery>, user: OrgUser) {
  await flagOverdueRequests();
  const now = new Date();
  const requests = await prisma.supportRequest.findMany({
    where: {
      cboId: user.organizationId,
      status: { notIn: [...CLOSED, 'DRAFT'] },
      OR: [
        { status: { in: ['UNRESOLVED', 'ESCALATED'] } },
        { responseDeadline: { lt: now }, referrals: { some: { status: { in: ['PENDING', 'MORE_INFORMATION_REQUIRED'] } } } },
        { referrals: { some: { intervention: { status: 'UNSUCCESSFUL' } } } },
        { referrals: { some: { intervention: { status: { in: ['NOT_STARTED', 'IN_PROGRESS', 'PARTIALLY_COMPLETED'] }, expectedCompletionDate: { lt: now } } } } },
      ],
    },
    orderBy: [{ unresolvedAt: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true, referenceNumber: true, title: true, status: true, urgency: true, unresolvedReason: true, unresolvedAt: true, escalatedAt: true, escalationNotes: true,
      responseDeadline: true, createdAt: true, district: true, community: true,
      referrals: { select: { status: true, intervention: { select: { status: true, expectedCompletionDate: true } } } },
      escalationHistory: { orderBy: { createdAt: 'desc' }, take: 1, select: { kind: true, note: true, createdAt: true } },
    },
  });

  const rows = requests.map((r) => {
    const reasons: EscalationReason[] = [];
    if (r.status === 'ESCALATED') reasons.push('ESCALATED');
    if (r.unresolvedReason === 'ALL_DECLINED') reasons.push('ALL_DECLINED');
    if (r.unresolvedReason === 'NO_RESPONSE' || (r.responseDeadline && r.responseDeadline < now && r.referrals.some((x) => x.status === 'PENDING' || x.status === 'MORE_INFORMATION_REQUIRED'))) reasons.push('NO_RESPONSE');
    if (r.referrals.some((x) => x.intervention?.status === 'UNSUCCESSFUL')) reasons.push('FAILED_INTERVENTION');
    if (r.referrals.some((x) => x.intervention && x.intervention.status !== 'COMPLETED' && x.intervention.status !== 'UNSUCCESSFUL' && x.intervention.expectedCompletionDate && x.intervention.expectedCompletionDate < now)) reasons.push('OVERDUE');
    const { referrals, escalationHistory, ...rest } = r;
    return { ...rest, reasons: [...new Set(reasons)], lastNote: escalationHistory[0] ?? null };
  });
  const filtered = q.reason ? rows.filter((r) => r.reasons.includes(q.reason!)) : rows;
  const start = (q.page - 1) * q.pageSize;
  return {
    items: filtered.slice(start, start + q.pageSize),
    meta: pageMeta(q, filtered.length),
    counts: Object.fromEntries((['ALL_DECLINED', 'NO_RESPONSE', 'FAILED_INTERVENTION', 'OVERDUE', 'ESCALATED'] as const).map((k) => [k, rows.filter((r) => r.reasons.includes(k)).length])),
  };
}

/** A CBO follow-up note, or a request to the administrators to find alternative providers. */
export async function addEscalationNote(requestId: string, input: z.infer<typeof escalationNoteBody>, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.supportRequest.findFirst({ where: { id: requestId, cboId: user.organizationId } });
    if (!request) throw notFound('Support request');
    if (CLOSED.includes(request.status)) throw invalidState('This request is closed');
    const note = await tx.escalationNote.create({
      data: { supportRequestId: requestId, authorId: user.id, kind: input.kind, note: input.note },
      include: { author: { select: { id: true, fullName: true, role: true } } },
    });
    if (input.kind === 'ALTERNATIVE_PROVIDER_REQUEST') {
      await notifyAdmins(tx, {
        type: 'ALTERNATIVE_PROVIDER_REQUESTED',
        title: 'CBO asks for alternative providers',
        message: `${request.referenceNumber}: ${input.note.slice(0, 200)}`,
        link: links.adminSupportRequest(requestId),
      });
    }
    await audit(tx, { actorId: user.id, action: input.kind === 'FOLLOW_UP' ? 'escalation.follow_up_noted' : 'escalation.alternatives_requested', entityType: 'SupportRequest', entityId: requestId, ipAddress: ip });
    return note;
  });
}
