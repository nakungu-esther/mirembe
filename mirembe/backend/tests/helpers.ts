import request from 'supertest';
import bcrypt from 'bcryptjs';
import type { OrganizationType, SupportCategory } from '@prisma/client';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

export const app = createApp();
export const api = () => request(app);
export const PASSWORD = 'Testpass123';
const hash = bcrypt.hashSync(PASSWORD, 4);

/** Empties every table. Guarded so it can only ever run against a *_test database. */
export async function resetDb() {
  if (!process.env.DATABASE_URL?.includes('_test')) throw new Error('resetDb refused: not a test database');
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
}

let seq = 0;
const unique = (s: string) => `${s}-${++seq}-${Math.random().toString(36).slice(2, 7)}`;

export async function createAdmin() {
  return prisma.user.create({ data: { email: `${unique('admin')}@test.dev`, fullName: 'Test Admin', role: 'ADMIN', passwordHash: hash } });
}

export async function createOrg(
  type: OrganizationType,
  opts: { name?: string; district?: string; verified?: boolean; categories?: SupportCategory[]; capacity?: number } = {},
) {
  const org = await prisma.organization.create({
    data: {
      name: opts.name ?? unique(type),
      type,
      email: `${unique('org')}@test.dev`,
      district: opts.district ?? 'Kampala',
      districtsServed: [opts.district ?? 'Kampala'],
      availableCapacity: opts.capacity ?? 10,
      verificationStatus: opts.verified === false ? 'PENDING' : 'VERIFIED',
      services: { create: (opts.categories ?? (type === 'NGO' ? ['FOOD'] : [])).map((category) => ({ name: `${category.toLowerCase()} service`, category })) },
    },
  });
  const user = await prisma.user.create({
    data: { email: `${unique(type.toLowerCase())}@test.dev`, fullName: `${type} user`, role: type, organizationId: org.id, passwordHash: hash },
  });
  return { org, user };
}

export async function login(email: string): Promise<string> {
  const res = await api().post('/api/auth/login').send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`Login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.accessToken as string;
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export const validReport = {
  category: 'FOOD',
  district: 'Kampala',
  community: 'Kawempe',
  description: 'Family of five with no food for the past week after the father lost his job.',
  peopleAffected: 5,
};

/**
 * Drives a report through the real API up to an administrator-verified case assigned to the CBO and
 * returns what the next step needs. (CBOs never verify reports.)
 */
export async function verifiedCase(adminToken: string, cbo: { org: { id: string }; token: string }) {
  const submit = await api().post('/api/reports').send(validReport);
  const ref = submit.body.data.referenceNumber as string;
  const report = await prisma.publicReport.findUniqueOrThrow({ where: { referenceNumber: ref } });
  await api().patch(`/api/admin/reports/${report.id}/review`).set(bearer(adminToken)).send({ action: 'START_REVIEW' }).expect(200);
  await api().patch(`/api/admin/reports/${report.id}/verify`).set(bearer(adminToken)).send({ notes: 'Confirmed with the local council chairperson.' }).expect(200);
  await api().patch(`/api/admin/reports/${report.id}/assign`).set(bearer(adminToken)).send({ cboId: cbo.org.id }).expect(200);
  return report;
}

/** Records the outcome the CBO confirms for a request. */
export const outcomeBody = (status: string, extra: Record<string, unknown> = {}) => ({
  status, assistanceReceived: 'Two-week food parcel', peopleSupported: 5, description: 'Home visit confirmed the family has food.',
  remainingNeeds: status === 'SUCCESSFULLY_SUPPORTED' ? undefined : 'School fees remain unpaid', confirmed: true, ...extra,
});

export async function supportRequestFor(reportId: string, cboToken: string, extra: Record<string, unknown> = {}) {
  const res = await api()
    .post('/api/cbo/support-requests')
    .set(bearer(cboToken))
    .send({ reportId, title: 'Emergency food support', description: 'Two-week food parcel for a family of five people.', urgency: 'HIGH', requiredServices: ['food service'], ...extra })
    .expect(201);
  return res.body.data as { id: string; referenceNumber: string; status: string };
}
