import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAdmin, createOrg, login, outcomeBody, PASSWORD, resetDb, supportRequestFor, verifiedCase } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { ROLE_PERMISSIONS } from '../src/services/permissions.js';

// The CBO operational dashboard: tenant isolation, staff permissions, multi-NGO dispatch, referral and
// intervention ownership, outcomes, escalations, membership, invitations, community intelligence,
// compliance documents, file uploads and dashboard figures.

type Org = Awaited<ReturnType<typeof createOrg>> & { token: string };
interface Ctx { adminToken: string; cbo: Org; otherCbo: Org; ngos: Org[] }

async function setup(): Promise<Ctx> {
  await resetDb();
  const admin = await createAdmin();
  const [cbo, otherCbo] = [await createOrg('CBO'), await createOrg('CBO')];
  const ngos = await Promise.all(['A', 'B', 'C'].map((n) => createOrg('NGO', { name: `Provider ${n}`, categories: ['FOOD'] })));
  return {
    adminToken: await login(admin.email),
    cbo: { ...cbo, token: await login(cbo.user.email) },
    otherCbo: { ...otherCbo, token: await login(otherCbo.user.email) },
    ngos: await Promise.all(ngos.map(async (n) => ({ ...n, token: await login(n.user.email) }))),
  };
}
let ctx: Ctx;
beforeEach(async () => { ctx = await setup(); });

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << >>\n%%EOF\n');
const upload = (token: string, purpose: string, name = 'evidence.pdf', body: Buffer = PDF) =>
  api().post(`/api/files?purpose=${purpose}&name=${encodeURIComponent(name)}`).set(bearer(token)).set('Content-Type', 'application/octet-stream').send(body);

/** A CBO staff account with the given role's default permissions. */
async function staffMember(org: { id: string }, role: keyof typeof ROLE_PERMISSIONS) {
  const email = `${role.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@test.dev`;
  const passwordHash = (await prisma.user.findFirstOrThrow({ where: { organizationId: org.id } })).passwordHash;
  await prisma.user.create({ data: { email, fullName: role, role: 'CBO', organizationId: org.id, passwordHash, staffRole: role, permissions: ROLE_PERMISSIONS[role] } });
  return login(email);
}

async function dispatchedRequest(ngoIds = [ctx.ngos[0]!.org.id, ctx.ngos[1]!.org.id]) {
  const report = await verifiedCase(ctx.adminToken, ctx.cbo);
  const req = await supportRequestFor(report.id, ctx.cbo.token, { ngoIds });
  const referrals = await prisma.referral.findMany({ where: { supportRequestId: req.id }, orderBy: { createdAt: 'asc' } });
  return { report, req, referrals };
}

describe('Multi-NGO dispatch in one transaction', () => {
  it('creates one support request and one referral per selected NGO, and notifies each', async () => {
    const report = await verifiedCase(ctx.adminToken, ctx.cbo);
    const req = await supportRequestFor(report.id, ctx.cbo.token, {
      ngoIds: ctx.ngos.map((n) => n.org.id), subcounty: 'Kawempe Division', expectedAssistanceDate: '2027-01-10', additionalInformation: 'Mother is unwell.',
    });
    expect(req.status).toBe('DISPATCHED');
    expect(await prisma.referral.count({ where: { supportRequestId: req.id } })).toBe(3);
    for (const ngo of ctx.ngos) expect(await prisma.notification.count({ where: { userId: ngo.user.id, type: 'REFERRAL_RECEIVED' } })).toBe(1);
    const saved = await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(saved.subcounty).toBe('Kawempe Division');
    expect(saved.additionalInformation).toBe('Mother is unwell.');
  });

  it('saves nothing when one selected organisation is not verified', async () => {
    const unverified = await createOrg('NGO', { verified: false });
    const report = await verifiedCase(ctx.adminToken, ctx.cbo);
    await api().post('/api/cbo/support-requests').set(bearer(ctx.cbo.token))
      .send({ reportId: report.id, title: 'Emergency food support', description: 'Two-week food parcel for a family of five people.', urgency: 'HIGH', requiredServices: ['food'], ngoIds: [ctx.ngos[0]!.org.id, unverified.org.id] })
      .expect(400);
    expect(await prisma.supportRequest.count()).toBe(0);
    expect(await prisma.referral.count()).toBe(0);
    expect((await prisma.publicReport.findUniqueOrThrow({ where: { id: report.id } })).status).toBe('ASSIGNED');
  });

  it('refuses to refer the same NGO twice', async () => {
    const { req } = await dispatchedRequest();
    const dup = await api().post(`/api/cbo/support-requests/${req.id}/referrals`).set(bearer(ctx.cbo.token)).send({ ngoIds: [ctx.ngos[0]!.org.id, ctx.ngos[2]!.org.id] }).expect(409);
    expect(dup.body.error.details.ngoIds).toEqual([ctx.ngos[0]!.org.id]);
    expect(await prisma.referral.count({ where: { supportRequestId: req.id } })).toBe(2);
  });
});

describe('Tenant isolation', () => {
  it('never shows one CBO another CBO’s records', async () => {
    const { req, referrals } = await dispatchedRequest();
    const other = bearer(ctx.otherCbo.token);
    await api().get(`/api/cbo/support-requests/${req.id}`).set(other).expect(404);
    await api().get(`/api/cbo/referrals/${referrals[0]!.id}`).set(other).expect(404);
    await api().patch(`/api/cbo/referrals/${referrals[0]!.id}/cancel`).set(other).send({ reason: 'Not ours to cancel' }).expect(404);
    await api().post(`/api/cbo/support-requests/${req.id}/outcomes`).set(other).send(outcomeBody('UNRESOLVED')).expect(404);
    await api().post(`/api/cbo/support-requests/${req.id}/escalation-notes`).set(other).send({ kind: 'FOLLOW_UP', note: 'Peeking at another CBO' }).expect(404);
    expect((await api().get('/api/cbo/referrals').set(other).expect(200)).body.meta.total).toBe(0);
    expect((await api().get('/api/cbo/escalations').set(other).expect(200)).body.meta.total).toBe(0);

    const assessment = await api().post('/api/cbo/needs-assessments').set(bearer(ctx.cbo.token)).send({
      title: 'School dropout in Kawempe', district: 'Kampala', subcounty: 'Kawempe', assessmentDate: '2026-11-01', category: 'EDUCATION',
      description: 'Many children of primary school age are out of school this term.', evidenceSource: 'Household visits with local leaders',
      priority: 'HIGH', unmetNeeds: 'Scholastic materials and fees', recommendedSupport: 'Bursaries for 20 children',
    }).expect(201);
    await api().get(`/api/cbo/needs-assessments/${assessment.body.data.id}`).set(other).expect(404);
    await api().patch(`/api/cbo/needs-assessments/${assessment.body.data.id}`).set(other).send({ title: 'Hijacked title' }).expect(404);
  });

  it('lets an NGO see only its own referrals', async () => {
    const { referrals } = await dispatchedRequest([ctx.ngos[0]!.org.id]);
    await api().get(`/api/ngo/referrals/${referrals[0]!.id}`).set(bearer(ctx.ngos[1]!.token)).expect(404);
    expect((await api().get('/api/ngo/referrals').set(bearer(ctx.ngos[1]!.token)).expect(200)).body.meta.total).toBe(0);
    await api().get('/api/cbo/referrals').set(bearer(ctx.ngos[0]!.token)).expect(403);
  });
});

describe('Referral status changes', () => {
  it('lets the CBO withdraw an unanswered referral but never change an NGO decision', async () => {
    const { req, referrals } = await dispatchedRequest();
    const [a, b] = referrals as [typeof referrals[0], typeof referrals[0]];
    await api().patch(`/api/ngo/referrals/${a.id}/accept`).set(bearer(ctx.ngos[0]!.token)).send({}).expect(200);
    await api().patch(`/api/cbo/referrals/${a.id}/cancel`).set(bearer(ctx.cbo.token)).send({ reason: 'No longer needed here' }).expect(409);
    await api().patch(`/api/cbo/referrals/${b.id}/cancel`).set(bearer(ctx.cbo.token)).send({ reason: 'x' }).expect(400);
    const cancelled = await api().patch(`/api/cbo/referrals/${b.id}/cancel`).set(bearer(ctx.cbo.token)).send({ reason: 'Another NGO accepted first' }).expect(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');
    await api().patch(`/api/ngo/referrals/${b.id}/accept`).set(bearer(ctx.ngos[1]!.token)).send({}).expect(409);
    expect((await prisma.referral.findUniqueOrThrow({ where: { id: a.id } })).status).toBe('ACCEPTED');
    expect(await prisma.notification.count({ where: { userId: ctx.ngos[1]!.user.id, type: 'REFERRAL_CANCELLED' } })).toBe(1);
    const detail = await api().get(`/api/cbo/referrals/${b.id}`).set(bearer(ctx.cbo.token)).expect(200);
    expect(detail.body.data.cancellationReason).toBe('Another NGO accepted first');
    expect((await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('ACCEPTED');
  });
});

describe('Intervention ownership and outcomes', () => {
  async function accepted() {
    const { req, referrals } = await dispatchedRequest([ctx.ngos[0]!.org.id]);
    const ngo = ctx.ngos[0]!;
    await api().patch(`/api/ngo/referrals/${referrals[0]!.id}/accept`).set(bearer(ngo.token)).send({}).expect(200);
    return { req, referral: referrals[0]!, ngo };
  }

  it('does not count an accepted referral as a successful outcome', async () => {
    const { req } = await accepted();
    await api().post(`/api/cbo/support-requests/${req.id}/outcomes`).set(bearer(ctx.cbo.token)).send(outcomeBody('SUCCESSFULLY_SUPPORTED')).expect(409);
    await api().post(`/api/cbo/support-requests/${req.id}/outcomes`).set(bearer(ctx.cbo.token)).send({ ...outcomeBody('SUCCESSFULLY_SUPPORTED'), confirmed: false }).expect(400);
    expect((await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('ACCEPTED');
  });

  it('keeps the intervention the NGO’s own: the CBO reads it and asks for updates', async () => {
    const { req, referral, ngo } = await accepted();
    const created = await api().post(`/api/ngo/referrals/${referral.id}/interventions`).set(bearer(ngo.token))
      .send({ assistanceProvided: 'Food parcels', status: 'IN_PROGRESS', progress: 30, expectedCompletionDate: '2026-12-01' }).expect(201);
    const id = created.body.data.id as string;

    // The CBO has no route to change it, and another NGO cannot reach it.
    await api().patch(`/api/cbo/interventions/${id}`).set(bearer(ctx.cbo.token)).send({ progress: 100 }).expect(404);
    await api().patch(`/api/ngo/interventions/${id}`).set(bearer(ctx.ngos[1]!.token)).send({ note: 'not mine', progress: 90 }).expect(404);
    await api().get(`/api/cbo/interventions/${id}`).set(bearer(ctx.otherCbo.token)).expect(404);

    await api().post(`/api/cbo/interventions/${id}/update-requests`).set(bearer(ctx.cbo.token)).send({ message: 'How is the family doing?' }).expect(200);
    expect(await prisma.notification.count({ where: { userId: ngo.user.id, type: 'INTERVENTION_UPDATE_REQUESTED' } })).toBe(1);

    // Evidence must be the NGO's own upload; posting an update answers the request.
    const cboFile = (await upload(ctx.cbo.token, 'SUPPORT_REQUEST').expect(201)).body.data.id;
    await api().patch(`/api/ngo/interventions/${id}`).set(bearer(ngo.token)).send({ note: 'Evidence', evidenceFileIds: [cboFile] }).expect(400);
    const evidence = (await upload(ngo.token, 'INTERVENTION_EVIDENCE', 'receipt.pdf').expect(201)).body.data.id;
    await api().patch(`/api/ngo/interventions/${id}`).set(bearer(ngo.token))
      .send({ note: 'Delivered', status: 'COMPLETED', outcome: 'Family has food for a month', challenges: 'Road was flooded', evidenceFileIds: [evidence] }).expect(200);
    const view = (await api().get(`/api/cbo/interventions/${id}`).set(bearer(ctx.cbo.token)).expect(200)).body.data;
    expect(view.updateRequestedAt).toBeNull();
    expect(view.challenges).toBe('Road was flooded');
    expect(view.files.map((f: { id: string }) => f.id)).toEqual([evidence]);
    expect(await prisma.notification.count({ where: { user: { organizationId: ctx.cbo.org.id }, type: 'INTERVENTION_COMPLETED' } })).toBe(1);
    // The CBO may download that evidence; another CBO may not.
    await api().get(`/api/files/${evidence}`).set(bearer(ctx.cbo.token)).expect(200);
    await api().get(`/api/files/${evidence}`).set(bearer(ctx.otherCbo.token)).expect(404);

    await api().post(`/api/cbo/support-requests/${req.id}/outcomes`).set(bearer(ctx.cbo.token)).send(outcomeBody('SUCCESSFULLY_SUPPORTED', { interventionId: id })).expect(201);
    expect((await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('RESOLVED');
    const list = await api().get('/api/cbo/outcomes').set(bearer(ctx.cbo.token)).expect(200);
    expect(list.body.data[0].status).toBe('SUCCESSFULLY_SUPPORTED');
  });

  it('never closes silently: partial outcomes stay open, closing needs an explanation and alerts administrators', async () => {
    const { req } = await accepted();
    await api().post(`/api/cbo/support-requests/${req.id}/outcomes`).set(bearer(ctx.cbo.token)).send({ ...outcomeBody('PARTIALLY_SUPPORTED'), remainingNeeds: undefined }).expect(400);
    await api().post(`/api/cbo/support-requests/${req.id}/outcomes`).set(bearer(ctx.cbo.token)).send(outcomeBody('PARTIALLY_SUPPORTED', { followUpRequired: true })).expect(400);
    await api().post(`/api/cbo/support-requests/${req.id}/outcomes`).set(bearer(ctx.cbo.token)).send(outcomeBody('PARTIALLY_SUPPORTED', { followUpRequired: true, followUpDate: '2026-12-20' })).expect(201);
    expect((await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('ACCEPTED');
    await api().post(`/api/cbo/support-requests/${req.id}/outcomes`).set(bearer(ctx.cbo.token)).send(outcomeBody('CLOSED_WITH_EXPLANATION', { description: 'The family moved to another district.' })).expect(201);
    expect((await prisma.supportRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe('CLOSED');
    const admins = await prisma.notification.findMany({ where: { user: { role: 'ADMIN' }, type: { in: ['OUTCOME_NOT_MET', 'REQUEST_CLOSED_WITH_EXPLANATION'] } } });
    expect(admins.map((n) => n.type).sort()).toEqual(['OUTCOME_NOT_MET', 'REQUEST_CLOSED_WITH_EXPLANATION']);
  });
});

describe('No request left behind', () => {
  it('lists requests every NGO declined, keeps notes, and passes alternative-provider requests to administrators', async () => {
    const { req, referrals } = await dispatchedRequest([ctx.ngos[0]!.org.id]);
    await api().patch(`/api/ngo/referrals/${referrals[0]!.id}/decline`).set(bearer(ctx.ngos[0]!.token)).send({ reason: 'No capacity this month' }).expect(200);
    const list = await api().get('/api/cbo/escalations').set(bearer(ctx.cbo.token)).expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].reasons).toContain('ALL_DECLINED');
    expect(list.body.meta.counts.ALL_DECLINED).toBe(1);

    await api().post(`/api/cbo/support-requests/${req.id}/escalation-notes`).set(bearer(ctx.cbo.token)).send({ kind: 'FOLLOW_UP', note: 'Called the family; still no food.' }).expect(201);
    await api().post(`/api/cbo/support-requests/${req.id}/escalation-notes`).set(bearer(ctx.cbo.token)).send({ kind: 'ALTERNATIVE_PROVIDER_REQUEST', note: 'Please find another food provider in Kampala.' }).expect(201);
    expect(await prisma.notification.count({ where: { user: { role: 'ADMIN' }, type: 'ALTERNATIVE_PROVIDER_REQUESTED' } })).toBe(1);

    await api().patch(`/api/admin/support-requests/${req.id}/escalate`).set(bearer(ctx.adminToken)).send({ notes: 'Escalated to the district probation office.', ngoIds: [ctx.ngos[1]!.org.id] }).expect(200);
    const detail = (await api().get(`/api/cbo/support-requests/${req.id}`).set(bearer(ctx.cbo.token)).expect(200)).body.data;
    expect(detail.escalationHistory.map((n: { kind: string }) => n.kind)).toEqual(['ADMIN_ESCALATION', 'ALTERNATIVE_PROVIDER_REQUEST', 'FOLLOW_UP']);
  });
});

describe('Staff roles and permissions', () => {
  it('enforces each role on the API', async () => {
    const report = await verifiedCase(ctx.adminToken, ctx.cbo);
    const membershipOfficer = await staffMember(ctx.cbo.org, 'MEMBERSHIP_OFFICER');
    const caseCoordinator = await staffMember(ctx.cbo.org, 'CASE_COORDINATOR');
    const body = { reportId: report.id, title: 'Emergency food support', description: 'Two-week food parcel for a family of five people.', urgency: 'HIGH', requiredServices: ['food'] };

    await api().post('/api/cbo/support-requests').set(bearer(membershipOfficer)).send(body).expect(403);
    await api().get('/api/cbo/support-requests').set(bearer(membershipOfficer)).expect(200);
    await api().get('/api/cbo/membership').set(bearer(membershipOfficer)).expect(200);
    await api().get('/api/cbo/membership').set(bearer(caseCoordinator)).expect(403);
    await api().get('/api/cbo/staff').set(bearer(caseCoordinator)).expect(403);
    await api().post('/api/services').set(bearer(caseCoordinator)).send({ name: 'Food parcels', category: 'FOOD' }).expect(403);
    await api().patch('/api/organizations/me').set(bearer(caseCoordinator)).send({ description: 'Changed by a coordinator' }).expect(403);
    await api().post('/api/cbo/support-requests').set(bearer(caseCoordinator)).send(body).expect(201);

    const me = (await api().get('/api/auth/me').set(bearer(caseCoordinator)).expect(200)).body.data;
    expect(me.staffRole).toBe('CASE_COORDINATOR');
    expect(me.permissions).toEqual(ROLE_PERMISSIONS.CASE_COORDINATOR);
    // The organisation's original account keeps full access.
    expect((await api().get('/api/auth/me').set(bearer(ctx.cbo.token)).expect(200)).body.data.permissions).toContain('USERS_MANAGE');
  });

  it('invites a colleague with a single-use link that sets their own password', async () => {
    const inv = await api().post('/api/cbo/staff/invitations').set(bearer(ctx.cbo.token)).send({ email: 'Grace@Example.org', fullName: 'Grace A', staffRole: 'REPORTING_OFFICER' }).expect(201);
    const token = inv.body.data.token as string;
    expect(await prisma.organizationInvitation.count({ where: { tokenHash: token } })).toBe(0);
    const info = await api().get(`/api/auth/invitations/${token}`).expect(200);
    expect(info.body.data).toMatchObject({ email: 'grace@example.org', staffRole: 'REPORTING_OFFICER' });

    await api().post(`/api/auth/invitations/${token}/accept`).send({ fullName: 'Grace Akello', password: 'short' }).expect(400);
    await api().post(`/api/auth/invitations/${token}/accept`).send({ fullName: 'Grace Akello', password: PASSWORD }).expect(201);
    await api().post(`/api/auth/invitations/${token}/accept`).send({ fullName: 'Someone else', password: PASSWORD }).expect(409);
    const grace = await prisma.user.findUniqueOrThrow({ where: { email: 'grace@example.org' } });
    expect(grace).toMatchObject({ organizationId: ctx.cbo.org.id, role: 'CBO', staffRole: 'REPORTING_OFFICER' });
    const graceToken = await login('grace@example.org');
    await api().get('/api/cbo/compliance').set(bearer(graceToken)).expect(200);
    await api().get('/api/cbo/staff').set(bearer(graceToken)).expect(403);

    // Another CBO's administrator cannot see or change her.
    await api().get(`/api/cbo/staff/${grace.id}`).set(bearer(ctx.otherCbo.token)).expect(404);
    await api().patch(`/api/cbo/staff/${grace.id}`).set(bearer(ctx.otherCbo.token)).send({ isActive: false, reason: 'Not our colleague' }).expect(404);

    // Expired links are refused.
    const old = await api().post('/api/cbo/staff/invitations').set(bearer(ctx.cbo.token)).send({ email: 'late@example.org', fullName: 'Late', staffRole: 'CASE_COORDINATOR' }).expect(201);
    await prisma.organizationInvitation.updateMany({ where: { email: 'late@example.org' }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await api().get(`/api/auth/invitations/${old.body.data.token}`).expect(409);
  });

  it('requires a reason to deactivate, blocks changing your own access, and ends the deactivated user’s sessions', async () => {
    const inv = await api().post('/api/cbo/staff/invitations').set(bearer(ctx.cbo.token)).send({ email: 'coord@example.org', fullName: 'Coord', staffRole: 'CASE_COORDINATOR' }).expect(201);
    await api().post(`/api/auth/invitations/${inv.body.data.token}/accept`).send({ fullName: 'Coord', password: PASSWORD }).expect(201);
    const colleague = await prisma.user.findUniqueOrThrow({ where: { email: 'coord@example.org' } });
    const colleagueToken = await login('coord@example.org');

    await api().patch(`/api/cbo/staff/${ctx.cbo.user.id}`).set(bearer(ctx.cbo.token)).send({ isActive: false, reason: 'Leaving' }).expect(400);
    await api().patch(`/api/cbo/staff/${colleague.id}`).set(bearer(colleagueToken)).send({ staffRole: 'CBO_ADMINISTRATOR' }).expect(403);
    const changed = await api().patch(`/api/cbo/staff/${colleague.id}`).set(bearer(ctx.cbo.token)).send({ staffRole: 'MEMBERSHIP_OFFICER' }).expect(200);
    expect(changed.body.data.permissions).toEqual(ROLE_PERMISSIONS.MEMBERSHIP_OFFICER);
    const custom = await api().patch(`/api/cbo/staff/${colleague.id}`).set(bearer(ctx.cbo.token)).send({ permissions: ['MEMBERSHIP_VIEW', 'NEEDS_MANAGE'] }).expect(200);
    expect(custom.body.data.permissions).toEqual(['MEMBERSHIP_VIEW', 'NEEDS_MANAGE']);
    await api().patch(`/api/cbo/staff/${colleague.id}`).set(bearer(ctx.cbo.token)).send({ permissions: ['EVERYTHING'] }).expect(400);

    await api().patch(`/api/cbo/staff/${colleague.id}`).set(bearer(ctx.cbo.token)).send({ isActive: false }).expect(400);
    await api().patch(`/api/cbo/staff/${colleague.id}`).set(bearer(ctx.cbo.token)).send({ isActive: false, reason: 'Contract ended in November' }).expect(200);
    await api().get('/api/cbo/dashboard').set(bearer(colleagueToken)).expect(401);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: colleague.id } })).deactivationReason).toBe('Contract ended in November');
  });
});

describe('Membership', () => {
  it('records applications, decides with reasons and never creates a login', async () => {
    const users = await prisma.user.count();
    const applied = await api().post(`/api/public/organizations/${ctx.cbo.org.id}/membership-applications`).send({
      fullName: 'Sarah Namubiru', phone: '+256 700 000000', district: 'Kampala', reason: 'I want to volunteer with children in my area.', consent: true,
    }).expect(201);
    expect(applied.body.data).toEqual({ id: expect.any(String), status: 'PENDING', submittedAt: expect.any(String) });
    await api().post(`/api/public/organizations/${ctx.cbo.org.id}/membership-applications`).send({
      fullName: 'No consent', phone: '+256 700 000001', district: 'Kampala', reason: 'I want to volunteer with children.',
    }).expect(400);
    await api().post(`/api/public/organizations/${ctx.ngos[0]!.org.id}/membership-applications`).send({
      fullName: 'Wrong org', phone: '+256 700 000002', district: 'Kampala', reason: 'Applying to an NGO is not supported.', consent: true,
    }).expect(404);
    expect(await prisma.notification.count({ where: { userId: ctx.cbo.user.id, type: 'MEMBERSHIP_APPLICATION' } })).toBe(1);

    const id = applied.body.data.id as string;
    await api().get(`/api/cbo/membership/${id}`).set(bearer(ctx.otherCbo.token)).expect(404);
    await api().patch(`/api/cbo/membership/${id}`).set(bearer(ctx.cbo.token)).send({ action: 'DEACTIVATE', reason: 'Not active' }).expect(409);
    await api().patch(`/api/cbo/membership/${id}`).set(bearer(ctx.cbo.token)).send({ action: 'DECLINE' }).expect(400);
    await api().patch(`/api/cbo/membership/${id}`).set(bearer(ctx.cbo.token)).send({ action: 'REQUEST_INFORMATION', message: 'Please share a recommendation letter.' }).expect(200);
    const approved = await api().patch(`/api/cbo/membership/${id}`).set(bearer(ctx.cbo.token)).send({ action: 'APPROVE' }).expect(200);
    expect(approved.body.data.status).toBe('APPROVED');
    expect(await prisma.user.count()).toBe(users);
    await api().patch(`/api/cbo/membership/${id}`).set(bearer(ctx.cbo.token)).send({ action: 'DEACTIVATE', reason: 'Has moved away from the area' }).expect(200);
    const detail = (await api().get(`/api/cbo/membership/${id}`).set(bearer(ctx.cbo.token)).expect(200)).body.data;
    expect(detail.history.map((h: { action: string }) => h.action)).toEqual(['membership.applied', 'membership.request_information', 'membership.approve', 'membership.deactivate']);
  });
});

describe('Community intelligence', () => {
  it('keeps needs assessments separate and only marks trends with two or more months of records', async () => {
    const created = await api().post('/api/cbo/needs-assessments').set(bearer(ctx.cbo.token)).send({
      title: 'Food insecurity in Bwaise', district: 'Kampala', subcounty: 'Kawempe', assessmentDate: '2026-11-01', category: 'FOOD',
      description: 'Households report skipping meals since the market closed.', evidenceSource: 'Focus group with 12 households',
      priority: 'CRITICAL', unmetNeeds: 'Daily meals', recommendedSupport: 'Food relief for 3 months', estimatedAffected: 120,
    }).expect(201);
    await api().post('/api/cbo/needs-assessments').set(bearer(ctx.cbo.token)).send({ title: 'Bad date', district: 'Kampala', subcounty: 'Kawempe', assessmentDate: '2099-01-01', category: 'FOOD', description: 'Households report skipping meals since the market closed.', evidenceSource: 'Visits', priority: 'LOW', unmetNeeds: 'Food', recommendedSupport: 'Food' }).expect(400);
    const list = await api().get('/api/cbo/needs-assessments').set(bearer(ctx.cbo.token)).expect(200);
    expect(list.body.disclaimer).toMatch(/not official national statistics/);
    expect(list.body.data[0].id).toBe(created.body.data.id);

    let trends = (await api().get('/api/cbo/community-trends').set(bearer(ctx.cbo.token)).expect(200)).body.data;
    expect(trends.series.needsAssessments.total).toBe(1);
    expect(trends.series.needsAssessments.enoughForTrend).toBe(false);
    await prisma.needsAssessment.create({ data: { ...created.body.data, id: undefined, assessmentDate: new Date('2026-09-15'), createdAt: undefined, updatedAt: undefined } });
    trends = (await api().get('/api/cbo/community-trends').set(bearer(ctx.cbo.token)).expect(200)).body.data;
    expect(trends.series.needsAssessments.enoughForTrend).toBe(true);
    expect(trends.breakdowns.assessmentsByCategory).toEqual([{ key: 'FOOD', count: 2 }]);
    // The other CBO sees none of it.
    expect((await api().get('/api/cbo/community-trends').set(bearer(ctx.otherCbo.token)).expect(200)).body.data.series.needsAssessments.total).toBe(0);
  });
});

describe('Compliance documents', () => {
  it('stores, submits and lets administrators review, never sending anything elsewhere', async () => {
    const file = (await upload(ctx.cbo.token, 'COMPLIANCE', 'activity-report.pdf').expect(201)).body.data.id;
    const draft = await api().post('/api/cbo/compliance').set(bearer(ctx.cbo.token)).send({
      type: 'ACTIVITY_REPORT', title: 'Quarter 3 activity report', periodStart: '2026-07-01', periodEnd: '2026-09-30', summary: 'Outreach in 4 parishes.', documentIds: [file],
    }).expect(201);
    expect(draft.body.data.status).toBe('DRAFT');
    await api().post('/api/cbo/compliance').set(bearer(ctx.cbo.token)).send({ type: 'ANNUAL_RETURN', title: 'Backwards period', periodStart: '2026-07-01', periodEnd: '2026-01-01' }).expect(400);
    const id = draft.body.data.id as string;
    // Drafts are not visible to administrators.
    await api().get(`/api/admin/compliance-reports/${id}`).set(bearer(ctx.adminToken)).expect(404);
    await api().patch(`/api/cbo/compliance/${id}`).set(bearer(ctx.cbo.token)).send({ submit: true }).expect(200);
    await api().patch(`/api/cbo/compliance/${id}`).set(bearer(ctx.cbo.token)).send({ title: 'Edited after submission' }).expect(409);
    await api().patch(`/api/admin/compliance-reports/${id}/review`).set(bearer(ctx.adminToken)).send({ status: 'CHANGES_REQUESTED' }).expect(400);
    await api().patch(`/api/admin/compliance-reports/${id}/review`).set(bearer(ctx.adminToken)).send({ status: 'CHANGES_REQUESTED', note: 'Attach the signed copy' }).expect(200);
    const detail = (await api().get(`/api/cbo/compliance/${id}`).set(bearer(ctx.cbo.token)).expect(200)).body.data;
    expect(detail.status).toBe('CHANGES_REQUESTED');
    expect(detail.notice).toMatch(/does not submit them to any government authority/);
    expect(detail.history.map((h: { action: string }) => h.action)).toEqual(['compliance.drafted', 'compliance.submitted', 'compliance.changes_requested']);
    await api().get(`/api/cbo/compliance/${id}`).set(bearer(ctx.otherCbo.token)).expect(404);
    await api().get(`/api/files/${file}`).set(bearer(ctx.otherCbo.token)).expect(404);
  });
});

describe('File uploads', () => {
  it('accepts PDF, JPG, PNG and DOCX up to 10 MB, checked from the bytes', async () => {
    await upload(ctx.cbo.token, 'SUPPORT_REQUEST').expect(201);
    await upload(ctx.cbo.token, 'SUPPORT_REQUEST', 'photo.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])).expect(201);
    await upload(ctx.cbo.token, 'SUPPORT_REQUEST', 'photo.jpg', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10])).expect(201);
    await upload(ctx.cbo.token, 'SUPPORT_REQUEST', 'run.exe', Buffer.from('MZ\x90\x00 executable')).expect(400);
    await upload(ctx.cbo.token, 'SUPPORT_REQUEST', 'report.pdf', Buffer.from('<html><script>alert(1)</script></html>')).expect(400);
    await upload(ctx.cbo.token, 'SUPPORT_REQUEST', 'renamed.png', PDF).expect(400);
    await upload(ctx.cbo.token, 'SUPPORT_REQUEST', 'big.pdf', Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)])).expect(413);
    await upload(ctx.cbo.token, 'SUPPORT_REQUEST', 'empty.pdf', Buffer.alloc(0)).expect(400);
    await upload(ctx.cbo.token, 'INTERVENTION_EVIDENCE').expect(400);
    await upload(ctx.ngos[0]!.token, 'MEMBERSHIP').expect(400);
    await api().post('/api/files?purpose=SUPPORT_REQUEST&name=a.pdf').send(PDF).expect(401);
    const outreach = await staffMember(ctx.cbo.org, 'COMMUNITY_OUTREACH_OFFICER');
    await upload(outreach, 'COMPLIANCE').expect(403);
    const own = (await upload(ctx.cbo.token, 'SUPPORT_REQUEST', '../../etc/passwd.pdf').expect(201)).body.data;
    expect(own.originalName).toBe('passwd.pdf');
    const dl = await api().get(`/api/files/${own.id}`).set(bearer(ctx.cbo.token)).expect(200);
    expect(dl.headers['content-type']).toBe('application/pdf');
    expect(dl.headers['content-disposition']).toMatch(/^attachment/);
    await api().get(`/api/files/${own.id}`).set(bearer(ctx.otherCbo.token)).expect(404);
    await api().get(`/api/files/${own.id}`).expect(401);
  });

  it('only links an organisation’s own files to its records', async () => {
    const report = await verifiedCase(ctx.adminToken, ctx.cbo);
    const theirs = (await upload(ctx.otherCbo.token, 'SUPPORT_REQUEST').expect(201)).body.data.id;
    await api().post('/api/cbo/support-requests').set(bearer(ctx.cbo.token))
      .send({ reportId: report.id, title: 'Emergency food support', description: 'Two-week food parcel for a family of five people.', urgency: 'HIGH', requiredServices: ['food'], documentIds: [theirs] })
      .expect(400);
    const mine = (await upload(ctx.cbo.token, 'SUPPORT_REQUEST').expect(201)).body.data.id;
    const req = await supportRequestFor(report.id, ctx.cbo.token, { documentIds: [mine], ngoIds: [ctx.ngos[0]!.org.id] });
    // The referred NGO can read the request's documents; an NGO not referred cannot.
    await api().get(`/api/files/${mine}`).set(bearer(ctx.ngos[0]!.token)).expect(200);
    await api().get(`/api/files/${mine}`).set(bearer(ctx.ngos[1]!.token)).expect(404);
    const detail = (await api().get(`/api/cbo/support-requests/${req.id}`).set(bearer(ctx.cbo.token)).expect(200)).body.data;
    expect(detail.files.map((f: { id: string }) => f.id)).toEqual([mine]);
  });
});

describe('CBO dashboard figures', () => {
  it('counts the CBO’s own records only', async () => {
    const empty = (await api().get('/api/cbo/dashboard').set(bearer(ctx.cbo.token)).expect(200)).body.data.stats;
    expect(empty).toMatchObject({ assignedReports: 0, openCases: 0, supportRequests: 0, pendingNgoResponses: 0, acceptedReferrals: 0, activeInterventions: 0, completedOutcomes: 0, unresolvedEscalations: 0, pendingMembership: 0 });

    const { referrals } = await dispatchedRequest();
    await api().patch(`/api/ngo/referrals/${referrals[0]!.id}/accept`).set(bearer(ctx.ngos[0]!.token)).send({}).expect(200);
    await api().post(`/api/ngo/referrals/${referrals[0]!.id}/interventions`).set(bearer(ctx.ngos[0]!.token)).send({ assistanceProvided: 'Food parcels', status: 'IN_PROGRESS', progress: 10 }).expect(201);
    await api().post(`/api/public/organizations/${ctx.cbo.org.id}/membership-applications`).send({ fullName: 'Sarah N', phone: '+256 700 000000', district: 'Kampala', reason: 'I want to volunteer with children.', consent: true }).expect(201);

    const s = (await api().get('/api/cbo/dashboard').set(bearer(ctx.cbo.token)).expect(200)).body.data;
    expect(s.stats).toMatchObject({ assignedReports: 1, openCases: 1, supportRequests: 1, pendingNgoResponses: 1, acceptedReferrals: 1, activeInterventions: 1, completedOutcomes: 0, unresolvedEscalations: 0, pendingMembership: 1 });
    expect(s.outstandingResponses).toHaveLength(1);
    const other = (await api().get('/api/cbo/dashboard').set(bearer(ctx.otherCbo.token)).expect(200)).body.data.stats;
    expect(other.supportRequests).toBe(0);
    // Staff who may not see membership get no membership figure.
    const coordinator = await staffMember(ctx.cbo.org, 'CASE_COORDINATOR');
    expect((await api().get('/api/cbo/dashboard').set(bearer(coordinator)).expect(200)).body.data.stats.pendingMembership).toBeNull();
  });
});
