import { beforeEach, describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import { api, bearer, createOrg, resetDb } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { seedSuperAdmin } from '../prisma/seedAdmin.js';

beforeEach(resetDb);

const env = { SUPER_ADMIN_EMAIL: 'Root@Example.org', SUPER_ADMIN_PASSWORD: 'Initial-pass-2026', BCRYPT_ROUNDS: '4' };

describe('Super Admin seed', () => {
  it('creates exactly one active administrator with a bcrypt hash, and nothing else', async () => {
    expect(await seedSuperAdmin(prisma, env)).toEqual({ status: 'created', email: 'root@example.org' });
    const users = await prisma.user.findMany();
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({ email: 'root@example.org', role: 'ADMIN', isActive: true, organizationId: null });
    expect(users[0]!.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(users[0]!.passwordHash).not.toContain('Initial-pass-2026');
    expect(await bcrypt.compare('Initial-pass-2026', users[0]!.passwordHash)).toBe(true);
    // The seed does not create organisations or cases.
    const counts = await Promise.all([
      prisma.organization.count(), prisma.publicReport.count(), prisma.supportRequest.count(), prisma.referral.count(),
      prisma.intervention.count(), prisma.service.count(), prisma.notification.count(),
    ]);
    expect(counts).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it('is idempotent and never overwrites the existing password', async () => {
    await seedSuperAdmin(prisma, env);
    const before = await prisma.user.findUniqueOrThrow({ where: { email: 'root@example.org' } });
    expect(await seedSuperAdmin(prisma, { ...env, SUPER_ADMIN_PASSWORD: 'Different-pass-99' })).toEqual({ status: 'exists', email: 'root@example.org' });
    await Promise.all([seedSuperAdmin(prisma, env), seedSuperAdmin(prisma, env)]);
    expect(await prisma.user.count()).toBe(1);
    const after = await prisma.user.findUniqueOrThrow({ where: { email: 'root@example.org' } });
    expect(after.passwordHash).toBe(before.passwordHash);
  });

  it('refuses to run without both variables or with a weak password, changing nothing', async () => {
    await expect(seedSuperAdmin(prisma, { SUPER_ADMIN_PASSWORD: 'Initial-pass-2026' })).rejects.toThrow('SUPER_ADMIN_EMAIL');
    await expect(seedSuperAdmin(prisma, { SUPER_ADMIN_EMAIL: 'a@b.org' })).rejects.toThrow('SUPER_ADMIN_PASSWORD');
    await expect(seedSuperAdmin(prisma, {})).rejects.toThrow('SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD');
    await expect(seedSuperAdmin(prisma, { ...env, SUPER_ADMIN_PASSWORD: 'short1' })).rejects.toThrow('8 to 128');
    await expect(seedSuperAdmin(prisma, { ...env, SUPER_ADMIN_EMAIL: 'not-an-email' })).rejects.toThrow('valid email');
    expect(await prisma.user.count()).toBe(0);
  });

  it('never turns an organisation account into an administrator', async () => {
    const ngo = await createOrg('NGO');
    await expect(seedSuperAdmin(prisma, { ...env, SUPER_ADMIN_EMAIL: ngo.user.email })).rejects.toThrow('already belongs to a NGO account');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: ngo.user.id } })).role).toBe('NGO');
  });

  it('the seeded administrator signs in and reaches admin routes; empty platform shows zeros', async () => {
    await seedSuperAdmin(prisma, env);
    const login = await api().post('/api/auth/login').send({ email: 'root@example.org', password: 'Initial-pass-2026' }).expect(200);
    expect(login.body.data.user.role).toBe('ADMIN');
    expect(JSON.stringify(login.body)).not.toContain('passwordHash');
    const token = login.body.data.accessToken as string;
    const dash = await api().get('/api/admin/dashboard').set(bearer(token)).expect(200);
    expect(dash.body.data.stats).toEqual({
      totalReports: 0, awaitingReview: 0, assignedReports: 0, verifiedOrganizations: 0, pendingOrganizations: 0,
      activeRequests: 0, unresolvedRequests: 0, escalatedRequests: 0, resolvedRequests: 0,
    });
    expect(dash.body.data.organizationsByTypeAndStatus).toEqual([]);
    for (const path of ['/api/admin/organizations', '/api/admin/reports', '/api/admin/support-requests', '/api/admin/audit-logs', '/api/admin/service-categories', '/api/admin/analytics']) {
      await api().get(path).set(bearer(token)).expect(200);
    }
    // Other roles' areas stay closed to the administrator, and anonymous callers are refused.
    await api().get('/api/ngo/dashboard').set(bearer(token)).expect(403);
    await api().get('/api/admin/dashboard').expect(401);
  });
});
