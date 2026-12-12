import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAdmin, createOrg, login, resetDb, supportRequestFor, verifiedCase } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { flagOverdueRequests } from '../src/services/supportRequest.service.js';

let adminToken: string;
let adminId: string;
let cbo: Awaited<ReturnType<typeof createOrg>> & { token: string };
let ngos: (Awaited<ReturnType<typeof createOrg>> & { token: string })[];

beforeEach(async () => {
  await resetDb();
  const admin = await createAdmin();
  adminId = admin.id;
  adminToken = await login(admin.email);
  const c = await createOrg('CBO');
  cbo = { ...c, token: await login(c.user.email) };
  const list = await Promise.all([1, 2, 3].map((i) => createOrg('NGO', { name: `Relief ${i}`, categories: ['FOOD'] })));
  ngos = await Promise.all(list.map(async (n) => ({ ...n, token: await login(n.user.email) })));
});

async function dispatched(ngoIndexes: number[], extra: Record<string, unknown> = {}) {
  const report = await verifiedCase(adminToken, cbo);
  const req = await supportRequestFor(report.id, cbo.token, extra);
  const res = await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(cbo.token)).send({ ngoIds: ngoIndexes.map((i) => ngos[i]!.org.id) }).expect(201);
  const referralFor = (i: number) => res.body.data.referrals.find((r: { ngo: { id: string } }) => r.ngo.id === ngos[i]!.org.id).id as string;
  return { req, referralFor };
}

describe('No Request Left Behind', () => {
  it('flags a request UNRESOLVED when every NGO declines, alerts CBO and admin, and never closes it', async () => {
    const { req, referralFor } = await dispatched([0, 1]);
    await api().patch(`/api/ngo/referrals/${referralFor(0)}/decline`).set(bearer(ngos[0]!.token)).send({ reason: 'Out of stock' }).expect(200);
    expect((await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('DISPATCHED');
    await api().patch(`/api/ngo/referrals/${referralFor(1)}/decline`).set(bearer(ngos[1]!.token)).send({ reason: 'Not in our area' }).expect(200);

    const stored = await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(stored.status).toBe('UNRESOLVED');
    expect(stored.unresolvedReason).toBe('ALL_DECLINED');
    expect(stored.resolvedAt).toBeNull();

    expect(await prisma.notification.count({ where: { userId: cbo.user.id, type: 'REQUEST_UNRESOLVED' } })).toBe(1);
    expect(await prisma.notification.count({ where: { userId: adminId, type: 'REQUEST_UNRESOLVED' } })).toBe(1);

    const list = await api().get('/api/admin/unresolved-requests').set(bearer(adminToken)).expect(200);
    expect(list.body.data.map((r: { id: string }) => r.id)).toEqual([req.id]);
    const dash = await api().get('/api/cbo/dashboard').set(bearer(cbo.token)).expect(200);
    expect(dash.body.data.stats.unresolvedRequests).toBe(1);
  });

  it('lets only the administrator escalate, suggests alternative NGOs, and refers them', async () => {
    const { req, referralFor } = await dispatched([0]);
    await api().patch(`/api/admin/support-requests/${req.id}/escalate`).set(bearer(adminToken)).send({ notes: 'Escalating before it is unresolved' }).expect(409);
    await api().patch(`/api/ngo/referrals/${referralFor(0)}/decline`).set(bearer(ngos[0]!.token)).send({ reason: 'Out of stock' }).expect(200);

    // CBOs cannot use the admin escalation endpoint.
    await api().patch(`/api/admin/support-requests/${req.id}/escalate`).set(bearer(cbo.token)).send({ notes: 'Please escalate this one' }).expect(403);

    const alternatives = await api().get(`/api/admin/support-requests/${req.id}/alternative-ngos`).set(bearer(adminToken)).expect(200);
    const altIds = alternatives.body.data.map((n: { id: string }) => n.id);
    expect(altIds).not.toContain(ngos[0]!.org.id);
    expect(altIds).toEqual(expect.arrayContaining([ngos[1]!.org.id, ngos[2]!.org.id]));

    const res = await api()
      .patch(`/api/admin/support-requests/${req.id}/escalate`)
      .set(bearer(adminToken))
      .send({ notes: 'All declined; contacting two more food NGOs', ngoIds: [ngos[1]!.org.id, ngos[2]!.org.id] })
      .expect(200);
    expect(res.body.data.status).toBe('ESCALATED');
    expect(res.body.data.referrals).toHaveLength(3);
    expect(await prisma.notification.count({ where: { userId: cbo.user.id, type: 'REQUEST_ESCALATED' } })).toBe(1);

    await api().patch(`/api/admin/support-requests/${req.id}/escalate`).set(bearer(adminToken)).send({ notes: 'Escalating a second time' }).expect(409);

    // Monitoring continues: when a newly contacted NGO accepts, the escalation has found help.
    const newReferral = await prisma.referral.findFirstOrThrow({ where: { supportRequestId: req.id, ngoId: ngos[1]!.org.id } });
    await api().patch(`/api/ngo/referrals/${newReferral.id}/accept`).set(bearer(ngos[1]!.token)).send({}).expect(200);
    const after = await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(after.status).toBe('PARTIALLY_ACCEPTED');
    expect(after.escalatedAt).not.toBeNull();
  });

  it('flags requests whose response window passes with no acceptance', async () => {
    const { req } = await dispatched([0, 1], { responseWindowHours: 1 });
    expect(await flagOverdueRequests(new Date(Date.now() + 30 * 60_000))).toBe(0); // not yet overdue
    expect((await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('DISPATCHED');

    await flagOverdueRequests(new Date(Date.now() + 2 * 3600_000));
    const stored = await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(stored.status).toBe('UNRESOLVED');
    expect(stored.unresolvedReason).toBe('NO_RESPONSE');
  });

  it('flags a request when every accepted intervention is unsuccessful', async () => {
    const { req, referralFor } = await dispatched([0]);
    const ngo = ngos[0]!;
    await api().patch(`/api/ngo/referrals/${referralFor(0)}/accept`).set(bearer(ngo.token)).send({}).expect(200);
    const iv = await api().post(`/api/ngo/referrals/${referralFor(0)}/interventions`).set(bearer(ngo.token)).send({ assistanceProvided: 'Food parcel', status: 'IN_PROGRESS' }).expect(201);
    await api()
      .patch(`/api/ngo/interventions/${iv.body.data.id}`)
      .set(bearer(ngo.token))
      .send({ note: 'Family had moved away', status: 'UNSUCCESSFUL', outcome: 'Could not locate the household' })
      .expect(200);
    const stored = await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(stored.status).toBe('UNRESOLVED');
    expect(stored.unresolvedReason).toBe('INTERVENTIONS_UNSUCCESSFUL');
  });

  it('lets the CBO send the request to more NGOs, which reopens it', async () => {
    const { req, referralFor } = await dispatched([0]);
    await api().patch(`/api/ngo/referrals/${referralFor(0)}/decline`).set(bearer(ngos[0]!.token)).send({ reason: 'Out of stock' }).expect(200);
    expect((await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('UNRESOLVED');
    await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(cbo.token)).send({ ngoIds: [ngos[2]!.org.id] }).expect(201);
    const stored = await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(stored.status).toBe('DISPATCHED');
    expect(stored.unresolvedReason).toBeNull();
  });
});
