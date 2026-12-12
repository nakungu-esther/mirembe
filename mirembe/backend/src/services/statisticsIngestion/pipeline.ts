/**
 * One synchronisation of a trusted source: discover publications, detect new/updated/replaced
 * ones, extract, validate, and store statistics or review candidates, logging every step.
 *
 * Rules kept here:
 *  - A figure already recorded (same measure, same value) is never stored twice.
 *  - Only one active figure per measure: a different value from another publication becomes a
 *    candidate for review, never a second live figure.
 *  - A publisher's revision of a verified figure creates a new record that replaces the old one;
 *    it is verified automatically only if it passes every check itself.
 *  - A pending record is updated in place and stays pending; nothing pending is promoted
 *    automatically.
 */
import { Prisma, type StatisticSource, type TrustedStatisticSource } from '@prisma/client';
import { prisma, txOptions } from '../../lib/prisma.js';
import { audit } from '../audit.service.js';
import { lockStatisticMeasure, sameMeasure } from '../statistics.service.js';
import { CONNECTORS, type ConnectorContext, type DiscoveredPublication, type Extraction } from './connectors.js';
import { fingerprint } from './extract.js';
import { createFetcher, createRobotsChecker, SourceFetchError } from './http.js';
import { validateImport, type ImportRecord } from './validate.js';

export interface SyncCounters {
  publicationsFound: number;
  publicationsNew: number;
  publicationsUpdated: number;
  statisticsCreated: number;
  statisticsVerified: number;
  statisticsForReview: number;
  candidatesCreated: number;
  duplicatesSkipped: number;
}
export const emptyCounters = (): SyncCounters => ({
  publicationsFound: 0, publicationsNew: 0, publicationsUpdated: 0, statisticsCreated: 0, statisticsVerified: 0, statisticsForReview: 0, candidatesCreated: 0, duplicatesSkipped: 0,
});

type LogLevel = 'INFO' | 'WARNING' | 'ERROR';
interface LogEntry { level?: LogLevel; action: string; message: string; publicationId?: string; statisticId?: string; candidateId?: string; details?: Record<string, unknown> }

export interface SyncResult { counters: SyncCounters; failedPublications: number; retryableFailure: boolean; notes: string[] }

const AUTO_NOTE = 'Verified automatically: structured data from a trusted source, and every validation check passed.';

export async function runSourceSync(jobId: string, source: TrustedStatisticSource, now = new Date()): Promise<SyncResult> {
  const connector = CONNECTORS[source.connector];
  const parsed = connector.config.safeParse(source.config ?? {});
  if (!parsed.success) {
    throw new SourceFetchError(`The source settings are not valid: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'config'}: ${i.message}`).join('; ')}`, undefined, false);
  }
  const config = parsed.data as Record<string, unknown>;
  const counters = emptyCounters();
  const log = async (e: LogEntry) => {
    await prisma.statisticImportLog.create({
      data: {
        jobId, sourceId: source.id, level: e.level ?? 'INFO', action: e.action, message: e.message.slice(0, 2000),
        publicationId: e.publicationId, statisticId: e.statisticId, candidateId: e.candidateId,
        details: e.details as Prisma.InputJsonValue | undefined,
      },
    });
  };
  const fetcher = createFetcher(source.allowedHosts);
  const ctx: ConnectorContext = {
    source, fetch: fetcher, robotsAllow: createRobotsChecker(fetcher), since: source.lastSuccessAt, now,
    warn: (message, details) => log({ level: 'WARNING', action: 'source.warning', message, details }),
  };

  await log({ action: 'sync.started', message: `Reading ${source.name} (${connector.label})` });
  const discovered = dedupeByExternalId(await connector.discover(ctx, config));
  counters.publicationsFound = discovered.length;
  await log({ action: 'sync.discovered', message: `${discovered.length} relevant publications found` });

  // Publications found earlier but not yet read (per-run limits, earlier failures).
  const backlog = await backlogFor(source, discovered);
  const limit = typeof config.maxDocumentsPerRun === 'number' ? config.maxDocumentsPerRun : Infinity;
  let extracted = 0;
  let failed = 0;
  let retryable = false;
  const notes: string[] = [];

  for (const pub of [...discovered, ...backlog]) {
    let row: StatisticSource | null = null;
    try {
      const up = await upsertPublication(source, pub, now);
      row = up.row;
      if (up.state === 'new') counters.publicationsNew++;
      if (up.state === 'updated' || up.state === 'replaced') counters.publicationsUpdated++;
      if (up.state !== 'unchanged') {
        await log({ action: `publication.${up.state}`, message: `${up.state === 'new' ? 'New' : up.state === 'replaced' ? 'Replaced' : 'Updated'} publication: ${pub.title}`, publicationId: row.id, details: { url: pub.url, version: pub.contentVersion, ...(up.previousUrl ? { previousUrl: up.previousUrl } : {}) } });
      }
      const pending = row.discoveryStatus === 'DISCOVERED' || row.discoveryStatus === 'FAILED';
      if (row.discoveryStatus === 'IGNORED' || (up.state === 'unchanged' && !pending)) continue;
      if (extracted >= limit) continue; // read in a later run
      extracted++;

      const result = await connector.extract(ctx, config, pub);
      await storeExtraction(source, row, result, jobId, counters, log, now);
      for (const n of result.notes) notes.push(`${pub.title}: ${n}`);
      await prisma.sourceSyncJob.update({ where: { id: jobId }, data: { heartbeatAt: new Date(), ...counters } });
    } catch (err) {
      failed++;
      if (err instanceof SourceFetchError ? err.retryable : true) retryable = true;
      const message = err instanceof Error ? err.message : String(err);
      if (row) await prisma.statisticSource.update({ where: { id: row.id }, data: { discoveryStatus: 'FAILED', statusNote: message.slice(0, 500), lastCheckedAt: now } });
      await log({ level: 'ERROR', action: 'publication.failed', message: `Could not read “${pub.title}”: ${message}`, publicationId: row?.id, details: { url: pub.url } });
    }
  }
  return { counters, failedPublications: failed, retryableFailure: retryable, notes };
}

function dedupeByExternalId(pubs: DiscoveredPublication[]) {
  const seen = new Map<string, DiscoveredPublication>();
  for (const p of pubs) if (!seen.has(p.externalId)) seen.set(p.externalId, p);
  return [...seen.values()];
}

/** Rows still to be read whose connector can read them again from the stored address alone. */
async function backlogFor(source: TrustedStatisticSource, discovered: DiscoveredPublication[]): Promise<DiscoveredPublication[]> {
  if (source.connector !== 'WORDPRESS_MEDIA' && source.connector !== 'CKAN_API') return [];
  const ids = new Set(discovered.map((d) => d.externalId));
  const rows = await prisma.statisticSource.findMany({
    where: { trustedSourceId: source.id, discoveryStatus: { in: ['DISCOVERED', 'FAILED'] } },
    orderBy: { discoveredAt: 'asc' },
    take: 50,
  });
  return rows
    .filter((r) => r.externalId && !ids.has(r.externalId) && r.fileType)
    .map((r) => ({
      externalId: r.externalId!, title: r.title, organization: r.organization, url: r.url, fileType: r.fileType!, publishedAt: r.publishedAt,
      publicationYear: r.publicationYear, contentVersion: r.contentVersion ?? 'unknown', relevance: r.relevance,
    }));
}

type UpsertState = 'new' | 'updated' | 'replaced' | 'unchanged';

/** Records the publication, detecting updates (new version) and replacements (new file address). */
export async function upsertPublication(source: TrustedStatisticSource, pub: DiscoveredPublication, now: Date): Promise<{ row: StatisticSource; state: UpsertState; previousUrl?: string }> {
  const fields = {
    title: pub.title.slice(0, 300), organization: pub.organization.slice(0, 200), publicationYear: pub.publicationYear, fileType: pub.fileType,
    contentVersion: pub.contentVersion, publishedAt: pub.publishedAt, relevance: pub.relevance, lastCheckedAt: now,
  };
  return prisma.$transaction(async (tx) => {
    const existing = await tx.statisticSource.findUnique({ where: { trustedSourceId_externalId: { trustedSourceId: source.id, externalId: pub.externalId } } });
    if (existing && existing.url !== pub.url) {
      // The publisher replaced the file: keep the old one (its statistics still point at it) and record the new.
      await tx.statisticSource.update({ where: { id: existing.id }, data: { externalId: `${pub.externalId}#replaced-${now.getTime()}`, discoveryStatus: 'REPLACED', lastCheckedAt: now } });
      const byUrl = await tx.statisticSource.findUnique({ where: { url: pub.url } });
      const row = byUrl
        ? await tx.statisticSource.update({ where: { id: byUrl.id }, data: { ...fields, trustedSourceId: source.id, externalId: pub.externalId, discoveryStatus: 'DISCOVERED' } })
        : await tx.statisticSource.create({ data: { ...fields, url: pub.url, trustedSourceId: source.id, externalId: pub.externalId, discoveredAt: now, discoveryStatus: 'DISCOVERED' } });
      await tx.statisticSource.update({ where: { id: existing.id }, data: { replacedById: row.id } });
      return { row, state: 'replaced' as const, previousUrl: existing.url };
    }
    if (existing) {
      if (existing.contentVersion === pub.contentVersion) {
        const row = await tx.statisticSource.update({ where: { id: existing.id }, data: { lastCheckedAt: now } });
        return { row, state: 'unchanged' as const };
      }
      const row = await tx.statisticSource.update({
        where: { id: existing.id },
        data: { ...fields, discoveryStatus: existing.discoveryStatus === 'IGNORED' ? 'IGNORED' : 'DISCOVERED' },
      });
      return { row, state: 'updated' as const };
    }
    const byUrl = await tx.statisticSource.findUnique({ where: { url: pub.url } });
    if (byUrl && !byUrl.trustedSourceId) {
      // Entered by hand earlier: link it to this source rather than duplicating the publication.
      const row = await tx.statisticSource.update({ where: { id: byUrl.id }, data: { trustedSourceId: source.id, externalId: pub.externalId, fileType: pub.fileType, contentVersion: pub.contentVersion, publishedAt: pub.publishedAt, relevance: pub.relevance, lastCheckedAt: now, discoveredAt: now, discoveryStatus: 'DISCOVERED' } });
      return { row, state: 'new' as const };
    }
    if (byUrl) return { row: byUrl, state: 'unchanged' as const };
    const row = await tx.statisticSource.create({ data: { ...fields, url: pub.url, trustedSourceId: source.id, externalId: pub.externalId, discoveredAt: now, discoveryStatus: 'DISCOVERED' } });
    return { row, state: 'new' as const };
  }, txOptions);
}

async function storeExtraction(
  source: TrustedStatisticSource, publication: StatisticSource, result: Extraction, jobId: string, counters: SyncCounters,
  log: (e: LogEntry) => Promise<void>, now: Date,
) {
  for (const record of result.records) await saveRecord(source, publication, record, jobId, counters, log, now);
  if (result.candidates.length) {
    const created = await prisma.statisticCandidate.createMany({
      skipDuplicates: true,
      data: result.candidates.map((c) => ({
        sourceId: source.id, publicationId: publication.id, jobId, extractionMethod: c.extractionMethod, rawValue: c.rawValue.slice(0, 200),
        value: c.value === null ? null : new Prisma.Decimal(c.value), unit: c.unit, evidence: c.evidence.slice(0, 4000), sourceLocation: c.sourceLocation.slice(0, 300),
        suggestedCategory: c.suggestedCategory, yearsMentioned: c.yearsMentioned, reason: c.reason,
        dedupeKey: fingerprint(publication.id, c.sourceLocation, c.rawValue, c.evidence.slice(0, 200)),
      })),
    });
    counters.candidatesCreated += created.count;
    counters.duplicatesSkipped += result.candidates.length - created.count;
    if (created.count) await log({ action: 'candidates.created', message: `${created.count} figures need review from “${publication.title}”`, publicationId: publication.id });
  }
  const found = result.records.length + result.candidates.length;
  await prisma.statisticSource.update({
    where: { id: publication.id },
    data: {
      discoveryStatus: result.needsReview ? 'NEEDS_REVIEW' : found ? 'EXTRACTED' : 'NO_STATISTICS',
      statusNote: result.needsReview ?? (found ? null : 'No relevant figures were found in this publication.'),
      lastCheckedAt: now,
    },
  });
  if (result.needsReview) await log({ level: 'WARNING', action: 'publication.needs_review', message: result.needsReview, publicationId: publication.id });
}

/** Stores one structured record, applying the duplicate, conflict, revision and verification rules. */
export async function saveRecord(
  source: TrustedStatisticSource, publication: StatisticSource, r: ImportRecord, jobId: string | null, counters: SyncCounters,
  log: (e: LogEntry) => Promise<void>, now = new Date(),
) {
  const slugBase = `imp-${fingerprint(source.id, r.indicatorCode, r.geographicArea.toLowerCase(), r.breakdownDimension, r.breakdownValue, r.dataPeriod.toLowerCase()).slice(0, 24)}`;
  const config = (source.config ?? {}) as { acceptedPublishers?: string[] };
  const measure = { indicatorCode: r.indicatorCode, geographicArea: r.geographicArea, breakdownDimension: r.breakdownDimension, breakdownValue: r.breakdownValue, dataPeriod: r.dataPeriod };
  const outcome = await prisma.$transaction(async (tx) => {
    await lockStatisticMeasure(tx, measure);
    const family = await tx.socialStatistic.findMany({ where: { slug: { startsWith: slugBase } }, orderBy: { createdAt: 'desc' } });
    const latest = family[0];
    const same = (s: { value: Prisma.Decimal; unit: string }) => Number(s.value) === r.value && s.unit === r.unit;
    if (latest && same(latest)) return { kind: 'duplicate' as const, id: latest.id, message: `Already recorded (${latest.verificationStatus.toLowerCase().replace('_', ' ')}): ${r.title}, ${r.dataPeriod}` };

    const otherSource = await tx.socialStatistic.findFirst({
      where: { ...sameMeasure(measure), verificationStatus: { in: ['PENDING_REVIEW', 'VERIFIED'] }, NOT: { slug: { startsWith: slugBase } } },
      select: { id: true, value: true, unit: true, verificationStatus: true },
    });
    const other = otherSource ?? (latest && latest.sourceId !== publication.id && latest.verificationStatus === 'VERIFIED' ? latest : null);
    if (other && same(other)) return { kind: 'duplicate' as const, id: other.id, message: `Already recorded from another publication: ${r.title}, ${r.dataPeriod}` };

    // Not storable as a statistic: conflicting, or missing a unit or year. Kept as a candidate.
    const invalidValue = !Number.isFinite(r.value) || r.value < 0 || (r.unit === 'PERCENT' && r.value > 100) || (r.unit === 'COUNT' && !Number.isInteger(r.value));
    const problem = other
      ? `Conflicts with an existing ${other.verificationStatus.toLowerCase().replace('_', ' ')} figure of ${Number(other.value)} for the same measure.`
      : invalidValue ? 'The value is invalid for the stated unit.' : r.unit === null ? 'The unit could not be identified.' : r.dataYear === null ? `No year could be read from the period “${r.dataPeriod}”.` : null;
    if (problem) {
      const cand = await tx.statisticCandidate.upsert({
        where: { dedupeKey: fingerprint(slugBase, r.value, r.unit, 'record') },
        create: {
          sourceId: source.id, publicationId: publication.id, jobId, extractionMethod: r.extractionMethod, rawValue: String(r.value), value: Number.isFinite(r.value) && Math.abs(r.value) < 1e13 ? new Prisma.Decimal(r.value) : null,
          unit: r.unit, evidence: JSON.stringify(r.raw).slice(0, 4000), sourceLocation: r.sourceLocation.slice(0, 300), suggestedCategory: r.category,
          yearsMentioned: r.dataYear ? [r.dataYear] : [], reason: problem, dedupeKey: fingerprint(slugBase, r.value, r.unit, 'record'),
        },
        update: {},
      });
      return { kind: other ? 'conflict' as const : 'candidate' as const, id: cand.id, message: `${r.title}, ${r.dataPeriod}: ${problem}` };
    }

    const validation = validateImport(r, {
      source: { ...source, acceptedPublishers: config.acceptedPublishers },
      publicationUrl: publication.url,
      conflict: null,
      now,
    });
    const data = {
      title: r.title.slice(0, 200), description: r.description.slice(0, 1000), category: r.category, indicatorCode: r.indicatorCode,
      value: new Prisma.Decimal(r.value), valueQualifier: r.valueQualifier, unit: r.unit!, country: r.country, geographicLevel: r.geographicLevel,
      geographicArea: r.geographicArea.slice(0, 150), populationGroup: r.populationGroup.slice(0, 300), ageRange: r.ageRange?.slice(0, 60) ?? null,
      breakdownDimension: r.breakdownDimension?.slice(0, 60) ?? null, breakdownValue: r.breakdownValue?.slice(0, 80) ?? null,
      dataPeriod: r.dataPeriod.slice(0, 40), dataYear: r.dataYear!, publicationYear: r.publicationYear, sourceId: publication.id,
      sourceLocation: r.sourceLocation.slice(0, 300), methodology: (r.methodology || 'Not stated by the publisher.').slice(0, 2000), caveats: r.caveats?.slice(0, 1000) ?? null,
      origin: 'IMPORTED' as const, trustedSourceId: source.id, extractionMethod: r.extractionMethod, sourceRecordRef: r.sourceRecordRef.slice(0, 300),
      rawRecord: r.raw as Prisma.InputJsonValue, validationChecks: validation.checks as unknown as Prisma.InputJsonValue, importJobId: jobId,
    };

    if (latest && latest.verificationStatus === 'PENDING_REVIEW') {
      // Still awaiting review: refresh it with the publisher's new value; it stays pending.
      await tx.socialStatistic.update({ where: { id: latest.id }, data });
      return { kind: 'review' as const, id: latest.id, message: `Updated pending figure with the publisher’s revised value: ${r.title}, ${r.dataPeriod}`, revised: true };
    }

    const status = validation.autoVerify ? 'VERIFIED' as const : 'PENDING_REVIEW' as const;
    const created = await tx.socialStatistic.create({
      data: {
        ...data, slug: latest ? `${slugBase}-r${family.length}` : slugBase, verificationStatus: status,
        ...(status === 'VERIFIED' ? { lastVerifiedAt: now, verificationMethod: 'AUTOMATIC' as const, reviewNote: AUTO_NOTE } : {}),
      },
    });
    await tx.statisticVerificationHistory.create({
      data: { statisticId: created.id, fromStatus: null, toStatus: status, method: 'AUTOMATIC', checks: validation.checks as unknown as Prisma.InputJsonValue, note: status === 'VERIFIED' ? AUTO_NOTE : failedSummary(validation.checks) },
    });
    if (latest?.verificationStatus === 'VERIFIED') {
      // A revision of a verified figure. The old one stays public until the new one is verified.
      await tx.socialStatistic.update({
        where: { id: latest.id },
        data: status === 'VERIFIED'
          ? { supersededById: created.id, verificationStatus: 'ARCHIVED', archivedAt: now, archiveReason: `Replaced by the publisher’s revised figure (${r.value}).` }
          : { supersededById: created.id },
      });
      if (status === 'VERIFIED') {
        await tx.statisticVerificationHistory.create({ data: { statisticId: latest.id, fromStatus: 'VERIFIED', toStatus: 'ARCHIVED', method: 'AUTOMATIC', note: 'Replaced by the publisher’s revised figure.' } });
      }
    }
    if (status === 'VERIFIED') {
      await audit(tx, { actorId: null, action: 'statistic.auto_verified', entityType: 'SocialStatistic', entityId: created.id, metadata: { sourceId: source.id, jobId, publicationUrl: publication.url } });
    }
    return {
      kind: status === 'VERIFIED' ? 'verified' as const : 'review' as const, id: created.id, revised: !!latest,
      message: `${status === 'VERIFIED' ? 'Verified automatically' : `Waiting for review (${failedSummary(validation.checks)})`}: ${r.title}, ${r.dataPeriod}`,
    };
  }, txOptions);

  switch (outcome.kind) {
    case 'duplicate': counters.duplicatesSkipped++; await log({ action: 'statistic.duplicate', message: outcome.message, statisticId: outcome.id, publicationId: publication.id }); break;
    case 'conflict': counters.candidatesCreated++; await log({ level: 'WARNING', action: 'statistic.conflict', message: outcome.message, candidateId: outcome.id, publicationId: publication.id }); break;
    case 'candidate': counters.candidatesCreated++; await log({ level: 'WARNING', action: 'statistic.incomplete', message: outcome.message, candidateId: outcome.id, publicationId: publication.id }); break;
    case 'verified': counters.statisticsCreated++; counters.statisticsVerified++; await log({ action: outcome.revised ? 'statistic.revised' : 'statistic.auto_verified', message: outcome.message, statisticId: outcome.id, publicationId: publication.id }); break;
    case 'review':
      if (!('revised' in outcome && outcome.revised && outcome.message.startsWith('Updated'))) counters.statisticsCreated++;
      counters.statisticsForReview++;
      await log({ action: 'statistic.queued_for_review', message: outcome.message, statisticId: outcome.id, publicationId: publication.id });
      break;
  }
  return outcome;
}

function failedSummary(checks: { label: string; passed: boolean }[]) {
  const failed = checks.filter((c) => !c.passed).map((c) => c.label);
  return failed.length ? `checks not passed: ${failed.join('; ')}` : 'automatic verification is not enabled for this source';
}
