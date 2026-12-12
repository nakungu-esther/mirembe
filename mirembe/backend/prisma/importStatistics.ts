import { Prisma, type PrismaClient } from '@prisma/client';
import { DATASET_VERIFIED_ON, SOURCES, STATISTICS, type DatasetStatistic } from './data/socialStatistics.js';
import { classifyStatistic } from '../src/services/statistics.service.js';

export interface ImportOptions {
  /** Import every figure as PENDING_REVIEW, so an administrator verifies each one in the app. */
  asPending?: boolean;
}

export interface ImportResult {
  created: number;
  skipped: number;
  byStatus: Record<string, number>;
}

/**
 * Loads the checked dataset in prisma/data/socialStatistics.ts.
 *
 * Idempotent and non-destructive: a statistic whose slug already exists is left exactly as it is,
 * so an administrator's later edits, reviews and archiving are never undone. Nothing is deleted.
 */
export async function importStatistics(prisma: PrismaClient, opts: ImportOptions = {}): Promise<ImportResult> {
  const sourceIds = new Map<string, string>();
  for (const [key, s] of Object.entries(SOURCES)) {
    const row = await prisma.statisticSource.upsert({ where: { url: s.url }, create: s, update: {} });
    sourceIds.set(key, row.id);
  }

  const existing = new Set((await prisma.socialStatistic.findMany({ select: { slug: true } })).map((s) => s.slug));
  const result: ImportResult = { created: 0, skipped: 0, byStatus: {} };
  const verifiedAt = new Date(`${DATASET_VERIFIED_ON}T00:00:00Z`);

  for (const s of STATISTICS) {
    if (existing.has(s.slug)) {
      result.skipped++;
      continue;
    }
    const status = opts.asPending && (s.status ?? 'VERIFIED') === 'VERIFIED' ? 'PENDING_REVIEW' : (s.status ?? 'VERIFIED');
    await prisma.socialStatistic.create({ data: toRow(s, sourceIds.get(s.source)!, status, verifiedAt) });
    result.created++;
    result.byStatus[status] = (result.byStatus[status] ?? 0) + 1;
  }

  if (result.created > 0) {
    await prisma.auditLog.create({
      data: { actorId: null, action: 'statistic.imported', entityType: 'SocialStatistic', metadata: { ...result, verifiedOn: DATASET_VERIFIED_ON } as Prisma.InputJsonValue },
    });
  }
  return result;
}

function toRow(s: DatasetStatistic, sourceId: string, status: NonNullable<DatasetStatistic['status']>, verifiedAt: Date): Prisma.SocialStatisticUncheckedCreateInput {
  const source = SOURCES[s.source];
  const verified = status === 'VERIFIED';
  return {
    slug: s.slug,
    title: s.title,
    description: s.description,
    category: s.category,
    indicatorCode: s.indicatorCode,
    value: new Prisma.Decimal(s.value),
    valueQualifier: s.valueQualifier ?? 'EXACT',
    unit: s.unit,
    country: 'Uganda',
    geographicLevel: s.geographicLevel,
    geographicArea: s.geographicArea,
    populationGroup: s.populationGroup,
    ageRange: s.ageRange ?? null,
    breakdownDimension: s.breakdownDimension ?? null,
    breakdownValue: s.breakdownValue ?? null,
    dataPeriod: s.dataPeriod,
    dataYear: s.dataYear,
    publicationYear: source.publicationYear,
    sourceId,
    sourceLocation: s.sourceLocation,
    methodology: s.methodology,
    caveats: s.caveats ?? null,
    classification: classifyStatistic({ sourceOrganization: source.organization, geographicLevel: s.geographicLevel }),
    isHeadline: s.isHeadline ?? false,
    verificationStatus: status,
    lastVerifiedAt: verified ? verifiedAt : null,
    reviewNote: s.reviewNote ?? (verified ? `Checked against the source document (${s.sourceLocation}) on ${DATASET_VERIFIED_ON} when the dataset was compiled.` : null),
  };
}
