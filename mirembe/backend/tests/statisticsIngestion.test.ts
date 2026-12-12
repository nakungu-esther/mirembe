import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { api, bearer, createAdmin, createOrg, login } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { CONNECTORS, type ConnectorContext } from '../src/services/statisticsIngestion/connectors.js';
import { csvObjects, readExcel } from '../src/services/statisticsIngestion/extract.js';
import { assertAllowedUrl, ingestionDeps } from '../src/services/statisticsIngestion/http.js';
import { enqueue, processStatisticsQueue } from '../src/services/statisticsIngestion/jobs.js';

const originalFetch = ingestionDeps.fetch;
afterEach(() => { ingestionDeps.fetch = originalFetch; });
const endpoint = '/api/admin/statistics/ingestion';
const runId = randomUUID().replaceAll('-', '').slice(0, 10);
const mapping = {
  columns: { value: 'Value', period: 'Year' },
  fixed: { title: 'School attendance fixture ' + runId, description: 'A test-only attendance series for Uganda.',
    indicatorCode: 'TEST_ATTENDANCE_' + runId.toUpperCase(), unit: 'PERCENT', category: 'EDUCATION', geographicArea: 'Uganda',
    populationGroup: 'Children aged 6 to 12', methodology: 'Fixture methodology using the official attendance definition.', tableReference: 'Table 1' },
};
const fixture = {
  name: 'Statistics integration fixture ' + runId, organization: 'Uganda Bureau of Statistics', kind: 'NATIONAL_STATISTICS_OFFICE',
  connector: 'CSV_FILE', baseUrl: 'https://www.ubos.org', allowedHosts: ['www.ubos.org'],
  config: { url: 'https://www.ubos.org/attendance-fixture-' + runId + '.csv', title: 'Attendance fixture', publicationYear: 2024, mapping },
  autoVerify: true, frequency: 'DAILY',
};

describe('Statistics ingestion', () => {
  it('authorises only administrators, queues one job, extracts and deduplicates valid rows, and hides uncertain evidence', async () => {
    await prisma.trustedStatisticSource.updateMany({ data: { isActive: false } });
    await prisma.sourceSyncJob.updateMany({ where: { status: 'QUEUED', source: { isActive: false } },
      data: { status: 'FAILED', finishedAt: new Date(), errorMessage: 'Fixture source disabled before this test run' } });
    const admin = await login((await createAdmin()).email);
    const cbo = await login((await createOrg('CBO')).user.email);
    await api().get(endpoint + '/sources').expect(401);
    await api().post(endpoint + '/sources').set(bearer(cbo)).send(fixture).expect(403);
    await api().get(endpoint + '/candidates').set(bearer(cbo)).expect(403);
    await api().post(endpoint + '/sources').set(bearer(admin)).send({ ...fixture, allowedHosts: ['localhost'] }).expect(400);
    const source = (await api().post(endpoint + '/sources').set(bearer(admin)).send(fixture).expect(201)).body.data;
    ingestionDeps.fetch = async (url) => String(url).endsWith('/robots.txt')
      ? new Response('User-agent: *\nAllow: /')
      : new Response('Year,Value\n2022,72.0\n2023,120\n2024,unknown\n', { headers: { 'Content-Type': 'text/csv' } });
    const queued = await Promise.all([
      api().post(endpoint + '/sources/' + source.id + '/sync').set(bearer(admin)).expect(202),
      api().post(endpoint + '/sources/' + source.id + '/sync').set(bearer(admin)).expect(202),
    ]);
    expect(queued[0]!.body.data.id).toBe(queued[1]!.body.data.id);
    expect(await processStatisticsQueue()).toBe(true);

    const records = await prisma.socialStatistic.findMany({ where: { trustedSourceId: source.id } });
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ verificationStatus: 'VERIFIED', sourceLocation: 'Table 1, row 2' });
    const candidates = await prisma.statisticCandidate.findMany({ where: { sourceId: source.id } });
    expect(candidates).toHaveLength(2);
    const cboResult = await api().get('/api/cbo/statistics?search=' + runId).set(bearer(cbo)).expect(200);
    expect(cboResult.body.data.map((item: { value: number }) => item.value)).toEqual([72]);
    await api().get('/api/public/statistics').expect(404);
    const detail = await api().get(endpoint + '/jobs/' + queued[0]!.body.data.id).set(bearer(admin)).expect(200);
    expect(detail.body.data).toMatchObject({ status: 'SUCCEEDED', statisticsVerified: 1, candidatesCreated: 2 });
    expect(detail.body.data.logs.length).toBeGreaterThan(1);
    expect((await prisma.trustedStatisticSource.findUniqueOrThrow({ where: { id: source.id } })).lastSuccessAt).toBeInstanceOf(Date);

    await enqueue(source.id);
    await processStatisticsQueue();
    expect(await prisma.socialStatistic.count({ where: { trustedSourceId: source.id } })).toBe(1);
    expect(await prisma.statisticCandidate.count({ where: { sourceId: source.id } })).toBe(2);
    await api().post(endpoint + '/candidates/' + candidates[0]!.id + '/reject').set(bearer(admin))
      .send({ note: 'The figure cannot be verified.' }).expect(200);
    expect((await prisma.statisticCandidate.findUniqueOrThrow({ where: { id: candidates[0]!.id } })).status).toBe('REJECTED');
  });

  it('logs temporary fetch failures and schedules a bounded retry', async () => {
    const source = await prisma.trustedStatisticSource.create({ data: {
      name: 'Unavailable source fixture ' + runId, organization: fixture.organization, kind: 'NATIONAL_STATISTICS_OFFICE',
      connector: 'CSV_FILE', baseUrl: fixture.baseUrl, allowedHosts: fixture.allowedHosts, config: fixture.config,
    } });
    ingestionDeps.fetch = async () => { throw new Error('Publisher temporarily unavailable'); };
    const first = await enqueue(source.id);
    expect(await processStatisticsQueue()).toBe(true);
    const finished = await prisma.sourceSyncJob.findUniqueOrThrow({ where: { id: first.id } });
    expect(finished).toMatchObject({ status: 'FAILED', errorMessage: expect.stringContaining('temporarily unavailable') });
    const retry = await prisma.sourceSyncJob.findFirstOrThrow({ where: { retryOfId: first.id } });
    expect(retry).toMatchObject({ status: 'QUEUED', attempt: 2, trigger: 'RETRY' });
    expect(retry.runAfter.getTime()).toBeGreaterThan(finished.finishedAt!.getTime());
    expect((await prisma.trustedStatisticSource.findUniqueOrThrow({ where: { id: source.id } })).lastSuccessAt).toBeNull();
  });

  it('parses structured CSV and Excel and rejects off-source or credentialed URLs', async () => {
    expect(csvObjects('Value,Label\n70,"Urban, girls"\n')).toEqual([{ Value: '70', Label: 'Urban, girls' }]);
    const book = new ExcelJS.Workbook();
    book.addWorksheet('Survey').addRows([['Year', 'Value'], [2024, 70]]);
    expect(await readExcel(Buffer.from(await book.xlsx.writeBuffer()), 'Survey')).toEqual([['Year', 'Value'], ['2024', '70']]);
    expect(() => assertAllowedUrl('https://ubos.org.example.com/data', ['ubos.org'])).toThrow();
    expect(() => assertAllowedUrl('https://user:secret@ubos.org/data', ['ubos.org'])).toThrow();
  });

  it('keeps an SDMX observation in review when its publisher does not state a release year', async () => {
    const connector = CONNECTORS.SDMX_API;
    const config = connector.config.parse({ indicators: [{ code: 'PT_CHLD_Y0T4_REG', category: 'CHILD_PROTECTION' }] });
    const source = { baseUrl: 'https://sdmx.data.unicef.org/ws/public/sdmxapi/rest', organization: 'UNICEF' } as ConnectorContext['source'];
    const ctx: ConnectorContext = {
      source, since: null, now: new Date(), robotsAllow: async () => true, warn: async () => {},
      fetch: async (url) => ({ url, status: 200, contentType: 'text/csv', etag: null, lastModified: null,
        headers: new Headers(), body: Buffer.from('REF_AREA,INDICATOR,TIME_PERIOD,OBS_VALUE,UNIT_MEASURE\nUGA,PT_CHLD_Y0T4_REG,2022,60,PCNT\n') }),
    };
    const [publication] = await connector.discover(ctx, config);
    expect(publication?.publicationYear).toBeNull();
    expect(await connector.extract(ctx, config, publication!)).toMatchObject({
      records: [], candidates: [{ value: 60, unit: 'PERCENT', yearsMentioned: [2022] }],
    });
  });

  it('uses the documented Uganda catalogue and skips unverified publishers and restricted records', async () => {
    const connector = CONNECTORS.UGANDA_OPEN_DATA;
    const source = { baseUrl: 'https://uod-server.aistudio.ug', allowedHosts: ['uod-server.aistudio.ug'] } as ConnectorContext['source'];
    const dataset = {
      id: 'data-1', title: 'Uganda school attendance statistics', status: 'ACCEPTED', visibility: 'PUBLIC',
      accessPolicy: 'REQUEST', reviewDate: '2025-03-01', lastUpdatedAt: '2025-03-02',
      institutionId: 'verified-publisher', files: [],
    };
    const ctx: ConnectorContext = {
      source, since: null, now: new Date(), warn: async () => {}, robotsAllow: async () => true,
      fetch: async (url) => {
        const path = new URL(url).pathname;
        expect(['/institutions', '/datasets']).toContain(path);
        return { url, status: 200, contentType: 'application/json', etag: null, lastModified: null, headers: new Headers(),
          body: Buffer.from(JSON.stringify(path === '/institutions'
            ? [{ id: 'verified-publisher', name: 'Uganda Bureau of Statistics', isVerified: true }]
            : { datasets: [dataset, { ...dataset, id: 'private', visibility: 'PRIVATE' },
              { ...dataset, id: 'unknown', institutionId: 'unknown-publisher' }], total: 3 })) };
      },
    };
    const config = connector.config.parse({});
    const found = await connector.discover(ctx, config);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ externalId: 'data-1', publicationYear: 2025, organization: 'Uganda Bureau of Statistics' });
    expect(await connector.extract(ctx, config, found[0]!)).toMatchObject({ records: [], candidates: [], needsReview: expect.any(String) });
  });
});
