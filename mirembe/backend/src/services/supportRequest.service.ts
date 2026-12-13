import { links, PROVIDER_TYPES } from '../utils/links.js';
import { Prisma, type SupportRequestStatus } from '@prisma/client';
import type { z } from 'zod';
import { prisma, type Db } from '../lib/prisma.js';
import { badRequest, conflict, invalidState, notFound } from '../utils/errors.js';
import { nextReference } from '../utils/reference.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { caseProgress } from './caseProgress.service.js';
import { capacityFreshness } from './capacityReporting.service.js';
import { audit } from './audit.service.js';
import { notifyAdmins, notifyOrganization } from './notification.service.js';
import { getSettings } from './settings.service.js';
import { deriveRequestStatus, isUnresolved } from './requestStatus.js';
import { logger } from '../lib/logger.js';
import type { AuthUser, OrgUser } from '../types/auth.js';
import type {
  createSupportRequestBody, eligibleNgoQuery, escalateBody, ngoDirectoryQuery, supportRequestListQuery,
} from '../validators/supportRequest.validators.js';
import { isReadyForRequest, reportsForCbo } from './report.service.js';
import { assertOwnFiles, describeFiles } from './file.service.js';
import { recordWorkflowEvent } from './workflow.service.js';

const CLOSED_STATUSES: SupportRequestStatus[] = ['RESOLVED', 'CLOSED'];

// ---------------- Status synchronisation ----------------

/**
 * Recomputes and stores a request's status from its referrals. Called after every change that can
 * affect it (dispatch, NGO response, intervention update, escalation, deadline sweep).
 * Sends the "no request left behind" alert the first time a request becomes unresolved.
 */
export async function syncRequestStatus(db: Db, requestId: string, now = new Date()) {
  // Serialize roll-ups while allowing the independent NGO referral rows to update concurrently.
  await db.$queryRaw`SELECT id FROM "SupportRequest" WHERE id = ${requestId} FOR NO KEY UPDATE`;
  const request = await db.supportRequest.findUnique({
    where: { id: requestId },
    include: { referrals: { select: { status: true, intervention: { select: { status: true } } } } },
  });
  if (!request) throw notFound('Support request');

  const next = deriveRequestStatus(request, now);
  if (next.status === request.status && next.unresolvedReason === request.unresolvedReason) return request.status;

  const becameUnresolved = next.status === 'UNRESOLVED' && request.status !== 'UNRESOLVED';
  await db.supportRequest.update({
    where: { id: requestId },
    data: {
      status: next.status,
      unresolvedReason: next.unresolvedReason,
      unresolvedAt: next.unresolvedReason ? (request.unresolvedAt ?? now) : null,
    },
  });

  if (becameUnresolved) {
    const why = {
      ALL_DECLINED: 'every NGO contacted has declined',
      NO_RESPONSE: 'no NGO accepted within the response period',
      INTERVENTIONS_UNSUCCESSFUL: 'every accepted intervention was unsuccessful',
    }[next.unresolvedReason ?? 'ALL_DECLINED'];
    const n = {
      type: 'REQUEST_UNRESOLVED',
      title: 'Support request needs attention',
      message: `${request.referenceNumber} "${request.title}" is unresolved: ${why}.`,
    };
    await notifyOrganization(db, request.cboId, { ...n, link: links.cboSupportRequest(requestId) });
    await notifyAdmins(db, { ...n, link: links.adminSupportRequest(requestId) });
    await audit(db, { actorId: null, action: 'support_request.flagged_unresolved', entityType: 'SupportRequest', entityId: requestId, metadata: { reason: next.unresolvedReason } });
    if (next.unresolvedReason === 'NO_RESPONSE') {
      await recordWorkflowEvent(db, {
        type: 'REFERRAL_UNANSWERED',
        idempotencyKey: `referral-unanswered:${requestId}`,
        organizationId: request.cboId,
        supportRequestId: requestId,
        task: { kind: 'UNANSWERED_REVIEW', idempotencyKey: `unanswered-review:${requestId}` },
      });
    }
  }
  return next.status;
}

/** Flags requests whose response deadline has passed without any NGO accepting. Safe to run repeatedly. */
export async function flagOverdueRequests(now = new Date()) {
  const overdue = await prisma.supportRequest.findMany({
    where: { status: 'DISPATCHED', responseDeadline: { lt: now } },
    select: { id: true },
  });
  for (const { id } of overdue) {
    await prisma.$transaction((tx) => syncRequestStatus(tx, id, now));
  }
  if (overdue.length > 0) logger.info({ count: overdue.length }, 'Checked overdue support requests');
  return overdue.length;
}

// ---------------- Creation and reading ----------------

/**
 * Creates a support request from an administrator-verified report. With ngoIds, the request and one
 * referral per selected NGO are created in the same transaction: either all of it is saved, or none.
 */
export async function createSupportRequest(input: z.infer<typeof createSupportRequestBody>, user: OrgUser, ip?: string) {
  const settings = await getSettings();
  const request = await runDispatch(async (tx) => {
    const report = await tx.publicReport.findFirst({ where: { id: input.reportId, ...reportsForCbo(user.organizationId) } });
    if (!report) throw notFound('Report');
    if (report.status === 'CONVERTED_TO_SUPPORT_REQUEST') throw conflict('A support request already exists for this report');
    const claim = await tx.reportRecipient.findFirst({ where: { reportId: report.id, acceptedAt: { not: null } }, select: { organizationId: true } });
    const acceptedByMe = claim?.organizationId === user.organizationId;
    if (!isReadyForRequest(report) && !acceptedByMe) throw invalidState('Accept the report before creating a support request. An administrator can also verify it first.');
    if (claim && claim.organizationId !== user.organizationId) throw conflict('Another community organisation has already accepted this report.');
    if (!claim) {
      const offered = await tx.reportRecipient.count({ where: { reportId: report.id } });
      if (offered > 0) throw invalidState('Accept the report before creating a support request.');
      if (report.assignedCboId !== user.organizationId) throw invalidState('This report is not yours to take forward.');
    }
    const documentIds = await assertOwnFiles(tx, user.organizationId, input.documentIds, 'SUPPORT_REQUEST');

    const referenceNumber = await nextReference(tx, 'REQ');
    const created = await tx.supportRequest.create({
      data: {
        referenceNumber,
        reportId: report.id,
        cboId: user.organizationId,
        createdById: user.id,
        title: input.title,
        description: input.description,
        urgency: input.urgency,
        requiredServices: input.requiredServices,
        category: input.category ?? report.category,
        district: input.district ?? report.district,
        subcounty: input.subcounty,
        community: input.community ?? report.community,
        peopleAffected: input.peopleAffected ?? report.peopleAffected,
        expectedAssistanceDate: input.expectedAssistanceDate,
        additionalInformation: input.additionalInformation,
        documentIds,
        responseWindowHours: input.responseWindowHours ?? settings.responseWindowHours,
        status: 'OPEN',
      },
    });
    await tx.publicReport.update({ where: { id: report.id }, data: { status: 'CONVERTED_TO_SUPPORT_REQUEST' } });
    await audit(tx, { actorId: user.id, action: 'support_request.created', entityType: 'SupportRequest', entityId: created.id, ipAddress: ip, metadata: { referenceNumber, reportId: report.id } });
    await recordWorkflowEvent(tx, {
      type: 'SUPPORT_REQUEST_CREATED', idempotencyKey: `support-request-created:${created.id}`, organizationId: user.organizationId,
      actorId: user.id, supportRequestId: created.id, reportId: report.id,
    });

    if (input.ngoIds?.length) {
      const { ngos } = await createReferrals(tx, created.id, input.ngoIds, user.id);
      await syncRequestStatus(tx, created.id);
      await audit(tx, { actorId: user.id, action: 'referrals.dispatched', entityType: 'SupportRequest', entityId: created.id, ipAddress: ip, metadata: { ngoIds: ngos.map((n) => n.id) } });
    }
    return tx.supportRequest.findUniqueOrThrow({ where: { id: created.id } });
  });
  return request;
}

function requestWhere(q: z.infer<typeof supportRequestListQuery>): Prisma.SupportRequestWhereInput {
  return {
    status: q.status ? { in: q.status } : undefined,
    category: q.category,
    urgency: q.urgency,
    ...(q.cboId && { cboId: q.cboId }),
    ...(q.escalated !== undefined && { escalatedAt: q.escalated ? { not: null } : null }),
    ...(q.search && {
      OR: [
        { referenceNumber: { contains: q.search, mode: 'insensitive' } },
        { title: { contains: q.search, mode: 'insensitive' } },
        { community: { contains: q.search, mode: 'insensitive' } },
      ],
    }),
  };
}

const referralSummarySelect = {
  id: true, status: true, ngo: { select: { id: true, name: true } },
  intervention: { select: { id: true, status: true, progress: true } },
} satisfies Prisma.ReferralSelect;

export async function listSupportRequests(q: z.infer<typeof supportRequestListQuery>, scope?: { cboId: string }) {
  const where: Prisma.SupportRequestWhereInput = { ...requestWhere(q), ...(scope && { cboId: scope.cboId }) };
  const [items, total] = await Promise.all([
    prisma.supportRequest.findMany({
      where,
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q),
      include: {
        cbo: { select: { id: true, name: true } },
        report: { select: { id: true, referenceNumber: true } },
        referrals: { select: referralSummarySelect, orderBy: { createdAt: 'asc' } },
      },
    }),
    prisma.supportRequest.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

const requestDetailInclude = {
  cbo: { select: { id: true, name: true, district: true, email: true, phone: true } },
  createdBy: { select: { id: true, fullName: true } },
  escalatedBy: { select: { id: true, fullName: true } },
  outcomes: { orderBy: { createdAt: 'desc' }, include: { confirmedBy: { select: { id: true, fullName: true } }, intervention: { select: { id: true, assistanceProvided: true, ngo: { select: { name: true } } } } } },
  escalationHistory: { orderBy: { createdAt: 'desc' }, include: { author: { select: { id: true, fullName: true, role: true } } } },
  report: {
    select: {
      id: true, referenceNumber: true, description: true, createdAt: true, reporterName: true, reporterContact: true, verifiedAt: true, verificationNotes: true,
      verifications: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, findings: true, verificationDate: true } },
    },
  },
  referrals: {
    orderBy: { createdAt: 'asc' },
    include: {
      ngo: { select: { id: true, name: true, district: true, email: true, phone: true } },
      respondedBy: { select: { id: true, fullName: true } },
      intervention: { include: { updates: { orderBy: { createdAt: 'desc' }, take: 20, include: { author: { select: { id: true, fullName: true } } } } } },
    },
  },
} satisfies Prisma.SupportRequestInclude;

export async function getSupportRequest(id: string, scope?: { cboId: string }) {
  const request = await prisma.supportRequest.findFirst({ where: { id, ...(scope && { cboId: scope.cboId }) }, include: requestDetailInclude });
  if (!request) throw notFound('Support request');
  // Document details for the request, its outcomes and the evidence each organisation provided.
  const fileIds = [...request.documentIds, ...request.outcomes.flatMap((o) => o.documentIds), ...request.referrals.flatMap((r) => r.intervention?.evidenceFileIds ?? [])];
  const files = await describeFiles(prisma, fileIds);
  return { ...request, files, progressBrief: caseProgress(request) };
}

// ---------------- Multi-NGO dispatch ----------------

/**
 * Creates one independent referral per selected NGO, inside the caller's transaction.
 * Rejects NGOs that are unknown/unverified and NGOs already referred for this request;
 * the (supportRequestId, ngoId) unique constraint backs this up against concurrent dispatches.
 */
async function createReferrals(tx: Prisma.TransactionClient, requestId: string, ngoIds: string[], dispatchedById: string) {
  const uniqueIds = [...new Set(ngoIds)];
  const request = await tx.supportRequest.findUnique({ where: { id: requestId } });
  if (!request) throw notFound('Support request');
  if (CLOSED_STATUSES.includes(request.status) || request.status === 'DRAFT') {
    throw invalidState('Referrals cannot be sent for a request that is resolved, closed or still a draft');
  }

  const ngos = await tx.organization.findMany({
    // NGOs and rehabilitation centres receive referrals; both must be verified.
    where: { id: { in: uniqueIds }, type: { in: PROVIDER_TYPES }, verificationStatus: 'VERIFIED' },
    select: { id: true, name: true, type: true },
  });
  const invalid = uniqueIds.filter((id) => !ngos.some((n) => n.id === id));
  if (invalid.length > 0) throw badRequest('Some selected organisations are not verified NGOs or rehabilitation centres', { ngoIds: invalid });

  const existing = await tx.referral.findMany({
    where: { supportRequestId: requestId, ngoId: { in: uniqueIds } },
    select: { ngoId: true, ngo: { select: { name: true } } },
  });
  if (existing.length > 0) {
    throw conflict(`Already referred to: ${existing.map((e) => e.ngo.name).join(', ')}`, { ngoIds: existing.map((e) => e.ngoId) });
  }

  await tx.referral.createMany({ data: uniqueIds.map((ngoId) => ({ supportRequestId: requestId, ngoId, dispatchedById })) });

  const now = new Date();
  const deadline = new Date(now.getTime() + request.responseWindowHours * 3600_000);
  // Each dispatch restarts the response clock for the request as a whole.
  await tx.supportRequest.update({
    where: { id: requestId },
    data: { dispatchedAt: request.dispatchedAt ?? now, responseDeadline: deadline },
  });

  const created = await tx.referral.findMany({ where: { supportRequestId: requestId, ngoId: { in: uniqueIds } }, select: { id: true, ngoId: true } });
  for (const row of created) {
    await recordWorkflowEvent(tx, {
      type: 'REFERRAL_DISPATCHED', idempotencyKey: `referral-dispatched:${row.id}`, organizationId: request.cboId,
      actorId: dispatchedById, supportRequestId: requestId, referralId: row.id,
      task: { kind: 'FOLLOW_UP', dueAt: deadline, idempotencyKey: `referral-follow-up:${row.id}` },
    });
  }
  for (const ngo of ngos) {
    await notifyOrganization(tx, ngo.id, {
      type: 'REFERRAL_RECEIVED',
      title: 'New referral',
      message: `${request.referenceNumber}: ${request.title} (${request.urgency.toLowerCase()} urgency, ${request.district}).`,
      link: links.referral(ngo.type, created.find((c) => c.ngoId === ngo.id)?.id),
    });
  }
  return { request, ngos };
}

export async function dispatchReferrals(requestId: string, ngoIds: string[], user: OrgUser, ip?: string) {
  const result = await runDispatch(async (tx) => {
    const owned = await tx.supportRequest.findFirst({ where: { id: requestId, cboId: user.organizationId }, select: { id: true } });
    if (!owned) throw notFound('Support request');
    const { ngos } = await createReferrals(tx, requestId, ngoIds, user.id);
    await syncRequestStatus(tx, requestId);
    await audit(tx, { actorId: user.id, action: 'referrals.dispatched', entityType: 'SupportRequest', entityId: requestId, ipAddress: ip, metadata: { ngoIds: ngos.map((n) => n.id) } });
    return ngos;
  });
  return { dispatched: result.length, referrals: await listReferralsForRequest(requestId, user) };
}

/** Runs a dispatch transaction and turns a unique-constraint race into a 409 instead of a 500. */
async function runDispatch<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(fn);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict('One or more of these NGOs has already been referred for this request');
    }
    throw err;
  }
}

export async function listReferralsForRequest(requestId: string, user: OrgUser) {
  const request = await prisma.supportRequest.findFirst({ where: { id: requestId, cboId: user.organizationId }, select: { id: true } });
  if (!request) throw notFound('Support request');
  return prisma.referral.findMany({
    where: { supportRequestId: requestId },
    orderBy: { createdAt: 'asc' },
    include: {
      ngo: { select: { id: true, name: true, district: true, phone: true, email: true } },
      intervention: { select: { id: true, status: true, progress: true, assistanceProvided: true, updatedAt: true } },
    },
  });
}

// ---------------- CBO follow-up ----------------

export async function replyToInformationRequest(referralId: string, message: string, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const referral = await tx.referral.findFirst({
      where: { id: referralId, supportRequest: { cboId: user.organizationId } },
      include: { supportRequest: { select: { referenceNumber: true } }, ngo: { select: { type: true } } },
    });
    if (!referral) throw notFound('Referral');
    if (referral.status !== 'MORE_INFORMATION_REQUIRED') throw invalidState('This NGO has not asked for more information');

    const changed = await tx.referral.updateMany({ where: { id: referralId, status: referral.status, updatedAt: referral.updatedAt }, data: { informationReply: message, status: 'PENDING' } });
    if (!changed.count) throw conflict('The referral changed. Refresh it and try again.');
    const updated = await tx.referral.findUniqueOrThrow({ where: { id: referralId } });
    if (referral.supportRequestId) await syncRequestStatus(tx, referral.supportRequestId);
    await notifyOrganization(tx, referral.ngoId, {
      type: 'INFORMATION_PROVIDED',
      title: 'Information provided',
      message: `The CBO replied to your question on ${referral.supportRequest?.referenceNumber ?? 'the referral'}.`,
      link: links.referral(referral.ngo.type, referralId),
    });
    await audit(tx, { actorId: user.id, action: 'referral.information_provided', entityType: 'Referral', entityId: referralId, ipAddress: ip });
    return updated;
  });
}

// ---------------- Admin: unresolved requests and escalation ----------------

export async function listUnresolved() {
  await flagOverdueRequests();
  return prisma.supportRequest.findMany({
    where: { status: { in: ['UNRESOLVED', 'ESCALATED'] } },
    orderBy: [{ status: 'desc' }, { unresolvedAt: 'asc' }],
    include: {
      cbo: { select: { id: true, name: true } },
      escalatedBy: { select: { id: true, fullName: true } },
      referrals: { select: { ...referralSummarySelect, declineReason: true } },
    },
  });
}

export async function escalate(requestId: string, input: z.infer<typeof escalateBody>, actor: AuthUser, ip?: string) {
  return runDispatch(async (tx) => {
    await syncRequestStatus(tx, requestId);
    const request = await tx.supportRequest.findUnique({ where: { id: requestId } });
    if (!request) throw notFound('Support request');
    if (request.status === 'ESCALATED') throw invalidState('This request has already been escalated');
    if (!isUnresolved(request.status)) throw invalidState('Only unresolved requests can be escalated');

    await tx.supportRequest.update({
      where: { id: requestId },
      data: { escalatedAt: new Date(), escalatedById: actor.id, escalationNotes: input.notes, status: 'ESCALATED' },
    });
    if (input.ngoIds?.length) await createReferrals(tx, requestId, input.ngoIds, actor.id);
    await tx.escalationNote.create({ data: { supportRequestId: requestId, authorId: actor.id, kind: 'ADMIN_ESCALATION', note: input.notes } });
    await syncRequestStatus(tx, requestId);

    await notifyOrganization(tx, request.cboId, {
      type: 'REQUEST_ESCALATED',
      title: 'Request escalated by administrator',
      message: `${request.referenceNumber} has been escalated.${input.ngoIds?.length ? ` ${input.ngoIds.length} more NGO(s) contacted.` : ''}`,
      link: links.cboSupportRequest(requestId),
    });
    await audit(tx, { actorId: actor.id, action: 'support_request.escalated', entityType: 'SupportRequest', entityId: requestId, ipAddress: ip, metadata: { notes: input.notes, ngoIds: input.ngoIds ?? [] } });
    await recordWorkflowEvent(tx, {
      type: 'CASE_ESCALATED', idempotencyKey: `case-escalated:${requestId}`, organizationId: request.cboId, actorId: actor.id, supportRequestId: requestId,
    });
    return tx.supportRequest.findUniqueOrThrow({ where: { id: requestId }, include: requestDetailInclude });
  });
}

// ---------------- NGO search ----------------

// Verified providers only. What a CBO needs to choose and refer: services, eligibility, referral requirements, capacity.
const ngoPublicSelect = {
  capacityReportedAt: true,
  id: true, name: true, type: true, district: true, districtsServed: true, eligibilityCriteria: true, availableCapacity: true,
  description: true, email: true, phone: true, availability: true, requiresReferral: true, howToRequestSupport: true, verificationStatus: true,
  services: {
    where: { isActive: true },
    select: { id: true, name: true, category: true, eligibility: true, referralRequirements: true, availability: true, availableCapacity: true, districtsServed: true, assistanceType: true, capacityReportedAt: true },
  },
} satisfies Prisma.OrganizationSelect;

export async function ngoDirectory(q: z.infer<typeof ngoDirectoryQuery>) {
  const where: Prisma.OrganizationWhereInput = {
    type: { in: PROVIDER_TYPES },
    verificationStatus: 'VERIFIED',
    ...(q.availableOnly && { availableCapacity: { gt: 0 } }),
    ...(q.category && { services: { some: { category: q.category, isActive: true } } }),
    ...(q.district && { OR: [{ district: { equals: q.district, mode: 'insensitive' } }, { districtsServed: { has: q.district } }] }),
    ...(q.search && { name: { contains: q.search, mode: 'insensitive' } }),
    ...(q.eligibility && {
      AND: [{
        OR: [
          { eligibilityCriteria: { contains: q.eligibility, mode: 'insensitive' } },
          { services: { some: { isActive: true, eligibility: { contains: q.eligibility, mode: 'insensitive' } } } },
        ],
      }],
    }),
  };
  const [items, total] = await Promise.all([
    prisma.organization.findMany({ where, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q), select: ngoPublicSelect }),
    prisma.organization.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

/**
 * Ranks verified NGOs for a need. Category is a hard filter unless every category was requested.
 * District never removes an organisation: it only raises the score when the organisation serves
 * that district. With a supportRequestId, each NGO is marked if it has already been referred.
 */
type EligibleNgoQuery = Omit<z.infer<typeof eligibleNgoQuery>, 'allCategories'> & { allCategories?: boolean };

export async function eligibleNgos(q: EligibleNgoQuery, scope?: { cboId: string }) {
  let category = q.allCategories ? undefined : q.category;
  let district = q.district;
  let requestCategory: string | undefined;
  let wanted: string[] = q.service ? [q.service] : [];
  const referred = new Map<string, string>();

  if (q.supportRequestId) {
    const request = await prisma.supportRequest.findFirst({
      where: { id: q.supportRequestId, ...(scope && { cboId: scope.cboId }) },
      include: { referrals: { select: { ngoId: true, status: true } } },
    });
    if (!request) throw notFound('Support request');
    requestCategory = request.category;
    if (!q.allCategories) category ??= request.category;
    district ??= request.district;
    if (wanted.length === 0) wanted = request.requiredServices;
    for (const r of request.referrals) referred.set(r.ngoId, r.status);
  }

  const ngos = await prisma.organization.findMany({
    where: {
      type: { in: PROVIDER_TYPES },
      verificationStatus: 'VERIFIED',
      ...(q.availableOnly && { availableCapacity: { gt: 0 } }),
      ...(category && { services: { some: { category, isActive: true } } }),
      OR: [{ verificationExpiresAt: null }, { verificationExpiresAt: { gt: new Date() } }],
      ...(q.eligibility && {
        AND: [{ OR: [
          { eligibilityCriteria: { contains: q.eligibility, mode: 'insensitive' } },
          { services: { some: { isActive: true, eligibility: { contains: q.eligibility, mode: 'insensitive' } } } },
        ] }],
      }),
    },
    select: ngoPublicSelect,
  });

  const lower = (s: string) => s.toLowerCase();
  const now = new Date();
  const serves = (districts: string[], target: string) => districts.some((item) => lower(item) === lower(target));
  const isOpen = (availability: string) => availability === 'AVAILABLE' || availability === 'LIMITED';
  const results = ngos.flatMap((ngo) => {
    const providerServesDistrict = !!district && serves([ngo.district, ...ngo.districtsServed], district);
    const categoryServices = ngo.services.filter((service) => !category || service.category === category);
    if (category && categoryServices.length === 0) return [];
    const matchingServices = categoryServices;
    const openServices = matchingServices.filter((service) => isOpen(service.availability) && service.availableCapacity !== 0);
    if (q.availableOnly && (!isOpen(ngo.availability) || ngo.availableCapacity <= 0 || (category && matchingServices.length > 0 && !openServices.length))) return [];
    const reasons: string[] = [];
    let score = 0;
    if (category) { score += 3; reasons.push('Offers this category of support'); }
    else if (requestCategory && ngo.services.some((service) => service.category === requestCategory)) { score += 2; reasons.push('Offers the support this request needs'); }
    const servesDistrict = providerServesDistrict || (!!district && categoryServices.some((service) => service.districtsServed.length ? serves(service.districtsServed, district) : providerServesDistrict));
    if (servesDistrict) { score += 3; reasons.push(`Serves ${district}`); }
    else if (district) reasons.push(`Based in ${ngo.district}`);
    const matchedServices = (q.availableOnly && openServices.length > 0 ? openServices : matchingServices).filter((s) => wanted.some((w) => lower(s.name).includes(lower(w)) || lower(w).includes(lower(s.name))));
    if (matchedServices.length > 0) { score += 2 * matchedServices.length; reasons.push(`Provides ${matchedServices.map((s) => s.name).join(', ')}`); }
    const capacityStatus = capacityFreshness(ngo.capacityReportedAt, now);
    if (ngo.availableCapacity > 0 && isOpen(ngo.availability)) {
      if (capacityStatus === 'CURRENT') score += 1;
      reasons.push(`Reported organisation capacity: ${ngo.availableCapacity} more cases`);
    }
    if (!isOpen(ngo.availability) || !openServices.length) reasons.push('Availability needs confirmation before referral');
    if (capacityStatus !== 'CURRENT') reasons.push(capacityStatus === 'STALE' ? 'Capacity report is over 7 days old' : 'Capacity has no confirmed update date');
    return [{ ...ngo, capacityStatus, score, reasons, servesDistrict, alreadyReferred: referred.has(ngo.id), referralStatus: referred.get(ngo.id) ?? null }];
  });
  return results.sort((a, b) => b.score - a.score || b.availableCapacity - a.availableCapacity || a.name.localeCompare(b.name));
}

/** One verified provider's profile for the CBO NGO directory. Unverified organisations do not exist here. */
export async function getNgoForCbo(id: string) {
  const ngo = await prisma.organization.findFirst({
    where: { id, type: { in: PROVIDER_TYPES }, verificationStatus: 'VERIFIED' },
    select: {
      ...ngoPublicSelect, website: true, address: true, operatingHours: true, communitiesServed: true, verifiedAt: true,
      services: {
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: {
          id: true, name: true, category: true, description: true, eligibility: true, referralRequirements: true, availability: true,
          availableCapacity: true, districtsServed: true, subcounties: true, assistanceType: true, targetBeneficiaries: true, applicationInstructions: true,
          contactPerson: true, contactPhone: true, contactEmail: true,
        },
      },
    },
  });
  if (!ngo) throw notFound('Organisation');
  return ngo;
}
