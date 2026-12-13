/**
 * Registers the trusted statistics sources whose access methods were checked by hand:
 *
 *   npm run db:seed:sources
 *
 * Only configuration is written: no statistic is created here. Figures arrive when a source
 * synchronises (scheduled, or "Sync now" in Admin > Social statistics > Statistics ingestion).
 * Safe to run repeatedly: a source that already exists (by name) is never changed.
 *
 * Checked endpoints (2026-12-13):
 * - UNICEF SDMX REST data API: CSV data returned for Uganda for every indicator listed below.
 * - UBOS Open Data for Africa catalogue: /api/1.0/meta/dataset lists UBOS datasets; robots.txt only disallows /api/1.0/sdmx.
 * - WordPress REST media listings (published PDFs) for UBOS, Ministry of Education and Sports and MGLSD; robots.txt allows them.
 */
import 'dotenv/config';
import { Prisma, PrismaClient, type StatisticConnector, type StatisticSourceKind, type SyncFrequency } from '@prisma/client';
import { parseSourceConfig } from '../src/services/statisticsIngestion/connectors.js';
import { assertAllowedUrl } from '../src/services/statisticsIngestion/http.js';

interface SourceSeed {
  name: string; organization: string; kind: StatisticSourceKind; connector: StatisticConnector;
  baseUrl: string; allowedHosts: string[]; autoVerify: boolean; frequency: SyncFrequency; config: Record<string, unknown>;
}

const relevantKeywords = ['household', 'survey', 'poverty', 'education', 'child', 'children', 'labour', 'disability', 'gender', 'violence', 'health', 'food', 'housing'];

export const TRUSTED_SOURCES: SourceSeed[] = [
  {
    name: 'UNICEF Data Warehouse (SDMX)',
    organization: 'UNICEF',
    kind: 'UN_AGENCY',
    connector: 'SDMX_API',
    baseUrl: 'https://sdmx.data.unicef.org/ws/public/sdmxapi/rest',
    allowedHosts: ['sdmx.data.unicef.org'],
    // Structured, documented API with publisher metadata on every observation: eligible for automatic verification
    // when every validation check passes. Anything uncertain still goes to administrator review.
    autoVerify: true,
    frequency: 'WEEKLY',
    config: {
      indicators: [
        { code: 'PT_CHLD_5-17_LBR_ECON', category: 'CHILD_PROTECTION', populationGroup: 'Children aged 5-17 years' },
        { code: 'ED_ROFST_L1', category: 'EDUCATION', populationGroup: 'Children of primary school age' },
        { code: 'PT_F_20-24_MRD_U18', category: 'CHILD_PROTECTION', populationGroup: 'Women aged 20-24 years' },
      ],
    },
  },
  {
    name: 'UBOS Open Data Portal catalogue',
    organization: 'Uganda Bureau of Statistics',
    kind: 'NATIONAL_STATISTICS_OFFICE',
    connector: 'KNOEMA_CATALOGUE',
    baseUrl: 'https://nso-uganda.opendataforafrica.org',
    allowedHosts: ['nso-uganda.opendataforafrica.org'],
    autoVerify: false,
    frequency: 'WEEKLY',
    config: { publisherId: 'UBOS', keywords: relevantKeywords },
  },
  {
    name: 'UBOS publications (PDF)',
    organization: 'Uganda Bureau of Statistics',
    kind: 'NATIONAL_STATISTICS_OFFICE',
    connector: 'WORDPRESS_MEDIA',
    baseUrl: 'https://www.ubos.org',
    allowedHosts: ['www.ubos.org', 'ubos.org'],
    autoVerify: false,
    frequency: 'WEEKLY',
    config: { keywords: relevantKeywords },
  },
  {
    name: 'Ministry of Education and Sports publications (PDF)',
    organization: 'Ministry of Education and Sports',
    kind: 'GOVERNMENT_MINISTRY',
    connector: 'WORDPRESS_MEDIA',
    baseUrl: 'https://www.education.go.ug',
    allowedHosts: ['www.education.go.ug', 'education.go.ug'],
    autoVerify: false,
    frequency: 'WEEKLY',
    config: { keywords: relevantKeywords },
  },
  {
    name: 'Ministry of Gender, Labour and Social Development publications (PDF)',
    organization: 'Ministry of Gender, Labour and Social Development',
    kind: 'GOVERNMENT_MINISTRY',
    connector: 'WORDPRESS_MEDIA',
    baseUrl: 'https://mglsd.go.ug',
    allowedHosts: ['mglsd.go.ug', 'www.mglsd.go.ug'],
    autoVerify: false,
    frequency: 'WEEKLY',
    config: { keywords: relevantKeywords },
  },
];

export async function seedTrustedSources(prisma: PrismaClient) {
  let created = 0, skipped = 0;
  for (const source of TRUSTED_SOURCES) {
    assertAllowedUrl(source.baseUrl, source.allowedHosts);
    const parsed = parseSourceConfig(source.connector, source.config);
    if (!parsed.success) throw new Error(`${source.name}: ${parsed.error.issues.map((i) => i.path.join('.') + ' ' + i.message).join('; ')}`);
    const existing = await prisma.trustedStatisticSource.findUnique({ where: { name: source.name }, select: { id: true } });
    if (existing) { skipped++; continue; }
    await prisma.trustedStatisticSource.create({ data: { ...source, config: parsed.data as Prisma.InputJsonObject } });
    created++;
  }
  return { created, skipped };
}

const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('prisma/seedTrustedSources.ts');
if (isMain) {
  const prisma = new PrismaClient();
  seedTrustedSources(prisma)
    .then((r) => console.log(`Trusted statistics sources: ${r.created} created, ${r.skipped} already present.`))
    .catch((err: Error) => { console.error(`Seeding sources failed: ${err.message}`); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
