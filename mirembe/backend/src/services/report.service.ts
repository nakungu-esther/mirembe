import type { CboReportVisibility, Prisma, ReportStatus } from '@prisma/client';
import type { z } from 'zod';
import { links } from '../utils/links.js';
import { prisma } from '../lib/prisma.js';
import { badRequest, invalidState, notFound } from '../utils/errors.js';
import { nextReference } from '../utils/reference.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { audit } from './audit.service.js';
import { notifyAdmins, notifyOrganization } from './notification.service.js';
import type { AuthUser, OrgUser } from '../types/auth.js';
import type { assignReportBody, editAssignedReportBody, reportListQuery, reviewReportBody, submitReportBody, verifyCaseBody } from '../validators/report.validators.js';

// ---------------- Public ----------------

export async function submitReport(input: z.infer<typeof submitReportBody>, ip?: string) {
  const { website: _honeypot, ...data } = input;
  return prisma.$transaction(async (tx) => {
    const referenceNumber = await nextReference(tx, 'MIR');
    const report = await tx.publicReport.create({ data: { ...data, referenceNumber } });
    await audit(tx, { actorId: null, action: 'report.submitted', entityType: 'PublicReport', entityId: report.id, ipAddress: ip, metadata: { referenceNumber } });
    await notifyAdmins(tx, {
      type: 'REPORT_SUBMITTED',
      title: 'New community report',
      message: `${referenceNumber}: ${data.category.toLowerCase()} need in ${data.community}, ${data.district}`,
      link: links.adminReport(report.id),
    });
    return { referenceNumber, status: report.status, submittedAt: report.createdAt };
  });
}

/** Plain-language stages shown to the public. Internal notes, contacts and organisations are never exposed. */
const publicStage: Record<ReportStatus, { stage: string; description: string }> = {
  SUBMITTED: { stage: 'Received', description: 'Your report has been received and is waiting for review.' },
  UNDER_REVIEW: { stage: 'Under review', description: 'An administrator is reviewing your report.' },
  ASSIGNED: { stage: 'With a local organisation', description: 'A community organisation near you is following up.' },
  VERIFIED: { stage: 'Need confirmed', description: 'A community organisation has confirmed the need.' },
  CONVERTED_TO_SUPPORT_REQUEST: { stage: 'Support being arranged', description: 'Organisations are being asked to provide support.' },
  REJECTED: { stage: 'Closed', description: 'This report could not be taken forward. You are welcome to submit a new report.' },
};

export async function trackReport(referenceNumber: string) {
  const report = await prisma.publicReport.findUnique({
    where: { referenceNumber },
    select: { referenceNumber: true, status: true, category: true, district: true, createdAt: true, updatedAt: true, supportRequest: { select: { status: true, updatedAt: true } } },
  });
  if (!report) throw notFound('Report');
  const resolved = report.supportRequest?.status === 'RESOLVED' || report.supportRequest?.status === 'CLOSED';
  const stage = resolved
    ? { stage: 'Support delivered', description: 'The organisations involved have confirmed that support was provided.' }
    : publicStage[report.status];
  return {
    referenceNumber: report.referenceNumber,
    ...stage,
    category: report.category,
    district: report.district,
    submittedAt: report.createdAt,
    lastUpdatedAt: report.supportRequest?.updatedAt ?? report.updatedAt,
  };
}

// ---------------- Admin ----------------

function reportWhere(q: z.infer<typeof reportListQuery>): Prisma.PublicReportWhereInput {
  return {
    status: q.status ? { in: q.status } : undefined,
    category: q.category,
    district: q.district ? { equals: q.district, mode: 'insensitive' } : undefined,
    assignedCboId: q.assignedCboId,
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
  id: true, referenceNumber: true, category: true, district: true, community: true, peopleAffected: true,
  status: true, createdAt: true, updatedAt: true, assignedAt: true, cboVisibility: true,
  assignedCbo: { select: { id: true, name: true } },
} satisfies Prisma.PublicReportSelect;

export async function listReports(q: z.infer<typeof reportListQuery>, scope?: { cboId: string; visibility?: CboReportVisibility }) {
  const where: Prisma.PublicReportWhereInput = { ...reportWhere(q), ...(scope && { assignedCboId: scope.cboId, cboVisibility: scope.visibility ?? 'ACTIVE' }) };
  const [items, total] = await Promise.all([
    prisma.publicReport.findMany({ where, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q), select: reportListSelect }),
    prisma.publicReport.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

const reportDetailInclude = {
  assignedCbo: { select: { id: true, name: true, district: true, phone: true, email: true } },
  reviewedBy: { select: { id: true, fullName: true } },
  assignedBy: { select: { id: true, fullName: true } },
  verifications: { orderBy: { createdAt: 'desc' }, include: { verifiedBy: { select: { id: true, fullName: true } } } },
  supportRequest: { select: { id: true, referenceNumber: true, status: true, title: true } },
} satisfies Prisma.PublicReportInclude;

export async function getReportForAdmin(id: string) {
  const report = await prisma.publicReport.findUnique({ where: { id }, include: reportDetailInclude });
  if (!report) throw notFound('Report');
  return report;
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
      return updated;
    }

    if (report.status !== 'SUBMITTED' && report.status !== 'UNDER_REVIEW') {
      throw invalidState('Only reports that have not yet been assigned can be rejected');
    }
    const updated = await tx.publicReport.update({
      where: { id },
      data: { status: 'REJECTED', rejectionReason: input.reason, reviewNotes: input.notes ?? report.reviewNotes, reviewedById: actor.id, reviewedAt: new Date() },
    });
    await audit(tx, { actorId: actor.id, action: 'report.rejected', entityType: 'PublicReport', entityId: id, ipAddress: ip, metadata: { reason: input.reason } });
    return updated;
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
      where: { id, status: report.status, updatedAt: report.updatedAt },
      data: {
        status: 'ASSIGNED', cboVisibility: 'ACTIVE', assignedCboId: cbo.id, assignedById: actor.id, assignedAt: new Date(),
        reviewNotes: input.notes ?? report.reviewNotes,
      },
      include: { assignedCbo: { select: { id: true, name: true } } },
    });
    await audit(tx, { actorId: actor.id, action: previousCboId ? 'report.reassigned' : 'report.assigned', entityType: 'PublicReport', entityId: id, ipAddress: ip, metadata: { cboId: cbo.id, previousCboId } });
    await notifyOrganization(tx, cbo.id, {
      type: 'REPORT_ASSIGNED',
      title: 'New report assigned to you',
      message: `${report.referenceNumber}: please follow up in ${report.community}, ${report.district}.`,
      link: links.cboReport(id),
    });
    return updated;
  });
}

// ---------------- CBO ----------------

/** Loads a report only if it is assigned to the caller's organisation; otherwise it does not exist for them. */
async function getOwnedReport(id: string, cboId: string) {
  const report = await prisma.publicReport.findFirst({ where: { id, assignedCboId: cboId, cboVisibility: { not: 'REMOVED' } }, include: reportDetailInclude });
  if (!report) throw notFound('Report');
  return report;
}

export const getReportForCbo = (id: string, user: OrgUser) => getOwnedReport(id, user.organizationId);

export async function editAssignedReport(id: string, input: z.infer<typeof editAssignedReportBody>, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const report = await getOwnedReportForChange(tx, id, user.organizationId);
    if (report.status !== 'ASSIGNED' || report.cboVisibility !== 'ACTIVE') {
      throw invalidState('Only active reports awaiting verification can be edited');
    }
    await updateAssignedReport(tx, report, input);
    await audit(tx, { actorId: user.id, action: 'report.cbo_edited', entityType: 'PublicReport', entityId: id, ipAddress: ip });
    return { id };
  });
}

export async function setAssignedReportVisibility(id: string, visibility: CboReportVisibility, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const report = await getOwnedReportForChange(tx, id, user.organizationId);
    if (report.cboVisibility === visibility) return { id };
    const allowed = visibility === 'ACTIVE'
      ? report.cboVisibility === 'ARCHIVED'
      : report.cboVisibility === 'ACTIVE' && (visibility === 'REMOVED' ? report.status === 'ASSIGNED' : ['ASSIGNED', 'VERIFIED'].includes(report.status));
    if (!allowed) throw invalidState('This action is unavailable for the current report status');
    await updateAssignedReport(tx, report, { cboVisibility: visibility });
    const action = visibility === 'ACTIVE' ? 'restored' : visibility === 'ARCHIVED' ? 'archived' : 'removed';
    await audit(tx, { actorId: user.id, action: `report.cbo_${action}`, entityType: 'PublicReport', entityId: id, ipAddress: ip });
    return { id };
  });
}

async function getOwnedReportForChange(tx: Prisma.TransactionClient, id: string, cboId: string) {
  const report = await tx.publicReport.findFirst({ where: { id, assignedCboId: cboId, cboVisibility: { not: 'REMOVED' } } });
  if (!report) throw notFound('Report');
  return report;
}

async function updateAssignedReport(
  tx: Prisma.TransactionClient,
  report: Awaited<ReturnType<typeof getOwnedReportForChange>>,
  data: Prisma.PublicReportUpdateManyMutationInput,
) {
  const result = await tx.publicReport.updateMany({
    where: { id: report.id, assignedCboId: report.assignedCboId, status: report.status, cboVisibility: report.cboVisibility, updatedAt: report.updatedAt },
    data,
  });
  if (result.count !== 1) throw invalidState('This report changed. Refresh it and try again');
}

const verificationToReportStatus = { VERIFIED: 'VERIFIED', NOT_VERIFIED: 'ASSIGNED', MORE_INFORMATION_REQUIRED: 'ASSIGNED', PENDING_VERIFICATION: 'ASSIGNED' } as const;

export async function verifyCase(id: string, input: z.infer<typeof verifyCaseBody>, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const report = await getOwnedReportForChange(tx, id, user.organizationId);
    if (report.cboVisibility !== 'ACTIVE' || (report.status !== 'ASSIGNED' && report.status !== 'VERIFIED')) {
      throw invalidState('This report can no longer be verified');
    }

    await updateAssignedReport(tx, report, { status: verificationToReportStatus[input.status] });
    const verification = await tx.caseVerification.create({
      data: { reportId: id, organizationId: user.organizationId, verifiedById: user.id, ...input },
    });
    await audit(tx, { actorId: user.id, action: 'case.verification_recorded', entityType: 'PublicReport', entityId: id, ipAddress: ip, metadata: { status: input.status } });

    if (input.status === 'NOT_VERIFIED') {
      await notifyAdmins(tx, {
        type: 'CASE_NOT_VERIFIED',
        title: 'Case could not be verified',
        message: `${report.referenceNumber} was not verified by the assigned CBO.`,
        link: links.adminReport(id),
      });
    }
    return verification;
  });
}
