/**
 * Validation of an extracted statistic before it is stored. Every check is recorded with the
 * statistic. A record is verified automatically only when its source allows it, it came from a
 * structured channel (API or mapped table), and every check passes. Anything else waits for an
 * administrator; nothing uncertain is ever promoted to VERIFIED automatically.
 */
import type { GeographicLevel, StatisticCategory, StatisticUnit, StatisticValueQualifier, TrustedStatisticSource } from '@prisma/client';
import { hostAllowed } from './http.js';

export type ExtractionMethod = 'API' | 'CSV' | 'EXCEL' | 'PDF';
const STRUCTURED: ExtractionMethod[] = ['API', 'CSV', 'EXCEL'];

/** A statistic as extracted, with flags saying where each piece of context came from. */
export interface ImportRecord {
  title: string;
  description: string;
  category: StatisticCategory;
  indicatorCode: string;
  value: number;
  valueQualifier: StatisticValueQualifier;
  unit: StatisticUnit | null;
  country: string;
  geographicLevel: GeographicLevel;
  geographicArea: string;
  // True when the record's area matches the area the source is configured for.
  areaMatchesSource: boolean;
  populationGroup: string;
  // True when the denominator was stated by the publisher or the source configuration.
  populationGroupConfirmed: boolean;
  ageRange: string | null;
  breakdownDimension: string | null;
  breakdownValue: string | null;
  dataPeriod: string;
  dataYear: number | null;
  publicationYear: number;
  sourceLocation: string;
  methodology: string;
  // True when the methodology text came from the publisher's metadata or the configuration.
  methodologyFromPublisher: boolean;
  caveats: string | null;
  sourceRecordRef: string;
  raw: Record<string, unknown>;
  extractionMethod: ExtractionMethod;
  publisher: string;
}

export interface Check { key: string; label: string; passed: boolean; detail: string }

export interface ValidationContext {
  source: Pick<TrustedStatisticSource, 'organization' | 'allowedHosts' | 'autoVerify' | 'isActive'> & { acceptedPublishers?: string[] };
  publicationUrl: string;
  conflict: { id: string; value: number; status: string } | null;
  now?: Date;
}

export interface ValidationResult { checks: Check[]; passed: boolean; autoVerify: boolean }

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function validateImport(r: ImportRecord, ctx: ValidationContext): ValidationResult {
  const now = ctx.now ?? new Date();
  const year = now.getFullYear();
  const checks: Check[] = [];
  const add = (key: string, label: string, passed: boolean, detail: string) => checks.push({ key, label, passed, detail });

  add('SOURCE_TRUSTED', 'Source is a trusted, active source', ctx.source.isActive, ctx.source.isActive ? `Configured trusted source: ${ctx.source.organization}` : 'The source has been deactivated');

  let urlOk = false;
  try {
    const u = new URL(ctx.publicationUrl);
    urlOk = u.protocol === 'https:' && hostAllowed(u.hostname, ctx.source.allowedHosts);
  } catch { /* invalid */ }
  add('AUTHENTIC_LOCATION', 'Retrieved from the publisher’s own https address', urlOk,
    urlOk ? `Fetched from ${new URL(ctx.publicationUrl).hostname}` : `The address ${ctx.publicationUrl} is not one of the source’s official hosts`);

  const publishers = [ctx.source.organization, ...(ctx.source.acceptedPublishers ?? [])].map(norm);
  const publisher = norm(r.publisher);
  const publisherOk = publisher.length >= 3 && publishers.some((p) => p === publisher);
  add('PUBLISHER', 'Publisher matches the source', publisherOk, publisherOk ? `Published by ${r.publisher}` : `Published by “${r.publisher}”, not ${ctx.source.organization}`);

  const traceable = !!r.sourceRecordRef && !!r.sourceLocation && Object.keys(r.raw).length > 0;
  add('TRACEABLE', 'Value traced to a table, record or passage', traceable, traceable ? `${r.sourceLocation} (${r.sourceRecordRef})` : 'No record reference or location in the source');

  add('STRUCTURED', 'Read from structured data', STRUCTURED.includes(r.extractionMethod),
    STRUCTURED.includes(r.extractionMethod) ? `Extracted from ${r.extractionMethod}` : 'Extracted from document text, which needs a person to check');

  const yearsOk = r.dataYear !== null && r.dataYear >= 1950 && r.dataYear <= r.publicationYear && r.publicationYear <= year;
  add('YEARS', 'Data year and publication year are consistent', yearsOk,
    r.dataYear === null ? `No year could be read from the period “${r.dataPeriod}”` : `Data ${r.dataPeriod} (${r.dataYear}), published ${r.publicationYear}`);

  const geoOk = !!r.geographicArea && r.areaMatchesSource;
  add('GEOGRAPHY', 'Geographic coverage is stated and matches the source', geoOk, geoOk ? `${r.geographicLevel.toLowerCase()}: ${r.geographicArea}` : `Coverage “${r.geographicArea || 'not stated'}” is not what this source is configured for`);

  add('DENOMINATOR', 'Population group (denominator) is stated', r.populationGroupConfirmed && r.populationGroup.length >= 2,
    r.populationGroupConfirmed ? r.populationGroup : 'The population the figure describes is not stated by the publisher or the source configuration');

  let unitDetail = '';
  let unitOk = r.unit !== null && Number.isFinite(r.value) && r.value >= 0;
  if (r.unit === null) unitDetail = 'The unit could not be identified';
  else if (r.unit === 'PERCENT' && r.value > 100) { unitOk = false; unitDetail = `${r.value} is not a valid percentage`; }
  else if (r.unit === 'COUNT' && !Number.isInteger(r.value)) { unitOk = false; unitDetail = `${r.value} is not a whole count`; }
  else unitDetail = `${r.value} (${r.unit})`;
  add('UNIT', 'Unit and value are interpretable', unitOk, unitDetail);

  const breakdownOk = !!r.breakdownDimension === !!r.breakdownValue;
  add('CONSISTENCY', 'Breakdown is complete', breakdownOk, breakdownOk ? (r.breakdownDimension ? `${r.breakdownDimension}: ${r.breakdownValue}` : 'Overall figure') : 'A breakdown dimension without a value (or the reverse)');

  const methodOk = r.methodologyFromPublisher && r.methodology.trim().length >= 10;
  add('METHODOLOGY', 'Methodology is documented', methodOk, methodOk ? r.methodology.slice(0, 200) : 'No methodology from the publisher');

  add('NO_CONFLICT', 'No conflicting figure already recorded', !ctx.conflict,
    ctx.conflict ? `An existing ${ctx.conflict.status.toLowerCase().replace('_', ' ')} figure for the same measure is ${ctx.conflict.value}` : 'No other figure for this indicator, area, breakdown and period');

  const passed = checks.every((c) => c.passed);
  return { checks, passed, autoVerify: passed && ctx.source.autoVerify };
}
