// Community intelligence for CBOs: their own local needs assessments (CBO-reported information, not
// official statistics) and community trends computed only from the CBO's own platform records.
import type { Prisma } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { notFound } from '../utils/errors.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { audit } from './audit.service.js';
import { assertOwnFiles, describeFiles } from './file.service.js';
import { publicView } from './statistics.service.js';
import type { StatisticCategory, SupportCategory } from '@prisma/client';
import type { OrgUser } from '../types/auth.js';
import type { needsAssessmentBody, needsAssessmentUpdateBody, needsListQuery } from '../validators/cbo.validators.js';

export const NEEDS_DISCLAIMER = 'CBO-reported information, not official national statistics.';

const RELATED_STATISTICS: Partial<Record<SupportCategory, StatisticCategory[]>> = {
  EDUCATION: ['EDUCATION'],
  FOOD: ['FOOD_INSECURITY', 'POVERTY_BASIC_NEEDS'],
  HEALTH: ['HEALTHCARE'],
  SHELTER: ['SHELTER'],
  PROTECTION: ['CHILD_PROTECTION'],
  DISABILITY: ['DISABILITY'],
  WATER_SANITATION: ['POVERTY_BASIC_NEEDS'],
  LIVELIHOOD: ['POVERTY_BASIC_NEEDS'],
  REHABILITATION: ['SUBSTANCE_USE'],
  COUNSELLING: ['HEALTHCARE'],
  WOMEN_FAMILY: ['GENDER_BASED_VIOLENCE', 'CHILD_PROTECTION'],
};

export async function createAssessment(input: z.infer<typeof needsAssessmentBody>, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const documentIds = await assertOwnFiles(tx, user.organizationId, input.documentIds, 'NEEDS_ASSESSMENT');
    const assessment = await tx.needsAssessment.create({ data: { ...input, documentIds, organizationId: user.organizationId, createdById: user.id } });
    await audit(tx, { actorId: user.id, action: 'needs_assessment.created', entityType: 'NeedsAssessment', entityId: assessment.id, ipAddress: ip });
    return assessment;
  });
}

export async function archiveAssessment(id: string, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.needsAssessment.findFirst({ where: { id, organizationId: user.organizationId, archivedAt: null }, select: { id: true } });
    if (!existing) throw notFound('Needs assessment');
    const updated = await tx.needsAssessment.update({ where: { id }, data: { archivedAt: new Date() } });
    await audit(tx, { actorId: user.id, action: 'needs_assessment.archived', entityType: 'NeedsAssessment', entityId: id, ipAddress: ip });
    return updated;
  });
}

export async function updateAssessment(id: string, input: z.infer<typeof needsAssessmentUpdateBody>, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.needsAssessment.findFirst({ where: { id, organizationId: user.organizationId, archivedAt: null }, select: { id: true } });
    if (!existing) throw notFound('Needs assessment');
    const documentIds = input.documentIds ? await assertOwnFiles(tx, user.organizationId, input.documentIds, 'NEEDS_ASSESSMENT') : undefined;
    const updated = await tx.needsAssessment.update({ where: { id }, data: { ...input, documentIds } });
    await audit(tx, { actorId: user.id, action: 'needs_assessment.updated', entityType: 'NeedsAssessment', entityId: id, ipAddress: ip, metadata: { fields: Object.keys(input) } });
    return updated;
  });
}

export async function listAssessments(q: z.infer<typeof needsListQuery>, user: OrgUser) {
  const where: Prisma.NeedsAssessmentWhereInput = {
    organizationId: user.organizationId,
    archivedAt: null,
    category: q.category,
    priority: q.priority,
    ...(q.district && { district: { equals: q.district, mode: 'insensitive' } }),
    ...(q.search && {
      OR: [
        { title: { contains: q.search, mode: 'insensitive' } },
        { subcounty: { contains: q.search, mode: 'insensitive' } },
        { parish: { contains: q.search, mode: 'insensitive' } },
        { village: { contains: q.search, mode: 'insensitive' } },
      ],
    }),
  };
  const [items, total] = await Promise.all([
    prisma.needsAssessment.findMany({
      where, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q),
      select: { id: true, title: true, district: true, subcounty: true, parish: true, village: true, assessmentDate: true, category: true, priority: true, estimatedAffected: true, createdAt: true },
    }),
    prisma.needsAssessment.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total), disclaimer: NEEDS_DISCLAIMER };
}

export async function getAssessment(id: string, user: OrgUser) {
  const assessment = await prisma.needsAssessment.findFirst({
    where: { id, organizationId: user.organizationId },
    include: { createdBy: { select: { id: true, fullName: true } } },
  });
  if (!assessment) throw notFound('Needs assessment');
  const categories = RELATED_STATISTICS[assessment.category] ?? [];
  const related = categories.length === 0 ? [] : await prisma.socialStatistic.findMany({
    where: {
      verificationStatus: 'VERIFIED', category: { in: categories },
      OR: [{ geographicArea: { equals: assessment.district, mode: 'insensitive' } }, { geographicLevel: 'NATIONAL' }],
    },
    include: { source: true }, orderBy: [{ dataYear: 'desc' }], take: 6,
  });
  return {
    ...assessment, files: await describeFiles(prisma, assessment.documentIds), disclaimer: NEEDS_DISCLAIMER,
    relatedPublished: related.map((row) => publicView(row)),
    relatedPublishedNote: 'These published figures concern a related topic. They do not measure this assessment, and they are not confirmation of the CBO estimate.',
  };
}

// ---------------- Community trends ----------------

const MAX_MONTHS = 24;
const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

/** Consecutive months from the earliest record to now (at most 24), so gaps show as zero rather than vanishing. */
function monthRange(dates: Date[], now: Date) {
  if (dates.length === 0) return [];
  const first = dates.reduce((a, b) => (a < b ? a : b));
  const start = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1));
  const floor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (MAX_MONTHS - 1), 1));
  const months: string[] = [];
  for (let d = start < floor ? floor : start; d <= now; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) months.push(monthKey(d));
  return months;
}

function series(dates: Date[], months: string[]) {
  const counts = new Map(months.map((m) => [m, 0]));
  for (const d of dates) {
    const k = monthKey(d);
    if (counts.has(k)) counts.set(k, counts.get(k)! + 1);
  }
  return months.map((month) => ({ month, count: counts.get(month)! }));
}

function tally<T extends string>(values: T[]) {
  const m = new Map<T, number>();
  for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
}

/**
 * Counts by month and by category from the CBO's own records only. A series is marked as having
 * enough data for a trend only when records fall in at least two different months; otherwise the
 * page shows the counts without drawing a trend. No rates or percentages are derived.
 */
export async function communityTrends(user: OrgUser, now = new Date()) {
  const org = user.organizationId;
  const [reports, requests, assessments, outcomes] = await Promise.all([
    prisma.publicReport.findMany({ where: { assignedCboId: org }, select: { assignedAt: true, createdAt: true, category: true } }),
    prisma.supportRequest.findMany({ where: { cboId: org }, select: { createdAt: true, category: true, district: true } }),
    prisma.needsAssessment.findMany({ where: { organizationId: org }, select: { assessmentDate: true, category: true, priority: true, subcounty: true } }),
    prisma.caseOutcome.findMany({ where: { supportRequest: { cboId: org } }, select: { createdAt: true, status: true } }),
  ]);
  const reportDates = reports.map((r) => r.assignedAt ?? r.createdAt);
  const requestDates = requests.map((r) => r.createdAt);
  const assessmentDates = assessments.map((a) => a.assessmentDate);
  const outcomeDates = outcomes.map((o) => o.createdAt);
  const months = monthRange([...reportDates, ...requestDates, ...assessmentDates, ...outcomeDates], now);
  const distinctMonths = (dates: Date[]) => new Set(dates.map(monthKey)).size;

  const build = (label: string, dates: Date[]) => ({
    label, total: dates.length, distinctMonths: distinctMonths(dates), enoughForTrend: distinctMonths(dates) >= 2, points: series(dates, months),
  });
  return {
    generatedAt: now,
    months,
    series: {
      assignedReports: build('Reports assigned to you', reportDates),
      supportRequests: build('Support requests created', requestDates),
      needsAssessments: build('Needs assessments recorded', assessmentDates),
      caseOutcomes: build('Case outcomes confirmed', outcomeDates),
    },
    breakdowns: {
      reportsByCategory: tally(reports.map((r) => r.category)),
      requestsByCategory: tally(requests.map((r) => r.category)),
      assessmentsByCategory: tally(assessments.map((a) => a.category)),
      assessmentsByPriority: tally(assessments.map((a) => a.priority)),
      assessmentsBySubcounty: tally(assessments.map((a) => a.subcounty)).slice(0, 15),
      outcomesByStatus: tally(outcomes.map((o) => o.status)),
    },
    source: 'Your organisation’s records on Mirembe: assigned reports, support requests, needs assessments and confirmed outcomes.',
  };
}
