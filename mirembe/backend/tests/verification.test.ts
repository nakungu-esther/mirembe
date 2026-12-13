import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, bearer, createAdmin, createOrg, login, prepareApprovedEvidence, resetDb } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

// Lets a test make notification delivery fail, to check it cannot undo a committed verification.
const notifyControl = vi.hoisted(() => ({ fail: false }));
vi.mock('../src/services/notification.service.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/services/notification.service.js')>();
  return {
    ...original,
    notifyOrganization: async (...args: Parameters<typeof original.notifyOrganization>) => {
      if (notifyControl.fail) throw new Error('simulated notification failure');
      return original.notifyOrganization(...args);
    },
  };
});

beforeEach(async () => {
  notifyControl.fail = false;
  await resetDb();
});

async function pendingOrgWithUsers() {
  const { org, user } = await createOrg('NGO', { verified: false });
  const second = await prisma.user.create({ data: { email: `second-${org.id}@test.dev`, fullName: 'Second user', role: 'NGO', organizationId: org.id, passwordHash: user.passwordHash } });
  const inactive = await prisma.user.create({ data: { email: `inactive-${org.id}@test.dev`, fullName: 'Inactive user', role: 'NGO', organizationId: org.id, passwordHash: user.passwordHash, isActive: false } });
  return { org, active: [user.id, second.id], inactive: inactive.id };
}

describe('PATCH /api/admin/organizations/:id/verify', () => {
  it('verifies a pending organisation, records the decision and audit entry, and notifies each active user once', async () => {
    const admin = await createAdmin();
    const token = await login(admin.email);
    const { org, active, inactive } = await pendingOrgWithUsers();
    await prepareApprovedEvidence(org.id, admin.id);

    const res = await api().patch(`/api/admin/organizations/${org.id}/verify`).set(bearer(token)).send({ status: 'VERIFIED', note: 'Certificate matches.', registerChecked: true, personChecked: true }).expect(200);
    expect(res.body.data.verificationStatus).toBe('VERIFIED');

    const saved = await prisma.organization.findUniqueOrThrow({ where: { id: org.id } });
    expect(saved).toMatchObject({ verificationStatus: 'VERIFIED', verifiedById: admin.id, verificationMethod: 'DOCUMENT_REVIEW', verificationNote: 'Certificate matches.', rejectionReason: null });
    expect(saved.verifiedAt).toBeInstanceOf(Date);

    const audits = await prisma.auditLog.findMany({ where: { entityId: org.id, action: 'organization.verified' } });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ actorId: admin.id, metadata: { from: 'PENDING', note: 'Certificate matches.' } });

    const notes = await prisma.notification.findMany({ where: { type: 'ORGANIZATION_VERIFIED' } });
    expect(notes.map((n) => n.userId).sort()).toEqual([...active].sort());
    expect(notes.some((n) => n.userId === inactive)).toBe(false);

    // The admin detail page reads the new status.
    const detail = await api().get(`/api/admin/organizations/${org.id}`).set(bearer(token)).expect(200);
    expect(detail.body.data.verificationStatus).toBe('VERIFIED');
  });

  it('keeps the committed verification when notifying the organisation fails', async () => {
    const admin = await createAdmin();
    const token = await login(admin.email);
    const { org } = await pendingOrgWithUsers();
    await prepareApprovedEvidence(org.id, admin.id);
    notifyControl.fail = true;

    await api().patch(`/api/admin/organizations/${org.id}/verify`).set(bearer(token)).send({ status: 'VERIFIED', note: 'Evidence confirmed.', registerChecked: true, personChecked: true }).expect(200);

    expect((await prisma.organization.findUniqueOrThrow({ where: { id: org.id } })).verificationStatus).toBe('VERIFIED');
    expect(await prisma.auditLog.count({ where: { entityId: org.id, action: 'organization.verified' } })).toBe(1);
    expect(await prisma.notification.count()).toBe(0);
  });

  it('applies only one of two simultaneous decisions', async () => {
    const admin = await createAdmin();
    const token = await login(admin.email);
    const { org } = await pendingOrgWithUsers();

    await prepareApprovedEvidence(org.id, admin.id);
    const [a, b] = await Promise.all([
      api().patch(`/api/admin/organizations/${org.id}/verify`).set(bearer(token)).send({ status: 'VERIFIED', note: 'Evidence confirmed.', registerChecked: true, personChecked: true }),
      api().patch(`/api/admin/organizations/${org.id}/verify`).set(bearer(token)).send({ status: 'REJECTED', note: 'Registration number not found.' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);

    const saved = await prisma.organization.findUniqueOrThrow({ where: { id: org.id } });
    const winner = a.status === 200 ? 'VERIFIED' : 'REJECTED';
    expect(saved.verificationStatus).toBe(winner);
    expect(await prisma.auditLog.count({ where: { entityId: org.id, action: { startsWith: 'organization.' } } })).toBe(1);
  });

  it('still refuses non-admins', async () => {
    const { org } = await pendingOrgWithUsers();
    const { user } = await createOrg('CBO');
    await api().patch(`/api/admin/organizations/${org.id}/verify`).set(bearer(await login(user.email))).send({ status: 'VERIFIED' }).expect(403);
    await api().patch(`/api/admin/organizations/${org.id}/verify`).send({ status: 'VERIFIED' }).expect(401);
  });
});

describe('errorHandler and expired transactions', () => {
  it('answers P2028 with a 503 that reveals nothing about the database', () => {
    const err = new Prisma.PrismaClientKnownRequestError('Transaction API error: Transaction not found.', { code: 'P2028', clientVersion: 'test' });
    let status = 0;
    let body: unknown;
    const res = { status(c: number) { status = c; return this; }, json(b: unknown) { body = b; } };
    errorHandler(err, { path: '/api/admin/organizations/x/verify', method: 'PATCH' } as never, res as never, () => {});
    expect(status).toBe(503);
    expect(body).toEqual({ error: { code: 'SERVICE_UNAVAILABLE', message: 'The database took too long to respond and nothing was saved. Please try again.' } });
    expect(JSON.stringify(body)).not.toMatch(/Transaction|Prisma|P2028/);
  });
});
