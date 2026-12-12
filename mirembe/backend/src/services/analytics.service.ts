import { Prisma, SupportCategory } from '@prisma/client';
import { prisma } from '../lib/prisma.js';

/**
 * Aggregates for dashboards and analytics. Every number is computed from the database at request
 * time; nothing is estimated. A scope narrows the data to one CBO's or one NGO's records.
 */
export type AnalyticsScope = { kind: 'platform' } | { kind: 'cbo'; cboId: string } | { kind: 'ngo'; ngoId: string };

const count = <K extends string>(rows: { key: K; _count: { _all: number } }[]) => rows.map((r) => ({ key: r.key, count: r._count._all }));

function referralWhere(scope: AnalyticsScope): Prisma.ReferralWhereInput {
  if (scope.kind === 'cbo') return { OR: [{ cboId: scope.cboId }, { supportRequest: { cboId: scope.cboId } }] };
  if (scope.kind === 'ngo') return { ngoId: scope.ngoId };
  return {};
}
function requestWhere(scope: AnalyticsScope): Prisma.SupportRequestWhereInput {
  if (scope.kind === 'cbo') return { cboId: scope.cboId };
  if (scope.kind === 'ngo') return { referrals: { some: { ngoId: scope.ngoId } } };
  return {};
}
function interventionWhere(scope: AnalyticsScope): Prisma.InterventionWhereInput {
  if (scope.kind === 'cbo') return { referral: referralWhere(scope) };
  if (scope.kind === 'ngo') return { ngoId: scope.ngoId };
  return {};
}

/** Six calendar months ending this month, oldest first, with zero-filled gaps. */
function lastSixMonths(rows: { month: Date; count: bigint | number }[]) {
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1)));
  const byKey = new Map(rows.map((r) => [new Date(r.month).toISOString().slice(0, 7), Number(r.count)]));
  return months.map((m) => ({ month: m.toISOString().slice(0, 7), count: byKey.get(m.toISOString().slice(0, 7)) ?? 0 }));
}

/** Average hours between a referral being sent and the NGO answering, over answered referrals. */
async function averageResponseHours(scope: AnalyticsScope): Promise<number | null> {
  const filter =
    scope.kind === 'cbo' ? Prisma.sql`AND COALESCE(r."cboId", sr."cboId") = ${scope.cboId}` : scope.kind === 'ngo' ? Prisma.sql`AND r."ngoId" = ${scope.ngoId}` : Prisma.empty;
  const rows = await prisma.$queryRaw<{ hours: number | null }[]>`
    SELECT AVG(EXTRACT(EPOCH FROM (r."respondedAt" - r."createdAt")) / 3600.0)::float AS hours
    FROM "Referral" r LEFT JOIN "SupportRequest" sr ON sr.id = r."supportRequestId"
    WHERE r."respondedAt" IS NOT NULL ${filter}`;
  const hours = rows[0]?.hours;
  return hours === null || hours === undefined ? null : Math.round(hours * 10) / 10;
}

/** Per-NGO answers: how many referrals each NGO received and how it responded. */
async function ngoResponsePatterns(scope: AnalyticsScope) {
  const grouped = await prisma.referral.groupBy({ by: ['ngoId', 'status'], where: referralWhere(scope), _count: { _all: true } });
  const ngoIds = [...new Set(grouped.map((g) => g.ngoId))];
  const names = new Map((await prisma.organization.findMany({ where: { id: { in: ngoIds } }, select: { id: true, name: true } })).map((o) => [o.id, o.name]));
  const byNgo = new Map<string, { ngoId: string; name: string; total: number; accepted: number; declined: number; pending: number; moreInformation: number }>();
  for (const g of grouped) {
    const row = byNgo.get(g.ngoId) ?? { ngoId: g.ngoId, name: names.get(g.ngoId) ?? 'Unknown', total: 0, accepted: 0, declined: 0, pending: 0, moreInformation: 0 };
    const n = g._count._all;
    row.total += n;
    if (g.status === 'ACCEPTED') row.accepted += n;
    else if (g.status === 'DECLINED') row.declined += n;
    else if (g.status === 'PENDING') row.pending += n;
    else if (g.status === 'MORE_INFORMATION_REQUIRED') row.moreInformation += n;
    byNgo.set(g.ngoId, row);
  }
  return [...byNgo.values()].sort((a, b) => b.total - a.total).slice(0, 12);
}

export async function analytics(scope: AnalyticsScope) {
  const reportScope: Prisma.PublicReportWhereInput =
    scope.kind === 'cbo' ? { assignedCboId: scope.cboId } : scope.kind === 'ngo' ? { supportRequest: { referrals: { some: { ngoId: scope.ngoId } } } } : {};
  const monthFilter =
    scope.kind === 'cbo' ? Prisma.sql`AND "assignedCboId" = ${scope.cboId}` :
    scope.kind === 'ngo' ? Prisma.sql`AND id IN (SELECT sr."reportId" FROM "SupportRequest" sr JOIN "Referral" r ON r."supportRequestId" = sr.id WHERE r."ngoId" = ${scope.ngoId})` :
    Prisma.empty;

  const [
    reportsByCategory, reportsByDistrict, reportsByStatus, reportMonths, requestsByStatus, requestsByUrgency,
    referralsByStatus, interventionsByStatus, avgResponseHours, ngoPatterns, totals,
  ] = await Promise.all([
    prisma.publicReport.groupBy({ by: ['category'], where: reportScope, _count: { _all: true } }),
    prisma.publicReport.groupBy({ by: ['district'], where: reportScope, _count: { _all: true }, orderBy: { _count: { district: 'desc' } }, take: 10 }),
    prisma.publicReport.groupBy({ by: ['status'], where: reportScope, _count: { _all: true } }),
    prisma.$queryRaw<{ month: Date; count: bigint }[]>`
      SELECT date_trunc('month', "createdAt") AS month, COUNT(*) AS count FROM "PublicReport"
      WHERE "createdAt" >= date_trunc('month', NOW()) - INTERVAL '5 months' ${monthFilter}
      GROUP BY 1 ORDER BY 1`,
    prisma.supportRequest.groupBy({ by: ['status'], where: requestWhere(scope), _count: { _all: true } }),
    prisma.supportRequest.groupBy({ by: ['urgency'], where: requestWhere(scope), _count: { _all: true } }),
    prisma.referral.groupBy({ by: ['status'], where: referralWhere(scope), _count: { _all: true } }),
    prisma.intervention.groupBy({ by: ['status'], where: interventionWhere(scope), _count: { _all: true } }),
    averageResponseHours(scope),
    scope.kind === 'ngo' ? Promise.resolve([]) : ngoResponsePatterns(scope),
    Promise.all([
      prisma.supportRequest.count({ where: { ...requestWhere(scope), status: 'RESOLVED' } }),
      prisma.supportRequest.count({ where: requestWhere(scope) }),
      prisma.referral.count({ where: { ...referralWhere(scope), status: { in: ['ACCEPTED', 'DECLINED'] } } }),
      prisma.referral.count({ where: { ...referralWhere(scope), status: 'ACCEPTED' } }),
    ]),
  ]);

  const [resolved, totalRequests, decided, accepted] = totals;
  return {
    reportsByCategory: count(reportsByCategory.map((r) => ({ key: r.category, _count: r._count }))),
    reportsByDistrict: reportsByDistrict.map((r) => ({ key: r.district, count: r._count._all })),
    reportsByStatus: count(reportsByStatus.map((r) => ({ key: r.status, _count: r._count }))),
    reportsOverTime: lastSixMonths(reportMonths),
    requestsByStatus: count(requestsByStatus.map((r) => ({ key: r.status, _count: r._count }))),
    requestsByUrgency: count(requestsByUrgency.map((r) => ({ key: r.urgency, _count: r._count }))),
    referralsByStatus: count(referralsByStatus.map((r) => ({ key: r.status, _count: r._count }))),
    interventionsByStatus: count(interventionsByStatus.map((r) => ({ key: r.status, _count: r._count }))),
    ngoResponsePatterns: ngoPatterns,
    summary: {
      averageResponseHours: avgResponseHours,
      // Shares are null when there is nothing to divide by, rather than a misleading 0%.
      acceptanceRate: decided > 0 ? Math.round((accepted / decided) * 1000) / 10 : null,
      resolutionRate: totalRequests > 0 ? Math.round((resolved / totalRequests) * 1000) / 10 : null,
      resolvedRequests: resolved,
      totalRequests,
    },
  };
}

/** Public, aggregate-only figures for the landing page. No record-level data. */
export async function publicStats() {
  const [reportsReceived, cbos, ngos, rehab, referralsSent, resolved, people] = await Promise.all([
    prisma.publicReport.count(),
    prisma.organization.count({ where: { type: 'CBO', verificationStatus: 'VERIFIED' } }),
    prisma.organization.count({ where: { type: 'NGO', verificationStatus: 'VERIFIED' } }),
    prisma.organization.count({ where: { type: 'REHABILITATION_CENTRE', verificationStatus: 'VERIFIED' } }),
    prisma.referral.count(),
    prisma.supportRequest.count({ where: { status: 'RESOLVED' } }),
    prisma.supportRequest.aggregate({ where: { status: 'RESOLVED' }, _sum: { peopleAffected: true } }),
  ]);
  return {
    reportsReceived,
    verifiedCbos: cbos,
    verifiedNgos: ngos,
    verifiedRehabilitationCentres: rehab,
    referralsSent,
    requestsResolved: resolved,
    peopleSupported: people._sum.peopleAffected ?? 0,
  };
}

/**
 * Per support category: active services, organisations offering them (all and verified), and how many
 * reports and support requests used the category. Categories are the fixed SupportCategory enum.
 */
export async function serviceCategoryOverview() {
  const [services, reports, requests] = await Promise.all([
    prisma.service.findMany({ select: { category: true, isActive: true, availability: true, organizationId: true, organization: { select: { verificationStatus: true } } } }),
    prisma.publicReport.groupBy({ by: ['category'], _count: { _all: true } }),
    prisma.supportRequest.groupBy({ by: ['category'], _count: { _all: true } }),
  ]);
  const categories = Object.values(SupportCategory);
  return categories.map((category) => {
    const rows = services.filter((s) => s.category === category);
    const active = rows.filter((s) => s.isActive);
    return {
      category,
      activeServices: active.length,
      inactiveServices: rows.length - active.length,
      availableServices: active.filter((s) => s.availability === 'AVAILABLE').length,
      organizations: new Set(active.map((s) => s.organizationId)).size,
      verifiedOrganizations: new Set(active.filter((s) => s.organization.verificationStatus === 'VERIFIED').map((s) => s.organizationId)).size,
      reports: reports.find((r) => r.category === category)?._count._all ?? 0,
      supportRequests: requests.find((r) => r.category === category)?._count._all ?? 0,
    };
  });
}
