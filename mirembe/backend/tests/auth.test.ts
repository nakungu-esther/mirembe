import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAdmin, createOrg, login, PASSWORD, resetDb } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';

beforeEach(resetDb);

const refreshCookie = (res: { headers: Record<string, unknown> }) => {
  const cookies = res.headers['set-cookie'] as string[] | undefined;
  const c = cookies?.find((x) => x.startsWith('mirembe_rt='));
  if (!c) throw new Error('no refresh cookie');
  return c.split(';')[0]!;
};

describe('Authentication', () => {
  it('logs in, sets an HttpOnly refresh cookie, and never returns the password hash', async () => {
    const admin = await createAdmin();
    const res = await api().post('/api/auth/login').send({ email: admin.email, password: PASSWORD }).expect(200);
    expect(res.body.data.accessToken).toBeTypeOf('string');
    expect(res.body.data.user.role).toBe('ADMIN');
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('mirembe_rt='))!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Path=\/api\/auth/);
  });

  it('stores passwords hashed', async () => {
    const admin = await createAdmin();
    expect(admin.passwordHash).not.toContain(PASSWORD);
    expect(admin.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it('rejects a wrong password with a generic message', async () => {
    const admin = await createAdmin();
    const res = await api().post('/api/auth/login').send({ email: admin.email, password: 'wrong-pass-1' }).expect(401);
    expect(res.body.error.message).toBe('Email or password is incorrect');
    await api().post('/api/auth/login').send({ email: 'nobody@test.dev', password: 'wrong-pass-1' }).expect(401);
  });

  it('returns the current user from /me and requires a token', async () => {
    const { user } = await createOrg('CBO');
    const token = await login(user.email);
    const me = await api().get('/api/auth/me').set(bearer(token)).expect(200);
    expect(me.body.data.organization.type).toBe('CBO');
    await api().get('/api/auth/me').expect(401);
    await api().get('/api/auth/me').set(bearer('garbage')).expect(401);
  });

  it('rotates refresh tokens and revokes the whole session when an old token is replayed', async () => {
    const admin = await createAdmin();
    const first = await api().post('/api/auth/login').send({ email: admin.email, password: PASSWORD });
    const c1 = refreshCookie(first);

    const second = await api().post('/api/auth/refresh').set('Cookie', c1).expect(200);
    expect(second.body.data.accessToken).toBeTypeOf('string');
    const c2 = refreshCookie(second);
    expect(c2).not.toBe(c1);

    // Replaying the rotated-out token is treated as theft: it fails and kills the newer token too.
    await api().post('/api/auth/refresh').set('Cookie', c1).expect(401);
    await api().post('/api/auth/refresh').set('Cookie', c2).expect(401);
  });

  it('logout revokes the refresh token', async () => {
    const admin = await createAdmin();
    const res = await api().post('/api/auth/login').send({ email: admin.email, password: PASSWORD });
    const cookie = refreshCookie(res);
    await api().post('/api/auth/logout').set('Cookie', cookie).expect(204);
    await api().post('/api/auth/refresh').set('Cookie', cookie).expect(401);
  });

  it('blocks deactivated users immediately, even with a valid access token', async () => {
    const admin = await createAdmin();
    const { user } = await createOrg('NGO');
    const ngoToken = await login(user.email);
    const adminToken = await login(admin.email);
    await api().patch(`/api/admin/users/${user.id}`).set(bearer(adminToken)).send({ isActive: false }).expect(200);
    await api().get('/api/auth/me').set(bearer(ngoToken)).expect(401);
    const res = await api().post('/api/auth/login').send({ email: user.email, password: PASSWORD }).expect(403);
    expect(res.body.error.code).toBe('ACCOUNT_DEACTIVATED');
    // With a wrong password the answer is the generic one, so it reveals nothing about the account.
    await api().post('/api/auth/login').send({ email: user.email, password: 'Wrong12345' }).expect(401);
  });
});

describe('Role-based access', () => {
  it('keeps each role inside its own area', async () => {
    const admin = await createAdmin();
    const cbo = await createOrg('CBO');
    const ngo = await createOrg('NGO');
    const [a, c, n] = await Promise.all([login(admin.email), login(cbo.user.email), login(ngo.user.email)]);

    await api().get('/api/admin/dashboard').set(bearer(a)).expect(200);
    await api().get('/api/admin/dashboard').set(bearer(c)).expect(403);
    await api().get('/api/admin/dashboard').set(bearer(n)).expect(403);
    await api().get('/api/cbo/dashboard').set(bearer(n)).expect(403);
    await api().get('/api/ngo/dashboard').set(bearer(c)).expect(403);
    await api().get('/api/cbo/dashboard').set(bearer(c)).expect(200);
    await api().get('/api/ngo/dashboard').set(bearer(n)).expect(200);
    await api().get('/api/admin/dashboard').expect(401);
  });

  it('does not let an unverified organisation work on cases', async () => {
    const pending = await createOrg('CBO', { verified: false });
    const token = await login(pending.user.email);
    const res = await api().get('/api/cbo/reports').set(bearer(token)).expect(403);
    expect(res.body.error.code).toBe('ORGANIZATION_NOT_VERIFIED');
    // …but it can still see and complete its own profile.
    await api().get('/api/organizations/me').set(bearer(token)).expect(200);
  });

  it('registers an organisation as PENDING with the role derived from its type', async () => {
    const res = await api()
      .post('/api/organizations/register')
      .send({
        organization: { name: 'New Hope NGO', type: 'NGO', email: 'info@newhope.dev', district: 'Gulu', districtsServed: ['Gulu'] },
        // A role sent by the client is ignored: the role always comes from the organisation type.
        contact: { fullName: 'Jane Doe', email: 'jane@newhope.dev', password: 'Secret123', role: 'ADMIN', identityKind: 'NATIONAL_ID', identityNumber: 'CM1234567890AB' },
      })
      .expect(201);
    expect(res.body.data.organization.verificationStatus).toBe('PENDING');
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'jane@newhope.dev' } });
    expect(user.role).toBe('NGO');

    await api()
      .post('/api/organizations/register')
      .send({ organization: { name: 'new hope ngo', type: 'NGO', email: 'x@y.dev', district: 'Gulu' }, contact: { fullName: 'Xavier', email: 'other@y.dev', password: 'Secret123', identityKind: 'NATIONAL_ID', identityNumber: 'CM1234567890AC' } })
      .expect(409);
  });
});
