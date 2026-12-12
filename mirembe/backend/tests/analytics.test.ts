import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAdmin, createOrg, login, resetDb, supportRequestFor, verifiedCase } from './helpers.js';

let adminToken: string;
let cbo: Awaited<ReturnType<typeof createOrg>> & { token: string };
let otherCbo: Awaited<ReturnType<typeof createOrg>> & { token: string };
let ngoA: Awaited<ReturnType<typeof createOrg>> & { token: string };
let ngoB: Awaited<ReturnType<typeof createOrg>> & { token: string };

beforeEach(async () => {
  await resetDb();
  const admin = await createAdmin();
  adminToken = await login(admin.email);
  const [c, oc, a, b] = await Promise.all([createOrg('CBO'), createOrg('CBO'), createOrg('NGO', { name: 'NGO Alpha' }), createOrg('NGO', { name: 'NGO Beta' })]);
  cbo = { ...c, token: await login(c.user.email) };
  otherCbo = { ...oc, token: await login(oc.user.email) };
  ngoA = { ...a, token: await login(a.user.email) };
  ngoB = { ...b, token: await login(b.user.email) };
});

/** One request sent to two NGOs: Alpha accepts and starts work, Beta declines. */
async function scenario() {
  const report = await verifiedCase(adminToken, cbo);
  const req = await supportRequestFor(report.id, cbo.token);
  const res = await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(cbo.token)).send({ ngoIds: [ngoA.org.id, ngoB.org.id] }).expect(201);
  const refOf = (id: string) => res.body.data.referrals.find((r: { ngo: { id: string } }) => r.ngo.id === id).id as string;
  await api().patch(`/api/ngo/referrals/${refOf(ngoA.org.id)}/accept`).set(bearer(ngoA.token)).send({}).expect(200);
  await api().patch(`/api/ngo/referrals/${refOf(ngoB.org.id)}/decline`).set(bearer(ngoB.token)).send({ reason: 'No capacity' }).expect(200);
  await api().post(`/api/ngo/referrals/${refOf(ngoA.org.id)}/interventions`).set(bearer(ngoA.token)).send({ assistanceProvided: 'Food parcel', status: 'IN_PROGRESS', progress: 30 }).expect(201);
  return req;
}

describe('Analytics and public statistics', () => {
  it('returns zeros, not invented numbers, for an empty platform', async () => {
    const stats = await api().get('/api/stats').expect(200);
    expect(stats.body.data).toEqual({ reportsReceived: 0, verifiedCbos: 2, verifiedNgos: 2, verifiedRehabilitationCentres: 0, referralsSent: 0, requestsResolved: 0, peopleSupported: 0 });
    const res = await api().get('/api/admin/analytics').set(bearer(adminToken)).expect(200);
    expect(res.body.data.summary).toEqual({ averageResponseHours: null, acceptanceRate: null, resolutionRate: null, resolvedRequests: 0, totalRequests: 0 });
    expect(res.body.data.reportsOverTime).toHaveLength(6);
    expect(res.body.data.reportsOverTime.every((m: { count: number }) => m.count === 0)).toBe(true);
  });

  it('aggregates real records for the platform', async () => {
    await scenario();
    const { body } = await api().get('/api/admin/analytics').set(bearer(adminToken)).expect(200);
    const a = body.data;
    expect(a.reportsByCategory).toEqual([{ key: 'FOOD', count: 1 }]);
    expect(a.reportsByDistrict).toEqual([{ key: 'Kampala', count: 1 }]);
    expect(a.reportsOverTime.at(-1).count).toBe(1);
    expect(a.referralsByStatus).toEqual(expect.arrayContaining([{ key: 'ACCEPTED', count: 1 }, { key: 'DECLINED', count: 1 }]));
    expect(a.interventionsByStatus).toEqual([{ key: 'IN_PROGRESS', count: 1 }]);
    expect(a.summary.acceptanceRate).toBe(50);
    expect(a.summary.averageResponseHours).toBeGreaterThanOrEqual(0);
    const alpha = a.ngoResponsePatterns.find((p: { name: string }) => p.name === 'NGO Alpha');
    expect(alpha).toMatchObject({ total: 1, accepted: 1, declined: 0 });
    const stats = await api().get('/api/stats').expect(200);
    expect(stats.body.data.referralsSent).toBe(2);
  });

  it('scopes CBO and NGO analytics to their own records', async () => {
    await scenario();
    const own = await api().get('/api/cbo/analytics').set(bearer(cbo.token)).expect(200);
    expect(own.body.data.summary.totalRequests).toBe(1);
    const other = await api().get('/api/cbo/analytics').set(bearer(otherCbo.token)).expect(200);
    expect(other.body.data.summary.totalRequests).toBe(0);
    expect(other.body.data.ngoResponsePatterns).toEqual([]);

    const beta = await api().get('/api/ngo/analytics').set(bearer(ngoB.token)).expect(200);
    expect(beta.body.data.referralsByStatus).toEqual([{ key: 'DECLINED', count: 1 }]);
    expect(beta.body.data.interventionsByStatus).toEqual([]);
    expect(beta.body.data.ngoResponsePatterns).toEqual([]);

    await api().get('/api/admin/analytics').set(bearer(cbo.token)).expect(403);
    await api().get('/api/cbo/analytics').set(bearer(ngoA.token)).expect(403);
  });

  it('lists a CBO\'s interventions across its requests, and no one else\'s', async () => {
    await scenario();
    const res = await api().get('/api/cbo/interventions').set(bearer(cbo.token)).expect(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({ assistanceProvided: 'Food parcel', progress: 30, ngo: { name: 'NGO Alpha' } });
    const other = await api().get('/api/cbo/interventions').set(bearer(otherCbo.token)).expect(200);
    expect(other.body.data).toHaveLength(0);
  });

  it('filters support requests that were ever escalated', async () => {
    const report = await verifiedCase(adminToken, cbo);
    const req = await supportRequestFor(report.id, cbo.token);
    const res = await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(cbo.token)).send({ ngoIds: [ngoA.org.id] });
    await api().patch(`/api/ngo/referrals/${res.body.data.referrals[0].id}/decline`).set(bearer(ngoA.token)).send({ reason: 'No capacity' }).expect(200);
    await api().patch(`/api/admin/support-requests/${req.id}/escalate`).set(bearer(adminToken)).send({ notes: 'Escalating to find help', ngoIds: [ngoB.org.id] }).expect(200);
    const ref = await api().get('/api/ngo/referrals').set(bearer(ngoB.token));
    await api().patch(`/api/ngo/referrals/${ref.body.data[0].id}/accept`).set(bearer(ngoB.token)).send({}).expect(200);

    const escalated = await api().get('/api/admin/support-requests?escalated=true').set(bearer(adminToken)).expect(200);
    expect(escalated.body.data.map((r: { id: string; status: string }) => [r.id, r.status])).toEqual([[req.id, 'ACCEPTED']]);
    const notEscalated = await api().get('/api/admin/support-requests?escalated=false').set(bearer(adminToken)).expect(200);
    expect(notEscalated.body.meta.total).toBe(0);
  });
});
