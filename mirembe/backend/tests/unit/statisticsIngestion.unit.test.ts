// Database-free checks of the ingestion rules: run with `npm run test:unit`.
import { describe, expect, it } from 'vitest';
import { TRUSTED_SOURCES } from '../../prisma/seedTrustedSources.js';
import { parseSourceConfig } from '../../src/services/statisticsIngestion/connectors.js';
import { endYear, fingerprint, parseCsv, strictNumber } from '../../src/services/statisticsIngestion/extract.js';
import { assertAllowedUrl, hostAllowed, parseRobots, robotsAllow } from '../../src/services/statisticsIngestion/http.js';
import { relevance } from '../../src/services/statisticsIngestion/classify.js';
import { validateImport, type ImportRecord, type ValidationContext } from '../../src/services/statisticsIngestion/validate.js';

const record = (over: Partial<ImportRecord> = {}): ImportRecord => ({
  title: 'Children in child labour', description: 'Percentage of children aged 5-17 engaged in child labour',
  category: 'CHILD_PROTECTION', indicatorCode: 'PT_CHLD_5-17_LBR_ECON', value: 39.6, valueQualifier: 'EXACT', unit: 'PERCENT',
  country: 'Uganda', geographicLevel: 'NATIONAL', geographicArea: 'Uganda', areaMatchesSource: true,
  populationGroup: 'Children aged 5-17 years', populationGroupConfirmed: true, ageRange: '5-17',
  breakdownDimension: null, breakdownValue: null, dataPeriod: '2021', dataYear: 2021, publicationYear: 2025,
  sourceLocation: 'UNICEF Data Warehouse, GLOBAL_DATAFLOW', methodology: 'Household survey estimate reported by the custodian agency.',
  methodologyFromPublisher: true, caveats: null, sourceRecordRef: 'UGA.PT_CHLD_5-17_LBR_ECON._T.2021', raw: { OBS_VALUE: '39.6' },
  extractionMethod: 'API', publisher: 'UNICEF', ...over,
});
const context = (over: Partial<ValidationContext> = {}): ValidationContext => ({
  source: { organization: 'UNICEF', allowedHosts: ['sdmx.data.unicef.org'], autoVerify: true, isActive: true },
  publicationUrl: 'https://sdmx.data.unicef.org/ws/public/sdmxapi/rest/data/x', conflict: null, now: new Date('2026-12-13'), ...over,
});
const failed = (r: ReturnType<typeof validateImport>) => r.checks.filter((c) => !c.passed).map((c) => c.key);

describe('verification rules', () => {
  it('auto-verifies a fully matched structured record from a trusted auto-verify source', () => {
    const result = validateImport(record(), context());
    expect(failed(result)).toEqual([]);
    expect(result.autoVerify).toBe(true);
  });
  it('never auto-verifies when the source is not marked for automatic verification', () => {
    const result = validateImport(record(), context({ source: { ...context().source, autoVerify: false } }));
    expect(result.passed).toBe(true);
    expect(result.autoVerify).toBe(false);
  });
  it('sends PDF-extracted values to review', () => {
    const result = validateImport(record({ extractionMethod: 'PDF' }), context());
    expect(failed(result)).toContain('STRUCTURED');
    expect(result.autoVerify).toBe(false);
  });
  it('sends conflicting values to review', () => {
    expect(failed(validateImport(record(), context({ conflict: { id: 'x', value: 41, status: 'VERIFIED' } })))).toContain('NO_CONFLICT');
  });
  it('rejects values fetched from a host that is not the publisher', () => {
    expect(failed(validateImport(record(), context({ publicationUrl: 'https://mirror.example.com/data.csv' })))).toContain('AUTHENTIC_LOCATION');
    expect(failed(validateImport(record(), context({ publicationUrl: 'http://sdmx.data.unicef.org/data' })))).toContain('AUTHENTIC_LOCATION');
  });
  it('flags incomplete metadata instead of guessing it', () => {
    const r = validateImport(record({ populationGroupConfirmed: false, methodologyFromPublisher: false, dataYear: null, unit: null }), context());
    expect(failed(r)).toEqual(expect.arrayContaining(['DENOMINATOR', 'METHODOLOGY', 'YEARS', 'UNIT']));
    expect(r.autoVerify).toBe(false);
  });
  it('flags impossible values and inconsistent years', () => {
    expect(failed(validateImport(record({ value: 140 }), context()))).toContain('UNIT');
    expect(failed(validateImport(record({ unit: 'COUNT', value: 10.5 }), context()))).toContain('UNIT');
    expect(failed(validateImport(record({ dataYear: 2026, publicationYear: 2024 }), context()))).toContain('YEARS');
    expect(failed(validateImport(record({ publisher: 'Someone else' }), context()))).toContain('PUBLISHER');
    expect(failed(validateImport(record({ breakdownDimension: 'Sex', breakdownValue: null }), context()))).toContain('CONSISTENCY');
  });
  it('blocks a deactivated source', () => {
    expect(failed(validateImport(record(), context({ source: { ...context().source, isActive: false } })))).toContain('SOURCE_TRUSTED');
  });
});

describe('safe fetching', () => {
  it('accepts only https addresses on the allowed hosts', () => {
    expect(assertAllowedUrl('https://www.ubos.org/wp-json/wp/v2/media', ['www.ubos.org']).hostname).toBe('www.ubos.org');
    expect(() => assertAllowedUrl('http://www.ubos.org/', ['www.ubos.org'])).toThrow();
    expect(() => assertAllowedUrl('https://evil.example.com/', ['www.ubos.org'])).toThrow();
    expect(() => assertAllowedUrl('https://www.ubos.org.evil.com/', ['www.ubos.org'])).toThrow();
    expect(() => assertAllowedUrl('https://user:pw@www.ubos.org/', ['www.ubos.org'])).toThrow();
    expect(hostAllowed('files.ubos.org', ['ubos.org'])).toBe(true);
  });
  it('honours robots.txt: longest rule wins, allow wins ties, own agent group first', () => {
    const rules = parseRobots('User-agent: *\nDisallow: /api/1.0/sdmx\nDisallow: /private/\nAllow: /private/public\n');
    expect(robotsAllow(rules, '/api/1.0/meta/dataset')).toBe(true);
    expect(robotsAllow(rules, '/api/1.0/sdmx/data')).toBe(false);
    expect(robotsAllow(rules, '/private/x')).toBe(false);
    expect(robotsAllow(rules, '/private/public/x')).toBe(true);
    expect(robotsAllow(parseRobots('User-agent: *\nDisallow: /*/api/'), '/en/api/data')).toBe(false);
    const own = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: MirembeStatisticsBot\nAllow: /\n');
    expect(robotsAllow(own, '/anything')).toBe(true);
  });
});

describe('extraction', () => {
  it('parses quoted CSV fields', () => {
    expect(parseCsv('a,b\n"1,5","say ""hi"""\n')).toEqual([['a', 'b'], ['1,5', 'say "hi"']]);
  });
  it('reads only unambiguous numbers', () => {
    expect(strictNumber('39.6')).toEqual({ value: 39.6, percentSign: false });
    expect(strictNumber('12 %')).toEqual({ value: 12, percentSign: true });
    expect(strictNumber('1,234,567')).toEqual({ value: 1234567, percentSign: false });
    for (const bad of ['', 'n/a', '..', '12-15', 'about 40', '1.2.3']) expect(strictNumber(bad)).toBeNull();
  });
  it('reads the data year from a period without guessing', () => {
    expect(endYear('2019/20')).toBe(2020);
    expect(endYear('2016–2017')).toBe(2017);
    expect(endYear('2021')).toBe(2021);
    expect(endYear('latest')).toBeNull();
  });
  it('gives the same fingerprint to the same record (duplicate detection)', () => {
    expect(fingerprint('UGA', 'PT', 2021, null)).toBe(fingerprint('UGA', 'PT', 2021, null));
    expect(fingerprint('UGA', 'PT', 2021, null)).not.toBe(fingerprint('UGA', 'PT', 2022, null));
  });
  it('treats non-statistical publications as irrelevant', () => {
    expect(relevance('Uganda National Household Survey 2023/24: child poverty and school attendance').relevant).toBe(true);
    expect(relevance('Invitation to bid for supply of office stationery').relevant).toBe(false);
  });
});

describe('trusted source seed', () => {
  it('has a valid configuration and allowed base address for every source', () => {
    for (const source of TRUSTED_SOURCES) {
      expect(() => assertAllowedUrl(source.baseUrl, source.allowedHosts)).not.toThrow();
      expect(parseSourceConfig(source.connector, source.config).success, source.name).toBe(true);
    }
  });
  it('only enables automatic verification for the structured API source', () => {
    expect(TRUSTED_SOURCES.filter((s) => s.autoVerify).map((s) => s.connector)).toEqual(['SDMX_API']);
  });
});
