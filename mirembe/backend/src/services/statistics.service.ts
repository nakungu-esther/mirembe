/**
 * National social statistics (externally published figures) and Mirembe platform impact (computed
 * from platform records). The two are deliberately separate: different functions, different
 * endpoints, different response shapes, and nothing here ever adds one to the other.
 */
import { randomBytes } from 'node:crypto';
import { Prisma, type SocialStatistic, type StatisticCategory, type StatisticClassification, type StatisticSource } from '@prisma/client';
import { prisma, type Db } from '../lib/prisma.js';
import { audit } from './audit.service.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { badRequest, conflict, invalidState, notFound } from '../utils/errors.js';
import type { AuthUser } from '../types/auth.js';
import type {
  AdminStatisticListQuery,
  CreateStatisticInput,
  PublicStatisticListQuery,
  ReviewStatisticInput,
  UpdateStatisticInput,
} from '../validators/statistics.validators.js';

export const CATEGORY_LABELS: Record<StatisticCategory, string> = {
  EDUCATION: 'Education',
  STREET_CONNECTED_CHILDREN: 'Street-connected children',
  SUBSTANCE_USE: 'Substance use and rehabilitation',
  CHILD_PROTECTION: 'Child protection',
  POVERTY_BASIC_NEEDS: 'Poverty and basic needs',
  DISABILITY: 'Disability',
  FOOD_INSECURITY: 'Food insecurity',
  GENDER_BASED_VIOLENCE: 'Gender-based violence',
  HEALTHCARE: 'Healthcare',
  SHELTER: 'Shelter',
};
const CATEGORY_ORDER = Object.keys(CATEGORY_LABELS) as StatisticCategory[];

/** Data more than this many years old is flagged as outdated wherever it is shown. */
export const OUTDATED_AFTER_YEARS = 5;
export const isOutdated = (dataYear: number, now = new Date()) => now.getFullYear() - dataYear > OUTDATED_AFTER_YEARS;

const CLASSIFICATION_LABELS: Record<StatisticClassification, string> = {
  OFFICIAL_UGANDA_STATISTIC: 'Official Uganda statistic',
  UGANDA_RESEARCH_FINDING: 'Uganda research finding',
  HISTORICAL_UGANDA_ESTIMATE: 'Historical Uganda estimate',
  DISTRICT_ADMINISTRATIVE_STATISTIC: 'District administrative statistic',
  CBO_REPORTED_ESTIMATE: 'CBO-reported estimate',
};

/** Labels a figure from the publication and the population it describes. A study sample is never called official. */
export function classifyStatistic(input: { sourceOrganization: string; geographicLevel: string }): StatisticClassification {
  const organization = input.sourceOrganization.toLowerCase();
  if (organization.includes('retrak') || organization.includes('enumeration of children on the streets')) return 'HISTORICAL_UGANDA_ESTIMATE';
  if (organization.includes('peer-reviewed') || input.geographicLevel === 'STUDY_POPULATION' || input.geographicLevel === 'COMMUNITY') return 'UGANDA_RESEARCH_FINDING';
  return 'OFFICIAL_UGANDA_STATISTIC';
}

/**
 * Two statistics describe the same thing when these match. Only one of them may be active
 * (pending or verified) at a time, so the same figure is never shown twice from two publications.
 */
export const sameMeasure = (s: Pick<SocialStatistic, 'indicatorCode' | 'geographicArea' | 'breakdownDimension' | 'breakdownValue' | 'dataPeriod'>) => ({
  indicatorCode: s.indicatorCode,
  geographicArea: { equals: s.geographicArea, mode: 'insensitive' as const },
  breakdownDimension: s.breakdownDimension,
  breakdownValue: s.breakdownValue,
  dataPeriod: { equals: s.dataPeriod, mode: 'insensitive' as const },
});

export async function lockStatisticMeasure(db: Db, s: Parameters<typeof sameMeasure>[0]) {
  const key = JSON.stringify([s.indicatorCode, s.geographicArea.toLowerCase(), s.breakdownDimension, s.breakdownValue, s.dataPeriod.toLowerCase()]);
  await db.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

type WithSource = SocialStatistic & { source: StatisticSource };

const sourceView = (s: StatisticSource) => ({ id: s.id, organization: s.organization, title: s.title, url: s.url, publicationYear: s.publicationYear });

/** What anyone may see about a verified statistic. */
export function publicView(s: WithSource, now = new Date()) {
  return {
    id: s.id,
    title: s.title,
    description: s.description,
    category: s.category,
    categoryLabel: CATEGORY_LABELS[s.category],
    indicatorCode: s.indicatorCode,
    value: Number(s.value),
    valueQualifier: s.valueQualifier,
    unit: s.unit,
    country: s.country,
    geographicLevel: s.geographicLevel,
    geographicArea: s.geographicArea,
    populationGroup: s.populationGroup,
    ageRange: s.ageRange,
    breakdownDimension: s.breakdownDimension,
    breakdownValue: s.breakdownValue,
    dataPeriod: s.dataPeriod,
    dataYear: s.dataYear,
    publicationYear: s.publicationYear,
    source: sourceView(s.source),
    sourceLocation: s.sourceLocation,
    methodology: s.methodology,
    caveats: s.caveats,
    classification: s.classification,
    classificationLabel: CLASSIFICATION_LABELS[s.classification],
    isHeadline: s.isHeadline,
    lastVerifiedAt: s.lastVerifiedAt,
    outdated: isOutdated(s.dataYear, now),
  };
}
export type PublicStatistic = ReturnType<typeof publicView>;

const adminInclude = {
  source: true,
  reviewedBy: { select: { id: true, fullName: true } },
  createdBy: { select: { id: true, fullName: true } },
  supersededBy: { select: { id: true, title: true, dataPeriod: true, verificationStatus: true } },
  supersedes: { select: { id: true, title: true, dataPeriod: true, verificationStatus: true } },
} satisfies Prisma.SocialStatisticInclude;
type AdminRow = Prisma.SocialStatisticGetPayload<{ include: typeof adminInclude }>;

function adminView(s: AdminRow) {
  return {
    ...publicView(s),
    slug: s.slug,
    verificationStatus: s.verificationStatus,
    reviewNote: s.reviewNote,
    reviewedBy: s.reviewedBy,
    archivedAt: s.archivedAt,
    archiveReason: s.archiveReason,
    supersededBy: s.supersededBy,
    supersedes: s.supersedes,
    createdBy: s.createdBy,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

// ---------------------------------------------------------------- public

const VERIFIED = { verificationStatus: 'VERIFIED' } as const;

function searchFilter(search?: string): Prisma.SocialStatisticWhereInput {
  if (!search) return {};
  const contains = { contains: search, mode: 'insensitive' as const };
  return { OR: [{ title: contains }, { description: contains }, { geographicArea: contains }, { populationGroup: contains }, { source: { organization: contains } }] };
}

export async function listPublicStatistics(q: PublicStatisticListQuery) {
  const where: Prisma.SocialStatisticWhereInput = {
    ...VERIFIED,
    ...(q.category ? { category: q.category } : {}),
    ...(q.geographicLevel ? { geographicLevel: q.geographicLevel } : {}),
    ...(q.classification ? { classification: q.classification } : {}),
    ...searchFilter(q.search),
  };
  const [rows, total] = await Promise.all([
    prisma.socialStatistic.findMany({ where, include: { source: true }, orderBy: [{ [q.sortBy]: q.sortOrder }, { title: 'asc' }, { id: 'asc' }], ...pageArgs(q) }),
    prisma.socialStatistic.count({ where }),
  ]);
  const now = new Date();
  return { items: rows.map((r) => publicView(r, now)), meta: pageMeta(q, total) };
}

export async function getPublicStatistic(id: string) {
  const row = await prisma.socialStatistic.findFirst({ where: { id, ...VERIFIED }, include: { source: true } });
  if (!row) throw notFound('Statistic');
  return publicView(row);
}

interface ChartSource { organization: string; title: string; url: string; publicationYear: number }
const chartSources = (items: PublicStatistic[]): ChartSource[] =>
  [...new Map(items.map((s) => [s.source.url, { organization: s.source.organization, title: s.source.title, url: s.source.url, publicationYear: s.source.publicationYear ?? s.publicationYear }])).values()];

/**
 * A line over time: the same indicator, area and breakdown observed in at least two different
 * periods. Single observations never become a trend.
 */
export function buildTrends(stats: PublicStatistic[]) {
  const groups = new Map<string, PublicStatistic[]>();
  for (const s of stats) {
    const key = [s.indicatorCode, s.geographicArea.toLowerCase(), s.breakdownDimension ?? '', s.breakdownValue ?? '', s.unit].join('|');
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.values()]
    .filter((g) => new Set(g.map((s) => s.dataPeriod)).size >= 2 && new Set(g.map((s) => s.dataYear)).size === g.length)
    .map((g) => {
      const points = [...g].sort((a, b) => a.dataYear - b.dataYear);
      const first = points[0]!;
      const latest = points[points.length - 1]!;
      const years = new Set(points.map((point) => point.dataYear));
      const missingYears: number[] = [];
      for (let year = first.dataYear + 1; year < latest.dataYear; year++) if (!years.has(year)) missingYears.push(year);
      const comparable = missingYears.length === 0 && points.every((point) => point.valueQualifier === 'EXACT');
      const direction = !comparable ? 'INSUFFICIENT_COMPARABLE_DATA'
        : latest.value > first.value ? 'INCREASING'
        : latest.value < first.value ? 'DECREASING'
        : 'NO_MEANINGFUL_CHANGE';
      const directionNote = direction === 'INSUFFICIENT_COMPARABLE_DATA'
        ? (missingYears.length > 0
          ? `No figure is recorded for ${missingYears.join(', ')}. Those years are left blank, and no change is calculated across the gap.`
          : 'These points are not all exact published values, so no increase or decrease is calculated.')
        : direction === 'INCREASING' ? 'The latest comparable figure is higher than the earliest. This is not a growth percentage.'
        : direction === 'DECREASING' ? 'The latest comparable figure is lower than the earliest. This is not a growth percentage.'
        : 'The earliest and latest comparable figures are the same.';
      return {
        key: `${first.indicatorCode}:${first.geographicArea}:${first.breakdownValue ?? 'all'}`,
        indicatorCode: first.indicatorCode,
        title: first.title,
        category: first.category,
        unit: first.unit,
        geographicArea: first.geographicArea,
        breakdown: first.breakdownValue,
        populationGroup: first.populationGroup,
        dataPeriods: points.map((p) => p.dataPeriod),
        direction,
        missingYears,
        points: points.map((p) => ({ statisticId: p.id, label: p.dataPeriod, value: p.value, valueQualifier: p.valueQualifier })),
        sources: chartSources(points),
        caveats: [directionNote, ...new Set(points.map((p) => p.caveats).filter((c): c is string => !!c))],
      };
    });
}

/**
 * Bars side by side: the same indicator and period, at the same geographic level, across areas
 * (regions, towns) or across one breakdown (sex, residence). Needs at least two bars.
 */
export function buildComparisons(stats: PublicStatistic[]) {
  const groups = new Map<string, PublicStatistic[]>();
  for (const s of stats) {
    // Overall national figures are the reference, not a bar among regions.
    if (s.geographicLevel === 'NATIONAL' && !s.breakdownDimension) continue;
    const key = [s.indicatorCode, s.dataPeriod, s.geographicLevel, s.breakdownDimension ?? '', s.unit].join('|');
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  return [...groups.values()]
    .filter((g) => g.length >= 2)
    .map((g) => {
      const first = g[0]!;
      const byArea = !first.breakdownDimension;
      const items = [...g].sort((a, b) => b.value - a.value);
      return {
        key: `${first.indicatorCode}:${first.dataPeriod}:${first.geographicLevel}:${first.breakdownDimension ?? 'area'}`,
        indicatorCode: first.indicatorCode,
        title: first.title,
        category: first.category,
        unit: first.unit,
        dataPeriod: first.dataPeriod,
        geographicLevel: first.geographicLevel,
        dimension: byArea ? 'Area' : first.breakdownDimension!,
        items: items.map((s) => ({ statisticId: s.id, label: byArea ? s.geographicArea : s.breakdownValue!, value: s.value, valueQualifier: s.valueQualifier })),
        sources: chartSources(items),
        caveats: [...new Set(items.map((s) => s.caveats).filter((c): c is string => !!c))],
      };
    });
}

export const PUBLIC_HIGHLIGHT_LIMIT = 6;

/**
 * The few national figures shown on the public first page. Verified official Uganda statistics
 * only, overall figures (no breakdowns), headline figures first, then the most recent data.
 * Research findings, CBO estimates, community needs and platform impact are never included.
 */
export async function publicStatisticHighlights() {
  const rows = await prisma.socialStatistic.findMany({
    where: { ...VERIFIED, classification: 'OFFICIAL_UGANDA_STATISTIC', geographicLevel: 'NATIONAL', breakdownDimension: null },
    include: { source: true },
    orderBy: [{ isHeadline: 'desc' }, { dataYear: 'desc' }, { title: 'asc' }],
    take: 40,
  });
  const now = new Date();
  // One figure per indicator, so the same measure never appears twice for different years.
  const seen = new Set<string>();
  const picked = rows.filter((r) => !isOutdated(r.dataYear, now) && !seen.has(r.indicatorCode) && seen.add(r.indicatorCode)).slice(0, PUBLIC_HIGHLIGHT_LIMIT);
  return picked.map((s) => {
    const v = publicView(s, now);
    return {
      id: v.id, title: v.title, categoryLabel: v.categoryLabel, value: v.value, valueQualifier: v.valueQualifier, unit: v.unit,
      populationGroup: v.populationGroup, geographicArea: v.geographicArea, dataPeriod: v.dataPeriod, dataYear: v.dataYear,
      publicationYear: v.publicationYear, caveats: v.caveats, lastVerifiedAt: v.lastVerifiedAt,
      source: { organization: v.source.organization, title: v.source.title, url: v.source.url },
    };
  });
}
export type PublicStatisticHighlight = Awaited<ReturnType<typeof publicStatisticHighlights>>[number];

/** Everything the public statistics page needs, from verified records only. */
export async function publicStatisticsOverview() {
  const rows = await prisma.socialStatistic.findMany({
    where: VERIFIED,
    include: { source: true },
    orderBy: [{ category: 'asc' }, { indicatorCode: 'asc' }, { dataYear: 'asc' }, { geographicArea: 'asc' }],
  });
  const now = new Date();
  const stats = rows.map((r) => publicView(r, now));
  const trends = buildTrends(stats);
  const comparisons = buildComparisons(stats);
  const lastVerifiedAt = stats.reduce<Date | null>((max, s) => (s.lastVerifiedAt && (!max || s.lastVerifiedAt > max) ? s.lastVerifiedAt : max), null);
  return {
    kind: 'NATIONAL_STATISTICS' as const,
    totalStatistics: stats.length,
    sourceCount: new Set(stats.map((s) => s.source.url)).size,
    lastVerifiedAt,
    outdatedAfterYears: OUTDATED_AFTER_YEARS,
    headlines: stats.filter((s) => s.isHeadline),
    categories: CATEGORY_ORDER.map((category) => ({
      category,
      label: CATEGORY_LABELS[category],
      statistics: stats.filter((s) => s.category === category),
      trends: trends.filter((t) => t.category === category),
      comparisons: comparisons.filter((c) => c.category === category),
    })),
  };
}

// ---------------------------------------------------------------- platform impact

/**
 * Mirembe's own figures, counted from platform records at request time. They describe what
 * happened on Mirembe only and are never combined with national statistics. A figure the platform
 * does not record is returned as null with the reason, never estimated.
 */
export async function platformImpact() {
  const acceptedRequestWhere: Prisma.SupportRequestWhereInput = { referrals: { some: { status: 'ACCEPTED' } } };
  const rehabRequestWhere: Prisma.SupportRequestWhereInput = { referrals: { some: { ngo: { type: 'REHABILITATION_CENTRE' } } } };
  const [reports, requests, educationCases, referrals, accepted, rehabReferrals, rehabPeople, completed, acceptedPeople, outcomes] = await Promise.all([
    prisma.publicReport.count(),
    prisma.supportRequest.count(),
    prisma.supportRequest.count({ where: { category: 'EDUCATION' } }),
    prisma.referral.count(),
    prisma.referral.count({ where: { status: 'ACCEPTED' } }),
    prisma.referral.count({ where: { ngo: { type: 'REHABILITATION_CENTRE' } } }),
    prisma.supportRequest.aggregate({ where: rehabRequestWhere, _sum: { peopleAffected: true } }),
    prisma.intervention.count({ where: { status: 'COMPLETED' } }),
    prisma.supportRequest.aggregate({ where: acceptedRequestWhere, _sum: { peopleAffected: true } }),
    prisma.caseOutcome.findMany({ distinct: ['supportRequestId'], orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { status: true, peopleSupported: true } }),
  ]);
  const notRecorded = (reason: string) => ({ value: null, notRecordedReason: reason });
  return {
    kind: 'MIREMBE_PLATFORM_RECORDS' as const,
    generatedAt: new Date(),
    metrics: [
      { key: 'reportsReceived', label: 'Reports received', value: reports, definition: 'Community reports submitted through Mirembe.' },
      { key: 'supportRequests', label: 'Support requests created', value: requests, definition: 'Verified reports that a CBO turned into a support request.' },
      { key: 'educationSupportCases', label: 'Education support cases', value: educationCases, definition: 'Support requests in the Education category.' },
      { key: 'referralsSent', label: 'Referrals sent', value: referrals, definition: 'Referrals CBOs sent to NGOs and rehabilitation centres.' },
      { key: 'referralsAccepted', label: 'Referrals accepted', value: accepted, definition: 'Referrals an organisation accepted.' },
      { key: 'rehabilitationReferrals', label: 'Referrals to rehabilitation centres', value: rehabReferrals, definition: 'Referrals sent to verified rehabilitation centres.' },
      { key: 'peopleReferredForRehabilitation', label: 'People referred for rehabilitation', value: rehabPeople._sum.peopleAffected ?? 0, definition: 'People affected, as recorded on support requests referred to at least one rehabilitation centre.' },
      { key: 'interventionsCompleted', label: 'Interventions completed', value: completed, definition: 'Interventions an organisation marked completed.' },
      { key: 'peopleOnAcceptedRequests', label: 'People on accepted support requests', value: acceptedPeople._sum.peopleAffected ?? 0, definition: 'People recorded on requests accepted by at least one provider. Acceptance records a provider decision.' },
      { key: 'peopleConnected', label: 'People confirmed supported', value: outcomes.reduce((total, outcome) => total + (outcome.status === 'SUCCESSFULLY_SUPPORTED' ? outcome.peopleSupported : 0), 0), definition: 'People supported in the latest CBO-confirmed successful outcome per support request. Counts are recorded per case.' },
      { key: 'childrenReferred', label: 'Children referred for support', ...notRecorded('Mirembe does not record the ages of the people in a report, so children cannot be counted separately.'), definition: 'Not available.' },
      { key: 'streetConnectedChildrenSupported', label: 'Street-connected children supported', ...notRecorded('Mirembe does not record whether a person is street-connected.'), definition: 'Not available.' },
    ],
  };
}

// ---------------------------------------------------------------- administration

/** Checks that apply however a statistic was created or edited. */
function assertConsistent(s: {
  title: string; unit: string; value: number; breakdownDimension: string | null; breakdownValue: string | null;
  dataYear: number; publicationYear: number; geographicLevel: string; caveats: string | null;
}) {
  const grossEnrolment = /gross enrolment/i.test(s.title);
  if (s.unit === 'PERCENT' && s.value > 100 && !grossEnrolment) throw badRequest('A percentage cannot be more than 100');
  if (grossEnrolment && s.value > 300) throw badRequest('A gross enrolment rate above 300 needs to be checked against the source');
  if (s.unit === 'COUNT' && !Number.isInteger(s.value)) throw badRequest('A count must be a whole number');
  if (!!s.breakdownDimension !== !!s.breakdownValue) throw badRequest('Give both the breakdown (for example “Sex”) and its value (for example “Female”), or neither');
  if (s.publicationYear < s.dataYear) throw badRequest('The publication year cannot be before the year the data was collected');
  if ((s.geographicLevel === 'STUDY_POPULATION' || s.geographicLevel === 'COMMUNITY') && !s.caveats) {
    throw badRequest('Explain in the caveats who this local or study figure describes, so it is not read as a national estimate');
  }
}

async function upsertSource(db: Db, source: CreateStatisticInput['source']) {
  return db.statisticSource.upsert({
    where: { url: source.url },
    create: source,
    update: { organization: source.organization, title: source.title, publicationYear: source.publicationYear },
  });
}

async function assertNoActiveDuplicate(db: Db, s: Parameters<typeof sameMeasure>[0], exceptIds: string[]) {
  const dup = await db.socialStatistic.findFirst({
    where: { ...sameMeasure(s), verificationStatus: { in: ['PENDING_REVIEW', 'VERIFIED'] }, id: { notIn: exceptIds } },
    select: { id: true, title: true, verificationStatus: true },
  });
  if (dup) throw conflict('This figure is already recorded for the same indicator, area, breakdown and period. Edit or archive that one instead.', { duplicateId: dup.id, status: dup.verificationStatus });
}

const slugFor = (s: { indicatorCode: string; dataPeriod: string; geographicArea: string; breakdownValue?: string | null }) =>
  [s.indicatorCode, s.dataPeriod, s.geographicArea, s.breakdownValue ?? '']
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120) + `-${randomBytes(3).toString('hex')}`;

export async function adminListStatistics(q: AdminStatisticListQuery) {
  const now = new Date();
  const staleBefore = now.getFullYear() - OUTDATED_AFTER_YEARS;
  const where: Prisma.SocialStatisticWhereInput = {
    ...(q.status ? { verificationStatus: q.status } : {}),
    ...(q.category ? { category: q.category } : {}),
    ...(q.geographicLevel ? { geographicLevel: q.geographicLevel } : {}),
    ...(q.sourceId ? { sourceId: q.sourceId } : {}),
    ...(q.outdated === true ? { dataYear: { lt: staleBefore } } : q.outdated === false ? { dataYear: { gte: staleBefore } } : {}),
    ...searchFilter(q.search),
  };
  const countWhere = { ...where, verificationStatus: undefined };
  const [rows, total, byStatus] = await Promise.all([
    prisma.socialStatistic.findMany({ where, include: adminInclude, orderBy: [{ [q.sortBy]: q.sortOrder }, { id: 'asc' }], ...pageArgs(q) }),
    prisma.socialStatistic.count({ where }),
    prisma.socialStatistic.groupBy({ by: ['verificationStatus'], where: countWhere, _count: { _all: true } }),
  ]);
  return {
    items: rows.map(adminView),
    meta: { ...pageMeta(q, total), countsByStatus: Object.fromEntries(byStatus.map((s) => [s.verificationStatus, s._count._all])) },
  };
}

export async function adminGetStatistic(id: string) {
  const row = await prisma.socialStatistic.findUnique({ where: { id }, include: adminInclude });
  if (!row) throw notFound('Statistic');
  const history = await prisma.auditLog.findMany({
    where: { entityType: 'SocialStatistic', entityId: id },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: { id: true, action: true, metadata: true, createdAt: true, actor: { select: { id: true, fullName: true } } },
  });
  return { ...adminView(row), history };
}

export async function adminListSources() {
  const rows = await prisma.statisticSource.findMany({
    orderBy: [{ organization: 'asc' }, { publicationYear: 'desc' }],
    include: { statistics: { select: { verificationStatus: true } } },
  });
  return rows.map(({ statistics, ...s }) => ({
    ...sourceView(s),
    statistics: statistics.length,
    verified: statistics.filter((x) => x.verificationStatus === 'VERIFIED').length,
  }));
}

export async function createStatistic(input: CreateStatisticInput, user: AuthUser, ip?: string, candidateId?: string) {
  const { source, supersedesId, classification, ...data } = input;
  assertConsistent({ ...data, caveats: data.caveats });
  return prisma.$transaction(async (tx) => {
    await lockStatisticMeasure(tx, data);
    await assertNoActiveDuplicate(tx, data, supersedesId ? [supersedesId] : []);
    if (supersedesId) {
      const old = await tx.socialStatistic.findUnique({ where: { id: supersedesId }, select: { verificationStatus: true, supersededById: true } });
      if (!old) throw notFound('The statistic being replaced');
      if (old.verificationStatus !== 'VERIFIED') throw invalidState('Only a verified statistic can be replaced by a newer one');
      if (old.supersededById) throw invalidState('A replacement for this statistic is already waiting for review');
    }
    const candidate = candidateId ? await tx.statisticCandidate.findFirst({
      where: { id: candidateId, status: 'PENDING_REVIEW' }, include: { publication: true },
    }) : null;
    if (candidateId && !candidate) throw notFound('Pending candidate');
    if (candidate && (candidate.publication.url !== source.url || (candidate.publication.publicationYear !== null && candidate.publication.publicationYear !== source.publicationYear) ||
      candidate.publication.organization !== source.organization || candidate.publication.title !== source.title || candidate.sourceLocation !== data.sourceLocation)) {
      throw badRequest('Keep the original publication and source location when completing a candidate');
    }
    const src = candidate?.publication ?? await upsertSource(tx, source);
    if (candidate && src.publicationYear === null) await tx.statisticSource.update({ where: { id: src.id }, data: { publicationYear: source.publicationYear } });
    const created = await tx.socialStatistic.create({
      data: { ...data, classification: classification ?? classifyStatistic({ sourceOrganization: src.organization, geographicLevel: data.geographicLevel }),
        value: new Prisma.Decimal(data.value), slug: slugFor(data), sourceId: src.id, createdById: user.id, verificationStatus: 'PENDING_REVIEW',
        ...(candidate && { origin: 'IMPORTED', trustedSourceId: candidate.sourceId, extractionMethod: candidate.extractionMethod,
          sourceRecordRef: candidate.dedupeKey, importJobId: candidate.jobId, rawRecord: { candidateId, rawValue: candidate.rawValue, evidence: candidate.evidence } }) },
    });
    if (candidate) {
      const promoted = await tx.statisticCandidate.updateMany({ where: { id: candidate.id, status: 'PENDING_REVIEW' },
        data: { status: 'PROMOTED', statisticId: created.id, reviewedById: user.id, reviewedAt: new Date() } });
      if (!promoted.count) throw invalidState('The candidate has already been reviewed');
    }
    // The old figure stays public until its replacement is verified; then it is archived.
    if (supersedesId) await tx.socialStatistic.update({ where: { id: supersedesId }, data: { supersededById: created.id } });
    await audit(tx, { actorId: user.id, action: 'statistic.created', entityType: 'SocialStatistic', entityId: created.id, ipAddress: ip, metadata: { indicatorCode: created.indicatorCode, dataPeriod: created.dataPeriod, supersedesId: supersedesId ?? null, sourceUrl: src.url } });
    return adminGetStatisticTx(tx, created.id);
  });
}

async function adminGetStatisticTx(db: Db, id: string) {
  const row = await db.socialStatistic.findUniqueOrThrow({ where: { id }, include: adminInclude });
  return adminView(row);
}

export async function updateStatistic(id: string, input: UpdateStatisticInput, user: AuthUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.socialStatistic.findUnique({ where: { id } });
    if (!current) throw notFound('Statistic');
    if (current.verificationStatus === 'ARCHIVED') throw invalidState('An archived statistic cannot be edited. Add a new one instead.');
    const { source, ...changes } = input;
    const merged = { ...current, ...changes, value: changes.value ?? Number(current.value) };
    assertConsistent(merged);
    await lockStatisticMeasure(tx, merged);
    await assertNoActiveDuplicate(tx, merged, [id]);
    const src = source ? await upsertSource(tx, source) : null;
    // Any edit sends the figure back for review: the public never sees an unchecked change.
    const wasVerified = current.verificationStatus === 'VERIFIED';
    await tx.socialStatistic.update({
      where: { id },
      data: {
        ...changes,
        ...(changes.value !== undefined ? { value: new Prisma.Decimal(changes.value) } : {}),
        ...(src ? { sourceId: src.id } : {}),
        verificationStatus: 'PENDING_REVIEW',
        verificationMethod: null,
      },
    });
    if (current.verificationStatus !== 'PENDING_REVIEW') await tx.statisticVerificationHistory.create({ data: {
      statisticId: id, fromStatus: current.verificationStatus, toStatus: 'PENDING_REVIEW', method: 'MANUAL', actorId: user.id,
    } });
    await audit(tx, {
      actorId: user.id, action: 'statistic.updated', entityType: 'SocialStatistic', entityId: id, ipAddress: ip,
      metadata: { fields: Object.keys(input), previousStatus: current.verificationStatus, ...(changes.value !== undefined ? { previousValue: Number(current.value), value: changes.value } : {}) },
    });
    return { ...(await adminGetStatisticTx(tx, id)), returnedToReview: wasVerified };
  });
}

export async function reviewStatistic(id: string, input: ReviewStatisticInput, user: AuthUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.socialStatistic.findUnique({ where: { id }, include: { source: true, supersedes: { select: { id: true } } } });
    if (!current) throw notFound('Statistic');
    if (current.verificationStatus === 'ARCHIVED') throw invalidState('An archived statistic cannot be reviewed');
    const now = new Date();
    if (input.decision === 'VERIFY') {
      if (current.verificationStatus === 'REJECTED') throw invalidState('Edit a rejected statistic before verifying it; editing sends it back for review');
      if (!current.source.url.startsWith('https://')) throw badRequest('The source link must be an https address before the figure can be verified');
      assertConsistent({ ...current, value: Number(current.value) });
      await lockStatisticMeasure(tx, current);
      await assertNoActiveDuplicate(tx, current, [id, ...current.supersedes.map((s) => s.id)]);
      await tx.socialStatistic.update({
        where: { id },
        data: { verificationStatus: 'VERIFIED', verificationMethod: 'MANUAL', lastVerifiedAt: now, reviewedById: user.id, reviewNote: input.note ?? null },
      });
      // A verified replacement retires the figure it replaces.
      for (const old of current.supersedes) {
        await tx.socialStatistic.update({
          where: { id: old.id },
          data: { verificationStatus: 'ARCHIVED', archivedAt: now, archiveReason: `Replaced by a newer figure (${current.dataPeriod}).` },
        });
        await audit(tx, { actorId: user.id, action: 'statistic.archived', entityType: 'SocialStatistic', entityId: old.id, ipAddress: ip, metadata: { reason: 'superseded', replacementId: id } });
      }
    } else {
      await tx.socialStatistic.update({ where: { id }, data: { verificationStatus: 'REJECTED', reviewedById: user.id, reviewNote: input.note } });
      // A rejected replacement no longer replaces anything.
      if (current.supersedes.length) await tx.socialStatistic.updateMany({ where: { supersededById: id }, data: { supersededById: null } });
    }
    await tx.statisticVerificationHistory.create({ data: { statisticId: id, fromStatus: current.verificationStatus,
      toStatus: input.decision === 'VERIFY' ? 'VERIFIED' : 'REJECTED', method: 'MANUAL', actorId: user.id, note: input.note } });
    await audit(tx, {
      actorId: user.id, action: input.decision === 'VERIFY' ? 'statistic.verified' : 'statistic.rejected', entityType: 'SocialStatistic', entityId: id, ipAddress: ip,
      metadata: { previousStatus: current.verificationStatus, sourceUrl: current.source.url, note: input.note ?? null },
    });
    return adminGetStatisticTx(tx, id);
  });
}

export async function archiveStatistic(id: string, reason: string, user: AuthUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.socialStatistic.findUnique({ where: { id }, select: { verificationStatus: true } });
    if (!current) throw notFound('Statistic');
    if (current.verificationStatus === 'ARCHIVED') throw invalidState('This statistic is already archived');
    await tx.socialStatistic.update({ where: { id }, data: { verificationStatus: 'ARCHIVED', archivedAt: new Date(), archiveReason: reason } });
    await tx.statisticVerificationHistory.create({ data: { statisticId: id, fromStatus: current.verificationStatus,
      toStatus: 'ARCHIVED', method: 'MANUAL', actorId: user.id, note: reason } });
    // If it was the replacement for another figure, that figure stays as it is.
    await tx.socialStatistic.updateMany({ where: { supersededById: id }, data: { supersededById: null } });
    await audit(tx, { actorId: user.id, action: 'statistic.archived', entityType: 'SocialStatistic', entityId: id, ipAddress: ip, metadata: { reason, previousStatus: current.verificationStatus } });
    return adminGetStatisticTx(tx, id);
  });
}
