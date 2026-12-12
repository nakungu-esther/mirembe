import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAdmin, createOrg, login, outcomeBody, resetDb, supportRequestFor, validReport, verifiedCase } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';

interface Ctx {
  adminToken: string;
  cbo: Awaited<ReturnType<typeof createOrg>> & { token: string };
  otherCbo: Awaited<ReturnType<typeof createOrg>> & { token: string };
  ngos: (Awaited<ReturnType<typeof createOrg>> & { token: string })[];
}

async function setup(): Promise<Ctx> {
  await resetDb();
  const admin = await createAdmin();
  const cbo = await createOrg('CBO');
  const otherCbo = await createOrg('CBO');
  const ngos = await Promise.all(['A', 'B', 'C', 'D'].map((n) => createOrg('NGO', { name: `NGO ${n}`, categories: ['FOOD', 'HEALTH'] })));
  return {
    adminToken: await login(admin.email),
    cbo: { ...cbo, token: await login(cbo.user.email) },
    otherCbo: { ...otherCbo, token: await login(otherCbo.user.email) },
    ngos: await Promise.all(ngos.map(async (n) => ({ ...n, token: await login(n.user.email) }))),
  };
}

let ctx: Ctx;
beforeEach(async () => { ctx = await setup(); });

describe('Administrator review and assignment', () => {
  it('requires review before assignment, then assigns to a verified CBO and notifies it', async () => {
    const { body } = await api().post('/api/reports').send(validReport).expect(201);
    const report = await prisma.publicReport.findUniqueOrThrow({ where: { referenceNumber: body.data.referenceNumber } });

    const early = await api().patch(`/api/admin/reports/${report.id}/assign`).set(bearer(ctx.adminToken)).send({ cboId: ctx.cbo.org.id }).expect(409);
    expect(early.body.error.message).toMatch(/Review the report/);

    await api().patch(`/api/admin/reports/${report.id}/review`).set(bearer(ctx.adminToken)).send({ action: 'START_REVIEW', notes: 'Looks genuine' }).expect(200);
    const res = await api().patch(`/api/admin/reports/${report.id}/assign`).set(bearer(ctx.adminToken)).send({ cboId: ctx.cbo.org.id }).expect(200);
    expect(res.body.data.status).toBe('ASSIGNED');
    expect(res.body.data.assignedCbo.id).toBe(ctx.cbo.org.id);

    const notes = await prisma.notification.findMany({ where: { userId: ctx.cbo.user.id } });
    expect(notes.map((n) => n.type)).toContain('REPORT_ASSIGNED');
    const track = await api().get(`/api/reports/track/${report.referenceNumber}`).query({ code: body.data.trackingCode }).expect(200);
    expect(track.body.data.stage).toBe('With a local organisation');
  });

  it('will not assign to an NGO or an unverified CBO', async () => {
    const pendingCbo = await createOrg('CBO', { verified: false });
    const { body } = await api().post('/api/reports').send(validReport);
    const report = await prisma.publicReport.findUniqueOrThrow({ where: { referenceNumber: body.data.referenceNumber } });
    await api().patch(`/api/admin/reports/${report.id}/review`).set(bearer(ctx.adminToken)).send({ action: 'START_REVIEW' }).expect(200);
    await api().patch(`/api/admin/reports/${report.id}/assign`).set(bearer(ctx.adminToken)).send({ cboId: ctx.ngos[0]!.org.id }).expect(400);
    await api().patch(`/api/admin/reports/${report.id}/assign`).set(bearer(ctx.adminToken)).send({ cboId: pendingCbo.org.id }).expect(400);
  });

  it('rejects a report only with a reason', async () => {
    const { body } = await api().post('/api/reports').send(validReport);
    const report = await prisma.publicReport.findUniqueOrThrow({ where: { referenceNumber: body.data.referenceNumber } });
    await api().patch(`/api/admin/reports/${report.id}/review`).set(bearer(ctx.adminToken)).send({ action: 'REJECT' }).expect(400);
    const res = await api().patch(`/api/admin/reports/${report.id}/review`).set(bearer(ctx.adminToken)).send({ action: 'REJECT', reason: 'Duplicate report' }).expect(200);
    expect(res.body.data.status).toBe('REJECTED');
    const track = await api().get(`/api/reports/track/${report.referenceNumber}`).query({ code: body.data.trackingCode }).expect(200);
    expect(track.body.data.stage).toBe('Closed');
    expect(JSON.stringify(track.body)).not.toContain('Duplicate report');
  });
});

describe('Report verification (administrators only)', () => {
  async function assigned() {
    const { body } = await api().post('/api/reports').send(validReport);
    const report = await prisma.publicReport.findUniqueOrThrow({ where: { referenceNumber: body.data.referenceNumber } });
    await api().patch(`/api/admin/reports/${report.id}/review`).set(bearer(ctx.adminToken)).send({ action: 'START_REVIEW' });
    await api().patch(`/api/admin/reports/${report.id}/assign`).set(bearer(ctx.adminToken)).send({ cboId: ctx.cbo.org.id });
    return report;
  }

  it('has no CBO verification endpoint', async () => {
    const report = await assigned();
    await api()
      .post(`/api/cbo/reports/${report.id}/verify`)
      .set(bearer(ctx.cbo.token))
      .send({ status: 'VERIFIED', findings: 'Visited the household with the local leader.', verificationDate: new Date().toISOString() })
      .expect(404);
    await api().patch(`/api/admin/reports/${report.id}/verify`).set(bearer(ctx.cbo.token)).send({ notes: 'CBO trying the admin route.' }).expect(403);
    expect((await prisma.publicReport.findUniqueOrThrow({ where: { id: report.id } })).verifiedAt).toBeNull();
  });

  it('blocks support requests until an administrator verifies, then allows one', async () => {
    const report = await assigned();
    const body = { reportId: report.id, title: 'Emergency food support', description: 'Two-week food parcel for a family of five people.', urgency: 'HIGH', requiredServices: ['food'] };
    await api().post('/api/cbo/support-requests').set(bearer(ctx.cbo.token)).send(body).expect(409);
    const ready = await api().get('/api/cbo/reports?ready=false').set(bearer(ctx.cbo.token)).expect(200);
    expect(ready.body.data.map((r: { id: string }) => r.id)).toContain(report.id);

    await api().patch(`/api/admin/reports/${report.id}/verify`).set(bearer(ctx.adminToken)).send({ notes: 'short' }).expect(400);
    await api().patch(`/api/admin/reports/${report.id}/verify`).set(bearer(ctx.adminToken)).send({ notes: 'Confirmed by phone with the local leader.' }).expect(200);
    await api().patch(`/api/admin/reports/${report.id}/verify`).set(bearer(ctx.adminToken)).send({ notes: 'Confirmed by phone with the local leader.' }).expect(409);
    const detail = await api().get(`/api/cbo/reports/${report.id}`).set(bearer(ctx.cbo.token)).expect(200);
    expect(detail.body.data.readyForRequest).toBe(true);
    expect(detail.body.data.verifiedBy).toBeUndefined();
    expect(detail.body.data.history.map((h: { label: string }) => h.label)).toContain('Verified by the administrator');
    const notes = await prisma.notification.findMany({ where: { user: { organizationId: ctx.cbo.org.id }, type: 'REPORT_VERIFIED' } });
    expect(notes).toHaveLength(1);

    await api().post('/api/cbo/support-requests').set(bearer(ctx.cbo.token)).send(body).expect(201);
  });

  it('can verify while assigning', async () => {
    const { body } = await api().post('/api/reports').send(validReport);
    const report = await prisma.publicReport.findUniqueOrThrow({ where: { referenceNumber: body.data.referenceNumber } });
    await api().patch(`/api/admin/reports/${report.id}/review`).set(bearer(ctx.adminToken)).send({ action: 'START_REVIEW' });
    await api().patch(`/api/admin/reports/${report.id}/assign`).set(bearer(ctx.adminToken)).send({ cboId: ctx.cbo.org.id, verificationNotes: 'Seen by the parish chief this morning.' }).expect(200);
    expect((await prisma.publicReport.findUniqueOrThrow({ where: { id: report.id } })).verifiedAt).not.toBeNull();
  });

  it('hides reports assigned to another CBO', async () => {
    const report = await assigned();
    await api().get(`/api/cbo/reports/${report.id}`).set(bearer(ctx.otherCbo.token)).expect(404);
    const list = await api().get('/api/cbo/reports').set(bearer(ctx.otherCbo.token)).expect(200);
    expect(list.body.meta.total).toBe(0);
  });
});

describe('Support requests and multi-NGO referrals', () => {
  it('only creates a support request from a verified case, once', async () => {
    const report = await verifiedCase(ctx.adminToken, ctx.cbo);
    const req = await supportRequestFor(report.id, ctx.cbo.token);
    expect(req.referenceNumber).toMatch(/^REQ-\d{4}-00001$/);
    expect(req.status).toBe('OPEN');
    expect((await prisma.publicReport.findUniqueOrThrow({ where: { id: report.id } })).status).toBe('CONVERTED_TO_SUPPORT_REQUEST');

    await api()
      .post('/api/cbo/support-requests')
      .set(bearer(ctx.cbo.token))
      .send({ reportId: report.id, title: 'Second request', description: 'Trying to create a second request for one report.', urgency: 'LOW', requiredServices: ['x1'] })
      .expect(409);
  });

  it('dispatches one request to several NGOs in a single call, one referral each', async () => {
    const report = await verifiedCase(ctx.adminToken, ctx.cbo);
    const req = await supportRequestFor(report.id, ctx.cbo.token);
    const ids = ctx.ngos.map((n) => n.org.id);

    const res = await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(ctx.cbo.token)).send({ ngoIds: ids }).expect(201);
    expect(res.body.data.dispatched).toBe(4);
    expect(res.body.data.referrals).toHaveLength(4);
    expect(res.body.data.referrals.every((r: { status: string }) => r.status === 'PENDING')).toBe(true);

    const stored = await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(stored.status).toBe('DISPATCHED');
    expect(stored.responseDeadline).not.toBeNull();
    for (const ngo of ctx.ngos) {
      expect(await prisma.notification.count({ where: { userId: ngo.user.id, type: 'REFERRAL_RECEIVED' } })).toBe(1);
    }
  });

  it('prevents duplicate referrals, atomically', async () => {
    const report = await verifiedCase(ctx.adminToken, ctx.cbo);
    const req = await supportRequestFor(report.id, ctx.cbo.token);
    const [a, b, c] = ctx.ngos;
    await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(ctx.cbo.token)).send({ ngoIds: [a!.org.id, b!.org.id] }).expect(201);

    // B is already referred, so the whole dispatch fails and C is not referred either.
    const dup = await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(ctx.cbo.token)).send({ ngoIds: [c!.org.id, b!.org.id] }).expect(409);
    expect(dup.body.error.details.ngoIds).toEqual([b!.org.id]);
    expect(await prisma.referral.count({ where: { supportRequestId: req.id } })).toBe(2);

    // The same NGO twice in one call becomes a single referral.
    await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(ctx.cbo.token)).send({ ngoIds: [c!.org.id, c!.org.id] }).expect(201);
    expect(await prisma.referral.count({ where: { supportRequestId: req.id, ngoId: c!.org.id } })).toBe(1);

    // Concurrent dispatches of the same NGO: exactly one succeeds.
    const d = ctx.ngos[3]!;
    const results = await Promise.all([1, 2, 3].map(() => api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(ctx.cbo.token)).send({ ngoIds: [d.org.id] })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await prisma.referral.count({ where: { supportRequestId: req.id, ngoId: d.org.id } })).toBe(1);
  });

  it('refuses to refer unverified organisations or CBOs', async () => {
    const report = await verifiedCase(ctx.adminToken, ctx.cbo);
    const req = await supportRequestFor(report.id, ctx.cbo.token);
    const pendingNgo = await createOrg('NGO', { verified: false });
    await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(ctx.cbo.token)).send({ ngoIds: [pendingNgo.org.id] }).expect(400);
    await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(ctx.cbo.token)).send({ ngoIds: [ctx.otherCbo.org.id] }).expect(400);
  });

  it('lets each NGO respond independently and shows all responses to the CBO', async () => {
    const report = await verifiedCase(ctx.adminToken, ctx.cbo);
    const req = await supportRequestFor(report.id, ctx.cbo.token);
    const res = await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(ctx.cbo.token)).send({ ngoIds: ctx.ngos.map((n) => n.org.id) });
    const referralOf = (i: number) => res.body.data.referrals.find((r: { ngo: { id: string } }) => r.ngo.id === ctx.ngos[i]!.org.id).id as string;
    const [A, B, C, D] = [0, 1, 2, 3].map(referralOf);

    await api().patch(`/api/ngo/referrals/${A}/accept`).set(bearer(ctx.ngos[0]!.token)).send({ note: 'We can help' }).expect(200);
    await api().patch(`/api/ngo/referrals/${C}/decline`).set(bearer(ctx.ngos[2]!.token)).send({}).expect(400); // reason required
    await api().patch(`/api/ngo/referrals/${C}/decline`).set(bearer(ctx.ngos[2]!.token)).send({ reason: 'No capacity this month' }).expect(200);
    await api().patch(`/api/ngo/referrals/${D}/request-information`).set(bearer(ctx.ngos[3]!.token)).send({ message: 'How many children are under five?' }).expect(200);

    const tracking = await api().get(`/api/cbo/support-requests/${req.id}`).set(bearer(ctx.cbo.token)).expect(200);
    const statusByNgo = Object.fromEntries(tracking.body.data.referrals.map((r: { ngo: { name: string }; status: string }) => [r.ngo.name, r.status]));
    expect(statusByNgo).toEqual({ 'NGO A': 'ACCEPTED', 'NGO B': 'PENDING', 'NGO C': 'DECLINED', 'NGO D': 'MORE_INFORMATION_REQUIRED' });
    expect(tracking.body.data.status).toBe('PARTIALLY_ACCEPTED');

    // A decision is final, and the CBO heard about each response.
    await api().patch(`/api/ngo/referrals/${A}/decline`).set(bearer(ctx.ngos[0]!.token)).send({ reason: 'Changed our mind' }).expect(409);
    const cboNotes = await prisma.notification.findMany({ where: { userId: ctx.cbo.user.id, type: { startsWith: 'REFERRAL_' } } });
    expect(cboNotes).toHaveLength(3);

    // The CBO answers D's question, which puts D's referral back to PENDING and leaves the others alone.
    await api().patch(`/api/cbo/referrals/${D}/information-reply`).set(bearer(ctx.cbo.token)).send({ message: 'Two children are under five.' }).expect(200);
    const after = await prisma.referral.findMany({ where: { supportRequestId: req.id }, select: { id: true, status: true } });
    expect(after.find((r) => r.id === D)!.status).toBe('PENDING');
    expect(after.find((r) => r.id === A)!.status).toBe('ACCEPTED');
    expect(after.find((r) => r.id === B)!.status).toBe('PENDING');
  });

  it('isolates NGOs: one NGO can neither see nor act on another NGO\'s referral', async () => {
    const report = await verifiedCase(ctx.adminToken, ctx.cbo);
    const req = await supportRequestFor(report.id, ctx.cbo.token);
    const res = await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(ctx.cbo.token)).send({ ngoIds: [ctx.ngos[0]!.org.id] });
    const referralId = res.body.data.referrals[0].id as string;
    const intruder = ctx.ngos[1]!;

    await api().get(`/api/ngo/referrals/${referralId}`).set(bearer(intruder.token)).expect(404);
    await api().patch(`/api/ngo/referrals/${referralId}/accept`).set(bearer(intruder.token)).send({}).expect(404);
    const list = await api().get('/api/ngo/referrals').set(bearer(intruder.token)).expect(200);
    expect(list.body.data).toHaveLength(0);

    // The owning NGO sees the need but not the reporter's identity or contact.
    const own = await api().get(`/api/ngo/referrals/${referralId}`).set(bearer(ctx.ngos[0]!.token)).expect(200);
    expect(own.body.data.supportRequest.title).toBe('Emergency food support');
    expect(JSON.stringify(own.body)).not.toContain('reporterContact');

    // Other CBOs cannot see the request either.
    await api().get(`/api/cbo/support-requests/${req.id}`).set(bearer(ctx.otherCbo.token)).expect(404);
    await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(ctx.otherCbo.token)).send({ ngoIds: [ctx.ngos[2]!.org.id] }).expect(404);
  });
});

describe('Interventions and outcome confirmation', () => {
  it('tracks intervention progress and only resolves after a completed intervention and CBO confirmation', async () => {
    const report = await verifiedCase(ctx.adminToken, ctx.cbo);
    const req = await supportRequestFor(report.id, ctx.cbo.token);
    const res = await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(ctx.cbo.token)).send({ ngoIds: [ctx.ngos[0]!.org.id, ctx.ngos[1]!.org.id] });
    const referralId = res.body.data.referrals.find((r: { ngo: { id: string } }) => r.ngo.id === ctx.ngos[0]!.org.id).id as string;
    const ngo = ctx.ngos[0]!;

    // Cannot start work before accepting.
    await api().post(`/api/ngo/referrals/${referralId}/interventions`).set(bearer(ngo.token)).send({ assistanceProvided: 'Food parcel' }).expect(409);
    await api().patch(`/api/ngo/referrals/${referralId}/accept`).set(bearer(ngo.token)).send({}).expect(200);

    const created = await api()
      .post(`/api/ngo/referrals/${referralId}/interventions`)
      .set(bearer(ngo.token))
      .send({ assistanceProvided: 'Two-week food parcel', status: 'IN_PROGRESS', progress: 20 })
      .expect(201);
    const interventionId = created.body.data.id as string;
    await api().post(`/api/ngo/referrals/${referralId}/interventions`).set(bearer(ngo.token)).send({ assistanceProvided: 'Again' }).expect(409);
    expect((await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('IN_PROGRESS');

    // Another NGO cannot touch this intervention.
    await api().patch(`/api/ngo/interventions/${interventionId}`).set(bearer(ctx.ngos[1]!.token)).send({ note: 'hijack', progress: 90 }).expect(404);

    await api().patch(`/api/ngo/interventions/${interventionId}`).set(bearer(ngo.token)).send({ note: 'First parcel delivered', progress: 60 }).expect(200);

    // Not resolvable yet: nothing is completed.
    await api().post(`/api/cbo/support-requests/${req.id}/outcomes`).set(bearer(ctx.cbo.token)).send(outcomeBody('SUCCESSFULLY_SUPPORTED')).expect(409);

    // Completing needs an outcome; completion forces progress to 100.
    await api().patch(`/api/ngo/interventions/${interventionId}`).set(bearer(ngo.token)).send({ note: 'Done', status: 'COMPLETED' }).expect(400);
    const done = await api()
      .patch(`/api/ngo/interventions/${interventionId}`)
      .set(bearer(ngo.token))
      .send({ note: 'Second parcel delivered', status: 'COMPLETED', outcome: 'Family has food for two weeks' })
      .expect(200);
    expect(done.body.data.progress).toBe(100);
    expect(done.body.data.completionDate).not.toBeNull();
    expect(await prisma.interventionUpdate.count({ where: { interventionId } })).toBe(3);

    // Completion does not resolve the request by itself.
    expect((await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('IN_PROGRESS');
    await api().patch(`/api/ngo/interventions/${interventionId}`).set(bearer(ngo.token)).send({ note: 'Reopen?', progress: 50 }).expect(409);

    await api().post(`/api/cbo/support-requests/${req.id}/outcomes`).set(bearer(ctx.cbo.token)).send(outcomeBody('SUCCESSFULLY_SUPPORTED', { interventionId })).expect(201);
    expect((await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('RESOLVED');

    const track = await api().get(`/api/reports/track/${report.referenceNumber}`).query({ code: report.trackingCode }).expect(200);
    expect(track.body.data.stage).toBe('Support delivered');
  });
});
