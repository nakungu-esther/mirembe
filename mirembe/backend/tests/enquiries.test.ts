import type { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createOrg, login, resetDb } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';

// Find Support enquiries: contact details left with consent for the organisations matching a search.

beforeEach(resetDb);

async function provider(name: string, org: Partial<Prisma.OrganizationUpdateInput> = {}, service: Partial<Prisma.ServiceUncheckedCreateInput> = {}) {
  const c = await createOrg('NGO', { name, categories: [] });
  await prisma.organization.update({ where: { id: c.org.id }, data: org });
  const s = await prisma.service.create({ data: { organizationId: c.org.id, name: `${name} service`, category: 'EDUCATION', districtsServed: ['Kampala'], targetBeneficiaries: ['Children'], ...service } });
  return { ...c, service: s, token: await login(c.user.email) };
}
const enquiry = (extra: Record<string, unknown> = {}) => ({
  name: 'Sarah', phone: '+256 700 123456', message: 'My daughter needs school fees', consent: true, search: { category: 'education', district: 'Kampala' }, ...extra,
});

describe('POST /api/public/enquiries', () => {
  it('sends the contact details to every matching organisation that accepts enquiries, and notifies them', async () => {
    const a = await provider('Alpha');
    const b = await provider('Beta');
    await provider('Closed', { acceptsPublicEnquiries: false });
    await provider('Elsewhere', {}, { districtsServed: ['Gulu'] });
    await provider('Pending', { verificationStatus: 'PENDING' });

    const res = await api().post('/api/public/enquiries').send(enquiry()).expect(201);
    expect(res.body.data.sentTo).toBe(2);
    expect(res.body.data.organisations.map((o: { id: string }) => o.id).sort()).toEqual([a.org.id, b.org.id].sort());

    const notes = await prisma.notification.findMany({ where: { type: 'PUBLIC_ENQUIRY' } });
    expect(notes.map((n) => n.userId).sort()).toEqual([a.user.id, b.user.id].sort());
    expect(notes[0]!.link).toBe('/ngo/enquiries');
    // Not a report or a case.
    expect(await prisma.publicReport.count()).toBe(0);
    expect(await prisma.supportRequest.count()).toBe(0);
    // No contact details in the audit log.
    expect(JSON.stringify(await prisma.auditLog.findMany())).not.toContain('700 123456');
  });

  it('requires consent and a phone or email, and validates them', async () => {
    await provider('Alpha');
    for (const body of [
      enquiry({ consent: false }), enquiry({ consent: undefined }), enquiry({ phone: undefined }), enquiry({ phone: 'abc' }),
      enquiry({ phone: undefined, email: 'not-an-email' }), enquiry({ search: { category: 'nope' } }), enquiry({ extra: 1 }),
    ]) {
      expect((await api().post('/api/public/enquiries').send(body)).status).toBe(400);
    }
    await api().post('/api/public/enquiries').send(enquiry({ phone: undefined, email: 'sarah@example.org' })).expect(201);
  });

  it('stores nothing when no organisation matches', async () => {
    await provider('Alpha');
    const res = await api().post('/api/public/enquiries').send(enquiry({ search: { district: 'Gulu' } })).expect(200);
    expect(res.body.data).toEqual({ id: null, sentTo: 0, organisations: [] });
    expect(await prisma.supportEnquiry.count()).toBe(0);
  });

  it('reaches at most 25 organisations', async () => {
    for (let i = 0; i < 27; i++) await provider(`Org ${String(i).padStart(2, '0')}`);
    expect((await api().post('/api/public/enquiries').send(enquiry({ search: {} })).expect(201)).body.data.sentTo).toBe(25);
  });
});

describe('Organisation enquiry inbox', () => {
  it('shows each organisation only its own copy, with the matched services, and lets it record contact', async () => {
    const a = await provider('Alpha');
    const b = await provider('Beta');
    await api().post('/api/public/enquiries').send(enquiry()).expect(201);

    const list = await api().get('/api/organizations/me/enquiries').set(bearer(a.token)).expect(200);
    expect(list.body.data).toHaveLength(1);
    const item = list.body.data[0];
    expect(item).toMatchObject({ status: 'NEW', enquiry: { name: 'Sarah', phone: '+256 700 123456', message: 'My daughter needs school fees' }, services: [{ id: a.service.id }] });
    expect(JSON.stringify(list.body)).not.toContain(b.org.id);
    expect(list.body.meta.countsByStatus).toEqual({ NEW: 1 });

    // Beta cannot change Alpha's copy.
    await api().patch(`/api/organizations/me/enquiries/${item.id}`).set(bearer(b.token)).send({ status: 'CLOSED' }).expect(404);
    const done = await api().patch(`/api/organizations/me/enquiries/${item.id}`).set(bearer(a.token)).send({ status: 'CONTACTED', note: 'Called on Monday' }).expect(200);
    expect(done.body.data).toMatchObject({ status: 'CONTACTED', note: 'Called on Monday' });
    expect(done.body.data.respondedAt).not.toBeNull();
    expect((await api().get('/api/organizations/me/enquiries').query({ status: 'NEW' }).set(bearer(a.token))).body.data).toHaveLength(0);
  });

  it('needs a signed-in, verified organisation', async () => {
    await api().get('/api/organizations/me/enquiries').expect(401);
    const pending = await createOrg('NGO', { verified: false });
    await api().get('/api/organizations/me/enquiries').set(bearer(await login(pending.user.email))).expect(403);
  });
});
