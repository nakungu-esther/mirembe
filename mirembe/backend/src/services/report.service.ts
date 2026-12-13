import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Prisma, ReportStatus } from '@prisma/client';
import type { z } from 'zod';
import { links } from '../utils/links.js';
import { mustHideExactLocation } from '../utils/location.js';
import { prisma } from '../lib/prisma.js';
import { badRequest, conflict, invalidState, notFound } from '../utils/errors.js';
import { nextReference } from '../utils/reference.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { audit } from './audit.service.js';
import { notifyAdmins, notifyOrganization } from './notification.service.js';
import type { AuthUser, OrgUser } from '../types/auth.js';
import type { assignReportBody, reportListQuery, reviewReportBody, submitReportBody } from '../validators/report.validators.js';
import type { adminVerifyReportBody } from '../validators/cbo.validators.js';

// ---------------- Public ----------------

function issueTrackingCode() {
  const code = randomBytes(5).toString('hex').toUpperCase();
  return { code, hash: createHash('sha256').update(code).digest('hex') };
}

export async function submitReport(input: z.infer<typeof submitReportBody>, ip?: string) {
  const { website: _honeypot, consent: _consent, language, cboIds, category, categories: picked, ...data } = input;
  const categories = [...new Set(picked?.length ? picked : category ? [category] : [])];
  const tracking = issueTrackingCode();
  const chosen = [...new Set(cboIds ?? [])];
  return prisma.$transaction(async (tx) => {
    const recipients = chosen.length === 0 ? [] : await tx.organization.findMany({
      where: {
        id: { in: chosen }, type: 'CBO', verificationStatus: 'VERIFIED',
      },
      select: { id: true, name: true },
    });
    if (recipients.length !== chosen.length) throw badRequest('Choose verified community organisations.');
    const referenceNumber = await nextReference(tx, 'MIR');
    const report = await tx.publicReport.create({
      data: {
        ...data, category: categories[0]!, categories, referenceNumber, consentToShare: true, trackingCodeHash: tracking.hash, submittedLanguage: language ?? 'en',
        ...(recipients.length > 0 && { status: 'ASSIGNED', assignedCboId: recipients[0]!.id, assignedAt: new Date() }),
      },
    });
    if (recipients.length > 0) {
      await tx.reportRecipient.createMany({ data: recipients.map((cbo) => ({ reportId: report.id, organizationId: cbo.id })) });
    }
    await audit(tx, { actorId: null, action: 'report.submitted', entityType: 'PublicReport', entityId: report.id, ipAddress: ip, metadata: { referenceNumber, categories, cboIds: recipients.map((cbo) => cbo.id) } });
    const help = categories.map((item) => item.toLowerCase().replaceAll('_', ' ')).join(', ');
    const sentTo = recipients.length ? ` Sent to ${recipients.map((cbo) => cbo.name).join(', ')}.` : '';
    await notifyAdmins(tx, {
      type: 'REPORT_SUBMITTED',
      title: 'New community report',
      message: `${referenceNumber}: ${help} in ${data.community}, ${data.district} (${data.urgency.toLowerCase()} urgency).${sentTo} It is not verified.`,
      link: links.adminReport(report.id),
    });
    for (const cbo of recipients) {
      await notifyOrganization(tx, cbo.id, {
        type: 'REPORT_ASSIGNED',
        title: 'New report sent to you',
        message: `${referenceNumber}: please follow up in ${data.community}, ${data.district}. The administrator still confirms the need before you can ask NGOs for help.`,
        link: links.cboReport(report.id),
      });
    }
    return { referenceNumber, trackingCode: tracking.code, status: report.status, submittedAt: report.createdAt };
  });
}

/** Plain-language stages shown to the public. Notes and contacts stay private. An organisation is named only after it accepts. */
const publicStage: Record<ReportStatus, { stage: string; description: string }> = {
  SUBMITTED: { stage: 'Received', description: 'Your report has been received and is waiting for review.' },
  UNDER_REVIEW: { stage: 'Under review', description: 'An administrator is reviewing your report.' },
  ASSIGNED: { stage: 'With a local organisation', description: 'A community organisation near you is following up.' },
  VERIFIED: { stage: 'Need confirmed', description: 'A community organisation has confirmed the need.' },
  CONVERTED_TO_SUPPORT_REQUEST: { stage: 'Support being arranged', description: 'Organisations are being asked to provide support.' },
  REJECTED: { stage: 'Closed', description: 'This report could not be taken forward. You are welcome to submit a new report.' },
};

export async function trackReport(referenceNumber: string, code?: string) {
  const report = await prisma.publicReport.findUnique({
    where: { referenceNumber },
    select: {
      referenceNumber: true, status: true, category: true, district: true, reporterName: true, trackingCodeHash: true, createdAt: true, updatedAt: true,
      supportRequest: {
        select: {
          status: true, updatedAt: true,
          referrals: {
            where: { status: 'ACCEPTED' },
            orderBy: { respondedAt: 'asc' },
            select: {
              ngo: {
                select: {
                  id: true, name: true, type: true, district: true, address: true, locationVisibility: true,
                  verificationStatus: true, verificationExpiresAt: true,
                  services: { where: { isActive: true }, select: { category: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!report) throw notFound('Report');
  if (report.trackingCodeHash) {
    const given = createHash('sha256').update((code ?? '').trim().toUpperCase()).digest('hex');
    const matches = given.length === report.trackingCodeHash.length && timingSafeEqual(Buffer.from(given), Buffer.from(report.trackingCodeHash));
    if (!matches) throw notFound('Report');
  }
  const resolved = report.supportRequest?.status === 'RESOLVED' || report.supportRequest?.status === 'CLOSED';
  const stage = resolved
    ? { stage: 'Support delivered', description: 'The organisations involved have confirmed that support was provided.' }
    : publicStage[report.status];
  const now = new Date();
  const acceptedBy = (report.supportRequest?.referrals ?? []).map(({ ngo }) => {
    const hideAddress = ngo.locationVisibility !== 'EXACT' || mustHideExactLocation(ngo.type, ngo.services.map((s) => s.category));
    const listed = ngo.verificationStatus === 'VERIFIED' && (ngo.verificationExpiresAt === null || ngo.verificationExpiresAt > now);
    return {
      id: listed ? ngo.id : null,
      name: ngo.name,
      district: ngo.district,
      address: hideAddress ? null : ngo.address,
    };
  });
  return {
    referenceNumber: report.referenceNumber,
    ...stage,
    category: report.category,
    district: report.district,
    name: report.reporterName,
    submittedAt: report.createdAt,
    lastUpdatedAt: report.supportRequest?.updatedAt ?? report.updatedAt,
    acceptedBy,
  };
}

// ---------------- Admin ----------------

function reportWhere(q: z.infer<typeof reportListQuery>, scope?: { cboId: string }): Prisma.PublicReportWhereInput {
  return {
    status: q.status ? { in: q.status } : undefined,
    category: q.category,
    district: q.district ? { equals: q.district, mode: 'insensitive' } : undefined,
    assignedCboId: q.assignedCboId,
    ...(q.ready !== undefined && {
      AND: [q.ready
        ? { OR: [{ status: 'VERIFIED' as const }, { status: 'ASSIGNED' as const, verifiedAt: { not: null } }] }
        : { status: 'ASSIGNED' as const, verifiedAt: null }],
    }),
    ...(q.sendable && scope?.cboId && {
      AND: [{
        supportRequest: { is: null },
        OR: [
          { status: 'VERIFIED' as const },
          { status: 'ASSIGNED' as const, verifiedAt: { not: null } },
          { recipients: { some: { organizationId: scope.cboId, acceptedAt: { not: null } } } },
        ],
      }],
    }),
    ...(q.search && {
      OR: [
        { referenceNumber: { contains: q.search, mode: 'insensitive' } },
        { community: { contains: q.search, mode: 'insensitive' } },
        { description: { contains: q.search, mode: 'insensitive' } },
      ],
    }),
  };
}

const reportListSelect = {
  id: true, referenceNumber: true, category: true, district: true, subcounty: true, community: true, peopleAffected: true, urgency: true,
  status: true, createdAt: true, updatedAt: true, assignedAt: true, verifiedAt: true,
  assignedCbo: { select: { id: true, name: true } },
} satisfies Prisma.PublicReportSelect;

/** A CBO sees a report it was assigned, including one sent to several CBOs at once. */
export const reportsForCbo = (cboId: string): Prisma.PublicReportWhereInput => ({
  OR: [{ assignedCboId: cboId }, { recipients: { some: { organizationId: cboId } } }],
});

export async function listReports(q: z.infer<typeof reportListQuery>, scope?: { cboId: string }) {
  const where: Prisma.PublicReportWhereInput = scope ? { AND: [reportWhere(q, scope), reportsForCbo(scope.cboId)] } : reportWhere(q);
  const [items, total] = await Promise.all([
    prisma.publicReport.findMany({ where, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q), select: reportListSelect }),
    prisma.publicReport.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

function hideTrackingCode<T extends { trackingCodeHash: string | null }>(report: T) {
  const { trackingCodeHash: _hash, ...rest } = report;
  return rest;
}

const reportDetailInclude = {
  assignedCbo: { select: { id: true, name: true, district: true, phone: true, email: true } },
  reviewedBy: { select: { id: true, fullName: true } },
  assignedBy: { select: { id: true, fullName: true } },
  verifiedBy: { select: { id: true, fullName: true } },
  verifications: { orderBy: { createdAt: 'desc' }, include: { verifiedBy: { select: { id: true, fullName: true } } } },
  supportRequest: {
    select: {
      id: true, referenceNumber: true, status: true, title: true,
      referrals: { orderBy: { createdAt: 'asc' }, select: { id: true, status: true, ngo: { select: { id: true, name: true } } } },
    },
  },
  recipients: { orderBy: { createdAt: 'asc' }, select: { organizationId: true, acceptedAt: true, organization: { select: { id: true, name: true } } } },
} satisfies Prisma.PublicReportInclude;

export async function getReportForAdmin(id: string) {
  const report = await prisma.publicReport.findUnique({ where: { id }, include: reportDetailInclude });
  if (!report) throw notFound('Report');
  return hideTrackingCode(report);
}

export async function reviewReport(id: string, input: z.infer<typeof reviewReportBody>, actor: AuthUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const report = await tx.publicReport.findUnique({ where: { id } });
    if (!report) throw notFound('Report');

    if (input.action === 'START_REVIEW') {
      if (report.status !== 'SUBMITTED') throw invalidState(`Only newly submitted reports can be put under review (this one is ${report.status})`);
      const updated = await tx.publicReport.update({
        where: { id },
        data: { status: 'UNDER_REVIEW', reviewedById: actor.id, reviewedAt: new Date(), reviewNotes: input.notes ?? report.reviewNotes },
      });
      await audit(tx, { actorId: actor.id, action: 'report.review_started', entityType: 'PublicReport', entityId: id, ipAddress: ip });
      return hideTrackingCode(updated);
    }

    if (report.status !== 'SUBMITTED' && report.status !== 'UNDER_REVIEW') {
      throw invalidState('Only reports that have not yet been assigned can be rejected');
    }
    const updated = await tx.publicReport.update({
      where: { id },
      data: { status: 'REJECTED', rejectionReason: input.reason, reviewNotes: input.notes ?? report.reviewNotes, reviewedById: actor.id, reviewedAt: new Date() },
    });
    await audit(tx, { actorId: actor.id, action: 'report.rejected', entityType: 'PublicReport', entityId: id, ipAddress: ip, metadata: { reason: input.reason } });
    return hideTrackingCode(updated);
  });
}

/** A report must be reviewed (UNDER_REVIEW) before it can be assigned; ASSIGNED reports may be reassigned. */
export async function assignReport(id: string, input: z.infer<typeof assignReportBody>, actor: AuthUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const report = await tx.publicReport.findUnique({ where: { id } });
    if (!report) throw notFound('Report');
    if (report.status === 'SUBMITTED') throw invalidState('Review the report before assigning it to a CBO');
    if (report.status !== 'UNDER_REVIEW' && report.status !== 'ASSIGNED') {
      throw invalidState(`A report that is ${report.status.toLowerCase().replaceAll('_', ' ')} cannot be assigned`);
    }

    const cbo = await tx.organization.findUnique({ where: { id: input.cboId } });
    if (!cbo || cbo.type !== 'CBO') throw badRequest('The selected organisation is not a CBO');
    if (cbo.verificationStatus !== 'VERIFIED') throw badRequest('Reports can only be assigned to verified CBOs');

    const previousCboId = report.assignedCboId;
    const updated = await tx.publicReport.update({
      where: { id },
      data: {
        status: 'ASSIGNED', assignedCboId: cbo.id, assignedById: actor.id, assignedAt: new Date(),
        reviewNotes: input.notes ?? report.reviewNotes,
        // The administrator may verify the report in the same step.
        ...(input.verificationNotes && !report.verifiedAt && { verifiedAt: new Date(), verifiedById: actor.id, verificationNotes: input.verificationNotes }),
      },
      include: { assignedCbo: { select: { id: true, name: true } } },
    });
    await tx.reportRecipient.upsert({
      where: { reportId_organizationId: { reportId: id, organizationId: cbo.id } },
      create: { reportId: id, organizationId: cbo.id },
      update: {},
    });
    await audit(tx, { actorId: actor.id, action: previousCboId ? 'report.reassigned' : 'report.assigned', entityType: 'PublicReport', entityId: id, ipAddress: ip, metadata: { cboId: cbo.id, previousCboId, verified: !!input.verificationNotes && !report.verifiedAt } });
    await notifyOrganization(tx, cbo.id, {
      type: 'REPORT_ASSIGNED',
      title: 'New report assigned to you',
      message: `${report.referenceNumber}: please follow up in ${report.community}, ${report.district}.${updated.verifiedAt ? ' It has been verified, so you can create a support request.' : ' The administrator will verify it before a support request can be created.'}`,
      link: links.cboReport(id),
    });
    return hideTrackingCode(updated);
  });
}

// ---------------- CBO ----------------

/** Loads a report only if it is assigned to the caller's organisation; otherwise it does not exist for them. */
async function getOwnedReport(id: string, cboId: string) {
  const report = await prisma.publicReport.findFirst({ where: { id, ...reportsForCbo(cboId) }, include: reportDetailInclude });
  if (!report) throw notFound('Report');
  return hideTrackingCode(report);
}

/** Labels for the report history a CBO sees. Actor names and internal notes stay with administrators. */
const CBO_HISTORY: Record<string, string> = {
  'report.submitted': 'Report received',
  'report.review_started': 'Review started by the administrator',
  'report.assigned': 'Assigned to your organisation',
  'report.reassigned': 'Reassigned',
  'report.verified': 'Verified by the administrator',
  'report.accepted': 'Accepted by your organisation',
  'case.verification_recorded': 'Field verification recorded',
  'support_request.created': 'Support request created',
};

export async function getReportForCbo(id: string, user: OrgUser) {
  const report = await getOwnedReport(id, user.organizationId);
  const [logs, requestLog] = await Promise.all([
    prisma.auditLog.findMany({ where: { entityType: 'PublicReport', entityId: id }, orderBy: { createdAt: 'asc' }, select: { id: true, action: true, createdAt: true } }),
    report.supportRequest
      ? prisma.auditLog.findMany({ where: { entityType: 'SupportRequest', entityId: report.supportRequest.id, action: 'support_request.created' }, select: { id: true, action: true, createdAt: true } })
      : Promise.resolve([]),
  ]);
  const history = [...logs, ...requestLog]
    .filter((l) => CBO_HISTORY[l.action])
    .map((l) => ({ id: l.id, label: CBO_HISTORY[l.action]!, at: l.createdAt }))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  // Administrators' review notes about the report are kept, but who verified it is not shown to the CBO.
  const { verifiedBy: _by, reviewedBy: _rb, assignedBy: _ab, ...rest } = report;
  return { ...rest, readyForRequest: isReadyForRequest(report), history };
}

/** A CBO takes the report. The administrator sees which organisation accepted it. Only one can. */
export async function acceptReport(id: string, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const report = await tx.publicReport.findFirst({
      where: { id, ...reportsForCbo(user.organizationId) },
      include: { recipients: { select: { organizationId: true, acceptedAt: true, organization: { select: { name: true } } } } },
    });
    if (!report) throw notFound('Report');
    if (report.status === 'REJECTED' || report.status === 'CONVERTED_TO_SUPPORT_REQUEST') {
      throw invalidState('This report can no longer be accepted');
    }
    const taken = report.recipients.find((row) => row.acceptedAt && row.organizationId !== user.organizationId);
    if (taken) throw conflict(`This report was already accepted by ${taken.organization.name}.`);
    const mine = report.recipients.find((row) => row.organizationId === user.organizationId);
    if (mine?.acceptedAt) return hideTrackingCode(await tx.publicReport.findFirstOrThrow({ where: { id }, include: reportDetailInclude }));
    const org = await tx.organization.findUniqueOrThrow({ where: { id: user.organizationId }, select: { id: true, name: true, type: true, verificationStatus: true } });
    if (org.type !== 'CBO' || org.verificationStatus !== 'VERIFIED') throw badRequest('Only a verified community organisation can accept a report');
    await tx.reportRecipient.upsert({
      where: { reportId_organizationId: { reportId: id, organizationId: org.id } },
      create: { reportId: id, organizationId: org.id, acceptedAt: new Date() },
      update: { acceptedAt: new Date() },
    });
    await tx.publicReport.update({
      where: { id },
      data: { status: report.status === 'SUBMITTED' || report.status === 'UNDER_REVIEW' ? 'ASSIGNED' : report.status, assignedCboId: org.id, assignedAt: report.assignedAt ?? new Date() },
    });
    await audit(tx, { actorId: user.id, action: 'report.accepted', entityType: 'PublicReport', entityId: id, ipAddress: ip, metadata: { cboId: org.id, cboName: org.name } });
    await notifyAdmins(tx, {
      type: 'REPORT_ASSIGNED',
      title: 'Report accepted by a CBO',
      message: `${report.referenceNumber} was accepted by ${org.name}.`,
      link: links.adminReport(id),
    });
    return hideTrackingCode(await tx.publicReport.findFirstOrThrow({ where: { id }, include: reportDetailInclude }));
  });
}

/**
 * An administrator confirms the need is genuine. Only verified reports can become support requests;
 * CBOs never verify reports. Allowed while under review (before assignment) or once assigned.
 */
export async function verifyReport(id: string, input: z.infer<typeof adminVerifyReportBody>, actor: AuthUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const report = await tx.publicReport.findUnique({ where: { id } });
    if (!report) throw notFound('Report');
    if (report.verifiedAt) throw invalidState('This report has already been verified');
    if (report.status !== 'UNDER_REVIEW' && report.status !== 'ASSIGNED') {
      throw invalidState(report.status === 'SUBMITTED' ? 'Start the review before verifying this report' : 'This report can no longer be verified');
    }
    const updated = await tx.publicReport.update({
      where: { id },
      data: { verifiedAt: new Date(), verifiedById: actor.id, verificationNotes: input.notes },
    });
    await audit(tx, { actorId: actor.id, action: 'report.verified', entityType: 'PublicReport', entityId: id, ipAddress: ip });
    if (report.assignedCboId) {
      await notifyOrganization(tx, report.assignedCboId, {
        type: 'REPORT_VERIFIED',
        title: 'Report verified',
        message: `${report.referenceNumber} has been verified by the administrator. You can now create a support request.`,
        link: links.cboReport(id),
      });
    }
    return hideTrackingCode(updated);
  });
}

/** A report a CBO may turn into a support request: verified by an administrator (or by the CBO, before that changed). */
export const isReadyForRequest = (r: { status: ReportStatus; verifiedAt: Date | null }) =>
  r.status === 'VERIFIED' || (r.status === 'ASSIGNED' && r.verifiedAt !== null);
