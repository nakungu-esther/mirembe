import type { InterventionStatus, ReferralStatus, SupportRequestStatus } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { flagOverdueRequests } from './supportRequest.service.js';
import type { OrgUser } from '../types/auth.js';

const ACTIVE_REQUEST: SupportRequestStatus[] = ['OPEN', 'DISPATCHED', 'PARTIALLY_ACCEPTED', 'ACCEPTED', 'IN_PROGRESS', 'UNRESOLVED', 'ESCALATED'];
const AWAITING_RESPONSE: ReferralStatus[] = ['PENDING', 'MORE_INFORMATION_REQUIRED'];
const ACTIVE_INTERVENTION: InterventionStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'PARTIALLY_COMPLETED'];

const toCounts = <K extends string>(rows: { key: K; count: number }[]) => rows.map((r) => ({ key: r.key, count: r.count }));

export async function adminDashboard() {
  await flagOverdueRequests();
  const [
    totalReports, awaitingReview, assignedReports, verifiedOrganizations, pendingOrganizations,
    activeRequests, unresolvedRequests, escalatedRequests, resolvedRequests, byCategory, byStatus, recentActivity, orgsByTypeStatus,
  ] = await Promise.all([
    prisma.publicReport.count(),
    prisma.publicReport.count({ where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } } }),
    prisma.publicReport.count({ where: { assignedCboId: { not: null } } }),
    prisma.organization.count({ where: { verificationStatus: 'VERIFIED' } }),
    prisma.organization.count({ where: { verificationStatus: 'PENDING' } }),
    prisma.supportRequest.count({ where: { status: { in: ACTIVE_REQUEST } } }),
    prisma.supportRequest.count({ where: { status: 'UNRESOLVED' } }),
    prisma.supportRequest.count({ where: { status: 'ESCALATED' } }),
    prisma.supportRequest.count({ where: { status: 'RESOLVED' } }),
    prisma.publicReport.groupBy({ by: ['category'], _count: { _all: true } }),
    prisma.supportRequest.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 12, include: { actor: { select: { fullName: true, role: true } } } }),
    prisma.organization.groupBy({ by: ['type', 'verificationStatus'], _count: { _all: true } }),
  ]);

  return {
    /** One row per organisation type and verification status that has at least one organisation. */
    organizationsByTypeAndStatus: orgsByTypeStatus.map((r) => ({ type: r.type, status: r.verificationStatus, count: r._count._all })),
    stats: { totalReports, awaitingReview, assignedReports, verifiedOrganizations, pendingOrganizations, activeRequests, unresolvedRequests, escalatedRequests, resolvedRequests },
    reportsByCategory: toCounts(byCategory.map((r) => ({ key: r.category, count: r._count._all }))),
    requestsByStatus: toCounts(byStatus.map((r) => ({ key: r.status, count: r._count._all }))),
    recentActivity,
  };
}

export async function cboDashboard(user: OrgUser) {
  await flagOverdueRequests();
  const org = user.organizationId;
  const [
    assignedReports, pendingVerification, verifiedCases, activeRequests, totalReferrals, acceptedReferrals,
    pendingResponses, unresolved, recentUpdates, byStatus,
  ] = await Promise.all([
    prisma.publicReport.count({ where: { assignedCboId: org } }),
    prisma.publicReport.count({ where: { assignedCboId: org, status: 'ASSIGNED' } }),
    prisma.publicReport.count({ where: { assignedCboId: org, status: { in: ['VERIFIED', 'CONVERTED_TO_SUPPORT_REQUEST'] } } }),
    prisma.supportRequest.count({ where: { cboId: org, status: { in: ACTIVE_REQUEST } } }),
    prisma.referral.count({ where: { supportRequest: { cboId: org } } }),
    prisma.referral.count({ where: { supportRequest: { cboId: org }, status: 'ACCEPTED' } }),
    prisma.referral.count({ where: { supportRequest: { cboId: org }, status: { in: AWAITING_RESPONSE } } }),
    prisma.supportRequest.findMany({
      where: { cboId: org, status: { in: ['UNRESOLVED', 'ESCALATED'] } },
      select: { id: true, referenceNumber: true, title: true, status: true, unresolvedReason: true, unresolvedAt: true, community: true, district: true },
      orderBy: { unresolvedAt: 'asc' },
    }),
    prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 10 }),
    prisma.supportRequest.groupBy({ by: ['status'], where: { cboId: org }, _count: { _all: true } }),
  ]);
  return {
    stats: { assignedReports, pendingVerification, verifiedCases, activeRequests, totalReferrals, acceptedReferrals, pendingResponses, unresolvedRequests: unresolved.length },
    unresolved,
    recentUpdates,
    requestsByStatus: toCounts(byStatus.map((r) => ({ key: r.status, count: r._count._all }))),
  };
}

export async function ngoDashboard(user: OrgUser) {
  const ngoId = user.organizationId;
  const [byStatus, activeInterventions, completedInterventions, org, recentReferrals] = await Promise.all([
    prisma.referral.groupBy({ by: ['status'], where: { ngoId }, _count: { _all: true } }),
    prisma.intervention.count({ where: { ngoId, status: { in: ACTIVE_INTERVENTION } } }),
    prisma.intervention.count({ where: { ngoId, status: 'COMPLETED' } }),
    prisma.organization.findUniqueOrThrow({ where: { id: ngoId }, select: { availableCapacity: true } }),
    prisma.referral.findMany({
      where: { ngoId },
      orderBy: { createdAt: 'desc' },
      take: 6,
      select: { id: true, status: true, createdAt: true, supportRequest: { select: { referenceNumber: true, title: true, urgency: true, district: true } } },
    }),
  ]);
  const count = (s: ReferralStatus) => byStatus.find((r) => r.status === s)?._count._all ?? 0;
  return {
    stats: {
      incomingReferrals: byStatus.reduce((n, r) => n + r._count._all, 0),
      pendingResponses: count('PENDING') + count('MORE_INFORMATION_REQUIRED'),
      acceptedReferrals: count('ACCEPTED'),
      declinedReferrals: count('DECLINED'),
      moreInformationRequired: count('MORE_INFORMATION_REQUIRED'),
      activeInterventions,
      completedInterventions,
      availableCapacity: org.availableCapacity,
    },
    recentReferrals,
  };
}
