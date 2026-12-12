import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAdmin, createOrg, login, resetDb, supportRequestFor, verifiedCase } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';

// Dashboard figures, administrator referral monitoring and the rehabilitation session schedule.

beforeEach(resetDb);

async function scenario() {
  const admin = await createAdmin();
  const adminToken = await login(admin.email);
  const cbo = await createOrg('CBO');
  const cboToken = await login(cbo.user.email);
  const ngoA = await createOrg('NGO');
  const ngoB = await createOrg('NGO');
  const rehab = await createOrg('REHABILITATION_CENTRE', { categories: ['REHABILITATION'] });
  const tokens = { ngoA: await login(ngoA.user.email), ngoB: await login(ngoB.user.email), rehab: await login(rehab.user.email) };
  const report = await verifiedCase(adminToken, { org: cbo.org, token: cboToken });
  const request = await supportRequestFor(report.id, cboToken);
  await api().post(`/api/cbo/support-requests/${request.id}/referrals`).set(bearer(cboToken)).send({ ngoIds: [ngoA.org.id, ngoB.org.id, rehab.org.id] }).expect(201);
  const refs = await prisma.referral.findMany();
  const ref = (orgId: string) => refs.find((r) => r.ngoId === orgId)!;
  return { adminToken, cbo, cboToken, ngoA, ngoB, rehab, tokens, request, ref };
}

describe('Dashboards', () => {
  it('admin dashboard reports verified cases, pending referrals and successful interventions from the database', async () => {
    const s = await scenario();
    await api().patch(`/api/ngo/referrals/${s.ref(s.ngoA.org.id).id}/accept`).set(bearer(s.tokens.ngoA)).send({}).expect(200);
    await api().post(`/api/ngo/referrals/${s.ref(s.ngoA.org.id).id}/interventions`).set(bearer(s.tokens.ngoA))
      .send({ assistanceProvided: 'Food parcel', status: 'COMPLETED', progress: 100 }).expect(201);

    const stats = (await api().get('/api/admin/dashboard').set(bearer(s.adminToken)).expect(200)).body.data.stats;
    expect(stats).toMatchObject({ totalReports: 1, verifiedCases: 1, pendingReferrals: 2, successfulInterventions: 1 });
  });

  it('CBO dashboard counts declined referrals, interventions in progress and completed cases', async () => {
    const s = await scenario();
    await api().patch(`/api/ngo/referrals/${s.ref(s.ngoB.org.id).id}/decline`).set(bearer(s.tokens.ngoB)).send({ reason: 'No capacity this month' }).expect(200);
    await api().patch(`/api/ngo/referrals/${s.ref(s.ngoA.org.id).id}/accept`).set(bearer(s.tokens.ngoA)).send({}).expect(200);
    await api().post(`/api/ngo/referrals/${s.ref(s.ngoA.org.id).id}/interventions`).set(bearer(s.tokens.ngoA))
      .send({ assistanceProvided: 'Food parcel', status: 'IN_PROGRESS', progress: 30 }).expect(201);

    const stats = (await api().get('/api/cbo/dashboard').set(bearer(s.cboToken)).expect(200)).body.data.stats;
    expect(stats).toMatchObject({ declinedReferrals: 1, interventionsInProgress: 1, completedCases: 0, acceptedReferrals: 1 });
  });

  it('rehabilitation dashboard adds counselling figures; NGO dashboard does not', async () => {
    const s = await scenario();
    const r = s.ref(s.rehab.org.id);
    await api().patch(`/api/rehabilitation/referrals/${r.id}/accept`).set(bearer(s.tokens.rehab)).send({}).expect(200);
    const caseId = (await api().post(`/api/rehabilitation/referrals/${r.id}/interventions`).set(bearer(s.tokens.rehab))
      .send({ assistanceProvided: 'Outpatient counselling', status: 'IN_PROGRESS' }).expect(201)).body.data.id;
    const counsellor = (await api().post('/api/rehabilitation/counsellors').set(bearer(s.tokens.rehab)).send({
      fullName: 'Grace Achieng', qualifications: 'BA Counselling', specialisations: ['ADDICTION'], deliveryModes: ['IN_PERSON'],
      registrationBody: 'Uganda Counselling Association', registrationNumber: 'UCA-1',
    }).expect(201)).body.data;
    await api().patch(`/api/rehabilitation/counselling/cases/${caseId}/counsellor`).set(bearer(s.tokens.rehab)).send({ counsellorId: counsellor.id }).expect(200);
    const inTwoDays = new Date(Date.now() + 2 * 86_400_000).toISOString();
    await api().post(`/api/rehabilitation/counselling/cases/${caseId}/sessions`).set(bearer(s.tokens.rehab)).send({ type: 'ADDICTION', deliveryMode: 'IN_PERSON', scheduledAt: inTwoDays, isFollowUp: true }).expect(201);

    const body = (await api().get('/api/rehabilitation/dashboard').set(bearer(s.tokens.rehab)).expect(200)).body.data;
    expect(body.rehabilitation.stats).toEqual({
      pendingAssessments: 0, registeredCounsellors: 1, credentialsAwaitingReview: 1, upcomingSessions: 1, overdueSessions: 0,
      activeCounsellingCases: 1, casesWithoutCounsellor: 0, followUpsScheduled: 1,
    });
    expect(body.rehabilitation.nextSessions[0]).toMatchObject({ isFollowUp: true, counsellor: { fullName: 'Grace Achieng' } });
    expect(JSON.stringify(body)).not.toMatch(/encryptedBody|"body"/);
    expect((await api().get('/api/ngo/dashboard').set(bearer(s.tokens.ngoA)).expect(200)).body.data.rehabilitation).toBeUndefined();
  });
});

describe('GET /api/admin/referrals', () => {
  it('lists every referral with routing, timing and counts, and filters by status, organisation and overdue', async () => {
    const s = await scenario();
    await api().patch(`/api/ngo/referrals/${s.ref(s.ngoB.org.id).id}/decline`).set(bearer(s.tokens.ngoB)).send({ reason: 'No capacity this month' }).expect(200);

    const all = await api().get('/api/admin/referrals').set(bearer(s.adminToken)).expect(200);
    expect(all.body.meta).toMatchObject({ total: 3, countsByStatus: { PENDING: 2, DECLINED: 1 } });
    expect(all.body.data[0]).toMatchObject({ supportRequest: { referenceNumber: s.request.referenceNumber, cbo: { id: s.cbo.org.id } }, overdue: false });
    expect(JSON.stringify(all.body)).not.toMatch(/reporterName|reporterContact|passwordHash/);

    const declined = await api().get('/api/admin/referrals').query({ status: 'DECLINED' }).set(bearer(s.adminToken)).expect(200);
    expect(declined.body.data.map((r: { ngo: { id: string } }) => r.ngo.id)).toEqual([s.ngoB.org.id]);
    expect((await api().get('/api/admin/referrals').query({ ngoId: s.ngoA.org.id }).set(bearer(s.adminToken))).body.meta.total).toBe(1);

    await prisma.supportRequest.update({ where: { id: s.request.id }, data: { responseDeadline: new Date(Date.now() - 1000) } });
    const overdue = await api().get('/api/admin/referrals').query({ overdue: 'true' }).set(bearer(s.adminToken)).expect(200);
    expect(overdue.body.meta.total).toBe(2);
    expect(overdue.body.data.every((r: { overdue: boolean }) => r.overdue)).toBe(true);
  });

  it('is for administrators only', async () => {
    const s = await scenario();
    await api().get('/api/admin/referrals').expect(401);
    await api().get('/api/admin/referrals').set(bearer(s.cboToken)).expect(403);
    await api().get('/api/admin/referrals').set(bearer(s.tokens.ngoA)).expect(403);
  });
});

describe('GET /api/rehabilitation/counselling/sessions', () => {
  it('lists the centre’s own sessions (upcoming by default, overdue on request) without note content', async () => {
    const s = await scenario();
    const r = s.ref(s.rehab.org.id);
    await api().patch(`/api/rehabilitation/referrals/${r.id}/accept`).set(bearer(s.tokens.rehab)).send({}).expect(200);
    const caseId = (await api().post(`/api/rehabilitation/referrals/${r.id}/interventions`).set(bearer(s.tokens.rehab))
      .send({ assistanceProvided: 'Outpatient counselling', status: 'IN_PROGRESS' }).expect(201)).body.data.id;
    const counsellor = (await api().post('/api/rehabilitation/counsellors').set(bearer(s.tokens.rehab)).send({
      fullName: 'Peter Okot', qualifications: 'Diploma in Counselling', specialisations: ['ADDICTION'], deliveryModes: ['REMOTE'],
    }).expect(201)).body.data;
    const session = (when: number) => api().post(`/api/rehabilitation/counselling/cases/${caseId}/sessions`).set(bearer(s.tokens.rehab))
      .send({ counsellorId: counsellor.id, type: 'ADDICTION', deliveryMode: 'REMOTE', scheduledAt: new Date(Date.now() + when).toISOString() }).expect(201);
    const later = (await session(3 * 86_400_000)).body.data;
    const sooner = (await session(86_400_000)).body.data;
    const past = (await session(-86_400_000)).body.data;
    await api().post(`/api/rehabilitation/counselling/sessions/${sooner.id}/notes`).set(bearer(s.tokens.rehab)).send({ body: 'Confidential content' }).expect(201);

    const upcoming = await api().get('/api/rehabilitation/counselling/sessions').set(bearer(s.tokens.rehab)).expect(200);
    expect(upcoming.body.data.map((x: { id: string }) => x.id)).toEqual([sooner.id, later.id]);
    expect(upcoming.body.data[0].noteCount).toBe(1);
    expect(JSON.stringify(upcoming.body)).not.toContain('Confidential content');

    const overdue = await api().get('/api/rehabilitation/counselling/sessions').query({ overdue: 'true' }).set(bearer(s.tokens.rehab)).expect(200);
    expect(overdue.body.data.map((x: { id: string }) => x.id)).toEqual([past.id]);

    // Another centre sees none of them; an NGO cannot reach the endpoint.
    const other = await createOrg('REHABILITATION_CENTRE', { categories: ['REHABILITATION'] });
    expect((await api().get('/api/rehabilitation/counselling/sessions').set(bearer(await login(other.user.email))).expect(200)).body.data).toEqual([]);
    await api().get('/api/rehabilitation/counselling/sessions').set(bearer(s.tokens.ngoA)).expect(403);
  });
});
