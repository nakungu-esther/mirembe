import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAdmin, createOrg, login, PASSWORD, resetDb, supportRequestFor, verifiedCase } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';

beforeEach(resetDb);

const registration = (type: 'CBO' | 'NGO', suffix: string, extra: Record<string, unknown> = {}) => ({
  organization: {
    name: `${type} Org ${suffix}`, type, email: `info-${suffix}@org.dev`, district: 'Gulu', districtsServed: ['Gulu'],
    registrationNumber: `REG-${suffix}`, phone: '+256 700 000000', address: 'Plot 1, Gulu', description: 'Community support in Gulu district.',
    contactPerson: 'Grace Akello', ...extra,
  },
  contact: { fullName: `User ${suffix}`, email: `user-${suffix}@org.dev`, password: 'Register123', identityKind: 'NATIONAL_ID', identityNumber: `CM${suffix.toUpperCase().padEnd(12, '0').slice(0, 12)}` },
});

const cookieOf = (res: { headers: Record<string, unknown> }) =>
  (res.headers['set-cookie'] as string[]).find((c) => c.startsWith('mirembe_rt='))!.split(';')[0]!;

describe('POST /api/auth/register', () => {
  it('registers an NGO and a CBO, each with its own organisation, the matching role, and PENDING status', async () => {
    for (const type of ['NGO', 'CBO'] as const) {
      const res = await api().post('/api/auth/register').send(registration(type, type.toLowerCase())).expect(201);
      expect(res.body.data.organization.verificationStatus).toBe('PENDING');
      const user = await prisma.user.findUniqueOrThrow({ where: { email: `user-${type.toLowerCase()}@org.dev` }, include: { organization: true } });
      expect(user.role).toBe(type);
      expect(user.organization?.type).toBe(type);
      expect(user.organization?.contactPerson).toBe('Grace Akello');
      expect(user.passwordHash).toMatch(/^\$2[aby]\$/);
      expect(user.passwordHash).not.toContain('Register123');
      expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    }
    const orgs = await prisma.organization.findMany({ select: { id: true } });
    expect(new Set(orgs.map((o) => o.id)).size).toBe(2);
  });

  it('never registers an administrator and never accepts a client-supplied status', async () => {
    await api().post('/api/auth/register').send(registration('NGO', 'a', { type: 'ADMIN' })).expect(400);
    const sneaky = registration('NGO', 'b', { verificationStatus: 'VERIFIED' });
    (sneaky.contact as Record<string, unknown>).role = 'ADMIN';
    await api().post('/api/auth/register').send(sneaky).expect(201);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'user-b@org.dev' }, include: { organization: true } });
    expect(user.role).toBe('NGO');
    expect(user.organization?.verificationStatus).toBe('PENDING');
    expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(0);
  });

  it('rejects a duplicate email and invalid input, and creates nothing partially', async () => {
    await api().post('/api/auth/register').send(registration('CBO', 'dup')).expect(201);
    const again = registration('NGO', 'other');
    again.contact.email = 'user-dup@org.dev';
    const res = await api().post('/api/auth/register').send(again).expect(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(await prisma.organization.count()).toBe(1);

    const bad = await api().post('/api/auth/register').send({ ...registration('NGO', 'weak'), contact: { fullName: 'A', email: 'nope', password: 'short' } }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    const paths = (bad.body.error.details as { path: string }[]).map((d) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['contact.fullName', 'contact.email', 'contact.password']));
  });
});

describe('Organisation verification workflow', () => {
  it('pending → under review → rejected → resubmitted → verified, with operational access only once verified', async () => {
    await api().post('/api/auth/register').send(registration('NGO', 'flow')).expect(201);
    const admin = await createAdmin();
    const adminToken = await login(admin.email);

    // The new user can sign in at once, but only to the registration area.
    const loginRes = await api().post('/api/auth/login').send({ email: 'user-flow@org.dev', password: 'Register123' }).expect(200);
    expect(loginRes.body.data.user.organization.verificationStatus).toBe('PENDING');
    const token = loginRes.body.data.accessToken as string;
    expect((await api().get('/api/ngo/referrals').set(bearer(token)).expect(403)).body.error.code).toBe('ORGANIZATION_NOT_VERIFIED');
    await api().get('/api/ngo/dashboard').set(bearer(token)).expect(403);

    // It can see its status and add supporting documents.
    const v1 = await api().get('/api/organizations/me/verification').set(bearer(token)).expect(200);
    expect(v1.body.data.verificationStatus).toBe('PENDING');
    expect(v1.body.data.checklist.find((c: { key: string }) => c.key === 'documents').done).toBe(false);
    const doc = await api().post('/api/organizations/me/verification/documents').set(bearer(token))
      .send({ type: 'REGISTRATION_CERTIFICATE', title: 'NGO Bureau certificate', reference: 'INDR-123456' }).expect(201);
    await api().post('/api/organizations/me/verification/documents').set(bearer(token)).send({ type: 'PASSPORT', title: 'x', reference: 'y' }).expect(400);

    const org = await prisma.organization.findFirstOrThrow({ where: { name: 'NGO Org flow' } });
    // Organisations cannot verify themselves.
    await api().patch(`/api/admin/organizations/${org.id}/verify`).set(bearer(token)).send({ status: 'VERIFIED' }).expect(403);

    await api().patch(`/api/admin/organizations/${org.id}/verify`).set(bearer(adminToken)).send({ status: 'UNDER_REVIEW' }).expect(200);
    const detail = await api().get(`/api/admin/organizations/${org.id}`).set(bearer(adminToken)).expect(200);
    expect(detail.body.data.verificationDocuments[0].reference).toBe('INDR-123456');

    await api().patch(`/api/admin/organizations/${org.id}/verify`).set(bearer(adminToken)).send({ status: 'REJECTED' }).expect(400);
    await api().patch(`/api/admin/organizations/${org.id}/verify`).set(bearer(adminToken)).send({ status: 'REJECTED', note: 'Certificate number does not match the registry.' }).expect(200);
    const v2 = await api().get('/api/organizations/me/verification').set(bearer(token)).expect(200);
    expect(v2.body.data.verificationStatus).toBe('REJECTED');
    expect(v2.body.data.rejectionReason).toBe('Certificate number does not match the registry.');
    await api().get('/api/ngo/referrals').set(bearer(token)).expect(403);
    // Rejection does not touch the user account: verification and authentication are separate.
    expect((await prisma.user.findUniqueOrThrow({ where: { email: 'user-flow@org.dev' } })).isActive).toBe(true);

    await api().delete(`/api/organizations/me/verification/documents/${doc.body.data.id}`).set(bearer(token)).expect(204);
    await api().post('/api/organizations/me/verification/documents').set(bearer(token))
      .send({ type: 'REGISTRATION_CERTIFICATE', title: 'Corrected certificate', reference: 'INDR-654321' }).expect(201);
    await api().post('/api/organizations/me/verification/resubmit').set(bearer(token)).expect(200);
    expect((await api().get('/api/organizations/me/verification').set(bearer(token))).body.data.verificationStatus).toBe('PENDING');
    await api().post('/api/organizations/me/verification/resubmit').set(bearer(token)).expect(409);

    const { prepareApprovedEvidence } = await import('./helpers.js');
    const administrator = await prisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } });
    await prepareApprovedEvidence(org.id, administrator.id);
    await api().patch(`/api/admin/organizations/${org.id}/verify`).set(bearer(adminToken)).send({ status: 'VERIFIED', note: 'Evidence confirmed.', registerChecked: true, personChecked: true }).expect(200);
    // The same access token now works: status is read from the database on every request.
    await api().get('/api/ngo/dashboard').set(bearer(token)).expect(200);
    await api().get('/api/ngo/referrals').set(bearer(token)).expect(200);
    // Once verified, documents are locked.
    await api().post('/api/organizations/me/verification/documents').set(bearer(token)).send({ type: 'OTHER', title: 'Late doc', reference: 'ABC-1' }).expect(409);

    const actions = (await prisma.auditLog.findMany({ where: { entityId: org.id }, select: { action: true } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['organization.registered', 'organization.under_review', 'organization.rejected', 'organization.resubmitted', 'organization.verified']));
  });

  it("does not let one organisation see or delete another's verification documents", async () => {
    const a = await createOrg('NGO', { verified: false });
    const b = await createOrg('NGO', { verified: false });
    const ta = await login(a.user.email);
    const tb = await login(b.user.email);
    const doc = await api().post('/api/organizations/me/verification/documents').set(bearer(ta)).send({ type: 'OTHER', title: 'Private doc', reference: 'SECRET-1' }).expect(201);
    const mine = await api().get('/api/organizations/me/verification').set(bearer(tb)).expect(200);
    expect(JSON.stringify(mine.body)).not.toContain('SECRET-1');
    await api().delete(`/api/organizations/me/verification/documents/${doc.body.data.id}`).set(bearer(tb)).expect(404);
    expect(await prisma.verificationDocument.count()).toBe(1);
  });
});

describe('Sessions and tokens', () => {
  it('stores refresh tokens only as a keyed hash', async () => {
    const admin = await createAdmin();
    const res = await api().post('/api/auth/login').send({ email: admin.email, password: PASSWORD }).expect(200);
    const raw = cookieOf(res).split('=')[1]!;
    const stored = await prisma.refreshToken.findFirstOrThrow({ where: { userId: admin.id } });
    expect(stored.tokenHash).not.toBe(raw);
    expect(stored.tokenHash).not.toBe(crypto.createHash('sha256').update(raw).digest('hex'));
  });

  it('logout-all revokes every session of the user', async () => {
    const admin = await createAdmin();
    const s1 = await api().post('/api/auth/login').send({ email: admin.email, password: PASSWORD }).expect(200);
    const s2 = await api().post('/api/auth/login').send({ email: admin.email, password: PASSWORD }).expect(200);
    await api().post('/api/auth/logout-all').expect(401);
    const out = await api().post('/api/auth/logout-all').set(bearer(s1.body.data.accessToken)).expect(200);
    expect(out.body.data.revokedSessions).toBe(2);
    await api().post('/api/auth/refresh').set('Cookie', cookieOf(s1)).expect(401);
    await api().post('/api/auth/refresh').set('Cookie', cookieOf(s2)).expect(401);
  });

  it('rejects forged, tampered, expired and malformed access tokens', async () => {
    const admin = await createAdmin();
    const good = await login(admin.email);
    const forged = jwt.sign({}, 'x'.repeat(48), { subject: admin.id, issuer: 'mirembe-api', expiresIn: 600 });
    const expired = jwt.sign({ exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_ACCESS_SECRET!, { subject: admin.id, issuer: 'mirembe-api' });
    const [h, , s] = good.split('.');
    const tampered = `${h}.${Buffer.from(JSON.stringify({ sub: crypto.randomUUID(), iss: 'mirembe-api' })).toString('base64url')}.${s}`;
    for (const t of [forged, expired, tampered, 'not-a-jwt']) await api().get('/api/auth/me').set(bearer(t)).expect(401);
    await api().get('/api/auth/me').set({ Authorization: good }).expect(401);
    await api().get('/api/auth/me').set(bearer(good)).expect(200);
  });
});

describe('Organisation-level isolation', () => {
  it("keeps a CBO out of another CBO's cases and support requests", async () => {
    const admin = await createAdmin();
    const adminToken = await login(admin.email);
    const owner = await createOrg('CBO');
    const other = await createOrg('CBO');
    const ownerToken = await login(owner.user.email);
    const otherToken = await login(other.user.email);
    await createOrg('NGO');
    const report = await verifiedCase(adminToken, { org: owner.org, token: ownerToken });
    const request = await supportRequestFor(report.id, ownerToken);

    await api().get(`/api/cbo/reports/${report.id}`).set(bearer(otherToken)).expect(404);
    await api().get(`/api/cbo/support-requests/${request.id}`).set(bearer(otherToken)).expect(404);
    await api().get(`/api/cbo/support-requests/${request.id}/referrals`).set(bearer(otherToken)).expect(404);
    const list = await api().get('/api/cbo/support-requests').set(bearer(otherToken)).expect(200);
    expect(list.body.data).toHaveLength(0);
    // Trying to create a request from someone else's case fails too.
    await api().post('/api/cbo/support-requests').set(bearer(otherToken))
      .send({ reportId: report.id, title: 'Hijack attempt', description: 'Trying to use another CBO\'s verified case here.', urgency: 'LOW', requiredServices: ['food'] })
      .expect((r) => expect([400, 404, 409]).toContain(r.status));
  });
});
