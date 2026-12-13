import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAdmin, createOrg, login, resetDb, validReport } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { importStatistics } from '../prisma/importStatistics.js';
import { STATISTICS } from '../prisma/data/socialStatistics.js';

// National social statistics (admin-managed, verified before they are public) and Mirembe platform
// impact (computed from platform records). The two must never be mixed.

beforeEach(resetDb);

// Verified statistics and platform impact are served to signed-in CBOs only.
let cboToken: string | null = null;
beforeEach(() => { cboToken = null; });
const cboGet = async (path: string, status = 200) => {
  if (!cboToken) cboToken = await login((await createOrg('CBO')).user.email);
  return api().get(path).set(bearer(cboToken)).expect(status);
};

const admin = async () => login((await createAdmin()).email);

let n = 0;
const statistic = (extra: Record<string, unknown> = {}) => ({
  title: 'Children aged 6–12 attending school',
  description: 'Share of children aged 6–12 attending school at the time of the survey.',
  category: 'EDUCATION',
  indicatorCode: `TEST_ATTENDANCE_${++n}`,
  value: 94.6,
  unit: 'PERCENT',
  geographicLevel: 'NATIONAL',
  geographicArea: 'Uganda',
  populationGroup: 'All children aged 6–12',
  dataPeriod: '2024/25',
  dataYear: 2025,
  publicationYear: 2026,
  source: { organization: 'Uganda Bureau of Statistics', title: 'Uganda Harmonised Integrated Survey Report', url: 'https://www.ubos.org/example-report.pdf', publicationYear: 2026 },
  sourceLocation: 'Table 3.1',
  methodology: 'Household panel survey of the same households in three rounds.',
  ...extra,
});

const verify = (token: string, id: string) =>
  api().patch(`/api/admin/statistics/${id}/review`).set(bearer(token)).send({ decision: 'VERIFY', sourceChecked: true });

describe('Statistics permissions', () => {
  it('requires an administrator for every management endpoint', async () => {
    await api().get('/api/admin/statistics').expect(401);
    await api().post('/api/admin/statistics').send(statistic()).expect(401);
    for (const type of ['CBO', 'NGO', 'REHABILITATION_CENTRE'] as const) {
      const { user } = await createOrg(type);
      const token = await login(user.email);
      await api().get('/api/admin/statistics').set(bearer(token)).expect(403);
      await api().post('/api/admin/statistics').set(bearer(token)).send(statistic()).expect(403);
    }
    expect(await prisma.socialStatistic.count()).toBe(0);
  });

  it('does not let an organisation edit, verify or archive an existing statistic', async () => {
    const token = await admin();
    const id = (await api().post('/api/admin/statistics').set(bearer(token)).send(statistic()).expect(201)).body.data.id;
    const { user } = await createOrg('NGO');
    const org = await login(user.email);
    await api().patch(`/api/admin/statistics/${id}`).set(bearer(org)).send({ value: 1 }).expect(403);
    await api().patch(`/api/admin/statistics/${id}/review`).set(bearer(org)).send({ decision: 'VERIFY', sourceChecked: true }).expect(403);
    await api().post(`/api/admin/statistics/${id}/archive`).set(bearer(org)).send({ reason: 'Not wanted' }).expect(403);
    const row = await prisma.socialStatistic.findUniqueOrThrow({ where: { id } });
    expect(row.verificationStatus).toBe('PENDING_REVIEW');
    expect(Number(row.value)).toBe(94.6);
  });
});

describe('Statistics validation and source integrity', () => {
  it.each([
    ['a non-https source', { source: { organization: 'UBOS', title: 'Some report', url: 'http://www.ubos.org/x.pdf', publicationYear: 2026 } }],
    ['a source that is not a link', { source: { organization: 'UBOS', title: 'Some report', url: 'ubos report', publicationYear: 2026 } }],
    ['no source', { source: undefined }],
    ['a percentage over 100', { value: 120 }],
    ['a negative value', { value: -3 }],
    ['a fractional count', { unit: 'COUNT', value: 12.5 }],
    ['a future data year', { dataYear: new Date().getFullYear() + 1, publicationYear: new Date().getFullYear() + 1 }],
    ['publication before the data', { dataYear: 2025, publicationYear: 2020 }],
    ['a breakdown without its value', { breakdownDimension: 'Sex' }],
    ['a study figure without caveats', { geographicLevel: 'STUDY_POPULATION', geographicArea: 'Six Kampala slums' }],
    ['no methodology', { methodology: '' }],
    ['an unknown field', { verificationStatus: 'VERIFIED' }],
  ])('rejects %s', async (_label, extra) => {
    const token = await admin();
    const res = await api().post('/api/admin/statistics').set(bearer(token)).send(statistic(extra));
    expect(res.status).toBe(400);
    expect(await prisma.socialStatistic.count()).toBe(0);
  });

  it('creates a statistic as pending review, with its source stored alongside', async () => {
    const token = await admin();
    const res = await api().post('/api/admin/statistics').set(bearer(token)).send(statistic()).expect(201);
    expect(res.body.data.verificationStatus).toBe('PENDING_REVIEW');
    expect(res.body.data.lastVerifiedAt).toBeNull();
    expect(res.body.data.source).toMatchObject({ organization: 'Uganda Bureau of Statistics', url: 'https://www.ubos.org/example-report.pdf' });
    expect(await prisma.statisticSource.count()).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'statistic.created' } })).toBe(1);
  });

  it('refuses the same figure twice, even from another publication', async () => {
    const token = await admin();
    const body = statistic();
    await api().post('/api/admin/statistics').set(bearer(token)).send(body).expect(201);
    const again = { ...body, source: { ...body.source, url: 'https://www.ubos.org/another-copy.pdf' } };
    const res = await api().post('/api/admin/statistics').set(bearer(token)).send(again).expect(409);
    expect(res.body.error.details.duplicateId).toBeTruthy();
  });

  it('requires the reviewer to confirm the source was checked before verifying', async () => {
    const token = await admin();
    const id = (await api().post('/api/admin/statistics').set(bearer(token)).send(statistic()).expect(201)).body.data.id;
    await api().patch(`/api/admin/statistics/${id}/review`).set(bearer(token)).send({ decision: 'VERIFY' }).expect(400);
    await api().patch(`/api/admin/statistics/${id}/review`).set(bearer(token)).send({ decision: 'REJECT' }).expect(400);
    expect((await prisma.socialStatistic.findUniqueOrThrow({ where: { id } })).verificationStatus).toBe('PENDING_REVIEW');
  });
});

describe('Public first-page highlights', () => {
  it('shows only verified official national figures, with their source, to anyone', async () => {
    const token = await admin();
    const create = async (extra: Record<string, unknown>) =>
      (await api().post('/api/admin/statistics').set(bearer(token)).send(statistic(extra)).expect(201)).body.data.id as string;
    const shown = await create({ title: 'Verified national figure' });
    await create({ title: 'Pending national figure' });
    const research = await create({ title: 'Verified study figure', geographicLevel: 'STUDY_POPULATION', geographicArea: 'Kampala study sample' });
    const district = await create({ title: 'Verified district figure', geographicLevel: 'DISTRICT', geographicArea: 'Gulu' });
    for (const id of [shown, research, district]) await verify(token, id).expect(200);

    const res = await api().get('/api/public/statistics/highlights').expect(200);
    expect(res.body.data.map((s: { title: string }) => s.title)).toEqual(['Verified national figure']);
    expect(res.body.data[0]).toMatchObject({ value: 94.6, unit: 'PERCENT', dataYear: 2025, source: { organization: 'Uganda Bureau of Statistics', url: 'https://www.ubos.org/example-report.pdf' } });
    // Nothing internal: no review notes, reviewer, methodology text or verification workflow fields.
    for (const key of ['reviewNote', 'reviewedBy', 'verificationStatus', 'createdBy', 'rawRecord', 'validationChecks', 'sourceRecordRef']) {
      expect(res.body.data[0]).not.toHaveProperty(key);
    }
  });
});

describe('Statistics are for CBOs only', () => {
  it('has no public statistics endpoints and refuses other roles', async () => {
    await api().get('/api/public/statistics').expect(404);
    await api().get('/api/public/statistics/overview').expect(404);
    await api().get('/api/public/impact').expect(404);
    await api().get('/api/cbo/statistics/overview').expect(401);
    for (const type of ['NGO', 'REHABILITATION_CENTRE'] as const) {
      const token = await login((await createOrg(type)).user.email);
      await api().get('/api/cbo/statistics/overview').set(bearer(token)).expect(403);
    }
    await api().get('/api/cbo/statistics/overview').set(bearer(await admin())).expect(403);
    await cboGet('/api/cbo/statistics/overview', 200);
  });
});

describe('Statistics review workflow and CBO visibility', () => {
  it('shows only verified statistics publicly', async () => {
    const token = await admin();
    const pending = (await api().post('/api/admin/statistics').set(bearer(token)).send(statistic()).expect(201)).body.data.id;
    const rejected = (await api().post('/api/admin/statistics').set(bearer(token)).send(statistic()).expect(201)).body.data.id;
    const verified = (await api().post('/api/admin/statistics').set(bearer(token)).send(statistic()).expect(201)).body.data.id;
    await api().patch(`/api/admin/statistics/${rejected}/review`).set(bearer(token)).send({ decision: 'REJECT', note: 'Figure not in the cited table' }).expect(200);
    const v = await verify(token, verified).expect(200);
    expect(v.body.data.verificationStatus).toBe('VERIFIED');
    expect(v.body.data.lastVerifiedAt).toBeTruthy();

    const list = await cboGet('/api/cbo/statistics', 200);
    expect(list.body.data.map((s: { id: string }) => s.id)).toEqual([verified]);
    expect(list.body.data[0]).not.toHaveProperty('reviewNote');
    expect(list.body.data[0]).not.toHaveProperty('verificationStatus');
    expect(list.body.data[0].source.url).toBe('https://www.ubos.org/example-report.pdf');
    await cboGet(`/api/cbo/statistics/${pending}`, 404);
    await cboGet(`/api/cbo/statistics/${rejected}`, 404);
    await cboGet(`/api/cbo/statistics/${verified}`, 200);
    const overview = await cboGet('/api/cbo/statistics/overview', 200);
    expect(overview.body.data.totalStatistics).toBe(1);
  });

  it('sends an edited verified statistic back for review, hiding it until re-verified', async () => {
    const token = await admin();
    const id = (await api().post('/api/admin/statistics').set(bearer(token)).send(statistic()).expect(201)).body.data.id;
    await verify(token, id).expect(200);
    const edit = await api().patch(`/api/admin/statistics/${id}`).set(bearer(token)).send({ value: 95.1 }).expect(200);
    expect(edit.body.data.verificationStatus).toBe('PENDING_REVIEW');
    expect(edit.body.data.returnedToReview).toBe(true);
    expect((await cboGet('/api/cbo/statistics', 200)).body.data).toHaveLength(0);
    await verify(token, id).expect(200);
    expect((await cboGet(`/api/cbo/statistics/${id}`, 200)).body.data.value).toBe(95.1);
    const history = (await api().get(`/api/admin/statistics/${id}`).set(bearer(token)).expect(200)).body.data.history;
    expect(history.map((h: { action: string }) => h.action)).toEqual(['statistic.verified', 'statistic.updated', 'statistic.verified', 'statistic.created']);
  });

  it('archives a statistic and removes it from the public section', async () => {
    const token = await admin();
    const id = (await api().post('/api/admin/statistics').set(bearer(token)).send(statistic()).expect(201)).body.data.id;
    await verify(token, id).expect(200);
    await api().post(`/api/admin/statistics/${id}/archive`).set(bearer(token)).send({ reason: 'Outdated survey round' }).expect(200);
    await cboGet(`/api/cbo/statistics/${id}`, 404);
    await api().patch(`/api/admin/statistics/${id}`).set(bearer(token)).send({ value: 1 }).expect(409);
    await verify(token, id).expect(409);
  });

  it('replaces an outdated statistic: the old one stays public until the new one is verified', async () => {
    const token = await admin();
    const old = (await api().post('/api/admin/statistics').set(bearer(token)).send(statistic({ indicatorCode: 'TEST_SERIES', dataPeriod: '2021/22', dataYear: 2022 })).expect(201)).body.data.id;
    await verify(token, old).expect(200);
    const fresh = (await api().post('/api/admin/statistics').set(bearer(token))
      .send(statistic({ indicatorCode: 'TEST_SERIES', dataPeriod: '2024/25', dataYear: 2025, supersedesId: old })).expect(201)).body.data.id;
    expect((await cboGet(`/api/cbo/statistics/${old}`, 200)).body.data.id).toBe(old);
    await verify(token, fresh).expect(200);
    await cboGet(`/api/cbo/statistics/${old}`, 404);
    const archived = await prisma.socialStatistic.findUniqueOrThrow({ where: { id: old } });
    expect(archived.verificationStatus).toBe('ARCHIVED');
    expect(archived.supersededById).toBe(fresh);
  });

  it('flags data older than five years as outdated', async () => {
    const token = await admin();
    const id = (await api().post('/api/admin/statistics').set(bearer(token)).send(statistic({ dataPeriod: '2015', dataYear: 2015, publicationYear: 2018 })).expect(201)).body.data.id;
    await verify(token, id).expect(200);
    expect((await cboGet(`/api/cbo/statistics/${id}`, 200)).body.data.outdated).toBe(true);
    const flagged = await api().get('/api/admin/statistics?outdated=true').set(bearer(token)).expect(200);
    expect(flagged.body.data.map((s: { id: string }) => s.id)).toEqual([id]);
  });

  it('charts a trend only from two or more comparable observations', async () => {
    const token = await admin();
    const one = (await api().post('/api/admin/statistics').set(bearer(token)).send(statistic({ indicatorCode: 'TEST_SINGLE' })).expect(201)).body.data.id;
    await verify(token, one).expect(200);
    let overview = (await cboGet('/api/cbo/statistics/overview', 200)).body.data;
    expect(overview.categories.find((c: { category: string }) => c.category === 'EDUCATION').trends).toHaveLength(0);

    const two = (await api().post('/api/admin/statistics').set(bearer(token)).send(statistic({ indicatorCode: 'TEST_SINGLE', dataPeriod: '2023/24', dataYear: 2024 })).expect(201)).body.data.id;
    await verify(token, two).expect(200);
    overview = (await cboGet('/api/cbo/statistics/overview', 200)).body.data;
    const [trend] = overview.categories.find((c: { category: string }) => c.category === 'EDUCATION').trends;
    expect(trend.points.map((p: { label: string }) => p.label)).toEqual(['2023/24', '2024/25']);
    expect(trend.sources[0].url).toBe('https://www.ubos.org/example-report.pdf');
  });

  it('validates public query parameters', async () => {
    await cboGet('/api/cbo/statistics?category=NOPE', 400);
    await cboGet('/api/cbo/statistics?pageSize=1000', 400);
    await cboGet('/api/cbo/statistics/not-an-id', 400);
  });
});

describe('Dataset import', () => {
  it('stores the checked dataset in PostgreSQL and publishes only verified figures', async () => {
    const r = await importStatistics(prisma);
    expect(r.created).toBe(STATISTICS.length);
    const expectVerified = STATISTICS.filter((s) => (s.status ?? 'VERIFIED') === 'VERIFIED').length;
    expect(await prisma.socialStatistic.count({ where: { verificationStatus: 'VERIFIED' } })).toBe(expectVerified);

    const overview = (await cboGet('/api/cbo/statistics/overview', 200)).body.data;
    expect(overview.totalStatistics).toBe(expectVerified);
    const all = overview.categories.flatMap((c: { statistics: { title: string; value: number }[] }) => c.statistics);
    expect(all.some((s: { value: number }) => s.value === 15000)).toBe(false); // rejected claim
    expect(all.some((s: { title: string }) => /stunted/i.test(s.title))).toBe(false); // pending review
    const drugs = all.find((s: { value: number; geographicLevel: string }) => s.value === 34.9);
    expect(drugs.geographicLevel).toBe('STUDY_POPULATION');
    expect(drugs.caveats).toMatch(/not a national/i);
  });

  it('can import everything as pending, for review in the app', async () => {
    await importStatistics(prisma, { asPending: true });
    expect(await prisma.socialStatistic.count({ where: { verificationStatus: 'VERIFIED' } })).toBe(0);
    expect((await cboGet('/api/cbo/statistics/overview', 200)).body.data.totalStatistics).toBe(0);
  });

  it('is idempotent and never undoes an administrator’s changes', async () => {
    await importStatistics(prisma);
    const s = await prisma.socialStatistic.findFirstOrThrow({ where: { verificationStatus: 'VERIFIED' } });
    await prisma.socialStatistic.update({ where: { id: s.id }, data: { verificationStatus: 'ARCHIVED' } });
    const again = await importStatistics(prisma);
    expect(again.created).toBe(0);
    expect(again.skipped).toBe(STATISTICS.length);
    expect((await prisma.socialStatistic.findUniqueOrThrow({ where: { id: s.id } })).verificationStatus).toBe('ARCHIVED');
    expect(await prisma.socialStatistic.count()).toBe(STATISTICS.length);
  });
});

describe('Mirembe platform impact', () => {
  it('is counted from platform records only, separately from national statistics', async () => {
    await importStatistics(prisma);
    const empty = (await cboGet('/api/cbo/statistics/impact', 200)).body.data;
    expect(empty.kind).toBe('MIREMBE_PLATFORM_RECORDS');
    const value = (d: { metrics: { key: string; value: number | null }[] }, key: string) => d.metrics.find((m) => m.key === key)!.value;
    // National figures (millions of children) never leak into platform impact.
    for (const m of empty.metrics) expect(m.value === null || m.value === 0).toBe(true);

    await api().post('/api/reports').send(validReport).expect(201);
    await api().post('/api/reports').send({ ...validReport, category: 'EDUCATION' }).expect(201);
    const after = (await cboGet('/api/cbo/statistics/impact', 200)).body.data;
    expect(value(after, 'reportsReceived')).toBe(2);
    expect(value(after, 'referralsAccepted')).toBe(0);
  });

  it('reports figures the platform does not record as unavailable, never estimated', async () => {
    const d = (await cboGet('/api/cbo/statistics/impact', 200)).body.data;
    for (const key of ['childrenReferred', 'streetConnectedChildrenSupported']) {
      const m = d.metrics.find((x: { key: string }) => x.key === key);
      expect(m.value).toBeNull();
      expect(m.notRecordedReason).toBeTruthy();
    }
  });

  it('counts accepted referrals, rehabilitation referrals and completed interventions from records', async () => {
    const cbo = await createOrg('CBO');
    const rehab = await createOrg('REHABILITATION_CENTRE');
    const report = await prisma.publicReport.create({ data: { referenceNumber: 'MRB-T-1', category: 'REHABILITATION', district: 'Kampala', community: 'Kawempe', description: 'Young person needs rehabilitation support.', peopleAffected: 3, status: 'CONVERTED_TO_SUPPORT_REQUEST' } });
    const request = await prisma.supportRequest.create({
      data: { referenceNumber: 'SR-T-1', reportId: report.id, cboId: cbo.org.id, createdById: cbo.user.id, title: 'Rehabilitation', category: 'REHABILITATION', description: 'Needs a place at a centre.', district: 'Kampala', community: 'Kawempe', peopleAffected: 3, urgency: 'HIGH', status: 'ACCEPTED' },
    });
    const referral = await prisma.referral.create({ data: { supportRequestId: request.id, ngoId: rehab.org.id, status: 'ACCEPTED', dispatchedById: cbo.user.id } });
    await prisma.intervention.create({ data: { referralId: referral.id, ngoId: rehab.org.id, assistanceProvided: 'Residential programme', status: 'COMPLETED', progress: 100 } });

    const d = (await cboGet('/api/cbo/statistics/impact', 200)).body.data;
    const value = (key: string) => d.metrics.find((m: { key: string }) => m.key === key).value;
    expect(value('referralsSent')).toBe(1);
    expect(value('referralsAccepted')).toBe(1);
    expect(value('rehabilitationReferrals')).toBe(1);
    expect(value('peopleReferredForRehabilitation')).toBe(3);
    expect(value('interventionsCompleted')).toBe(1);
    expect(value('peopleConnected')).toBe(0);
    expect(value('peopleOnAcceptedRequests')).toBe(3);
    expect(value('educationSupportCases')).toBe(0);
  });
});
