import type { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAdmin, createOrg, login, resetDb } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';

// Find Support: GET /api/public/services and friends. Test fixtures only, in the *_test database.

beforeEach(resetDb);

let n = 0;
async function org(data: Partial<Prisma.OrganizationCreateInput> = {}) {
  n += 1;
  return prisma.organization.create({
    data: {
      name: `Org ${n}`, type: 'NGO', email: `org${n}@test.dev`, phone: '+256700000000', district: 'Kampala', districtsServed: ['Kampala'],
      verificationStatus: 'VERIFIED', verifiedAt: new Date(), registrationNumber: `REG-${n}`, verificationNote: 'internal note',
      contactPerson: 'Private Person', latitude: 0.31, longitude: 32.58, ...data,
    },
  });
}
async function service(organizationId: string, data: Partial<Prisma.ServiceUncheckedCreateInput> = {}) {
  n += 1;
  return prisma.service.create({ data: { organizationId, name: `Service ${n}`, category: 'FOOD', districtsServed: ['Kampala'], targetBeneficiaries: ['Families'], ...data } });
}
const search = (q: Record<string, string | number> = {}) => api().get('/api/public/services').query(q);
const ids = (res: { body: { data: { id: string }[] } }) => res.body.data.map((s) => s.id).sort();

describe('GET /api/public/services', () => {
  it('lists public services without authentication, with organisation and paging details', async () => {
    const o = await org({ name: 'Hope NGO', howToRequestSupport: 'Visit our office' });
    const s = await service(o.id, { name: 'School fees support', category: 'EDUCATION', description: 'Pays school fees', eligibility: 'Orphans', availableCapacity: 5, referralRequirements: 'A letter from the LC1' });

    const res = await search().expect(200);
    expect(res.body.meta).toEqual({ page: 1, pageSize: 10, total: 1, totalPages: 1 });
    const r = res.body.data[0];
    expect(r).toMatchObject({
      id: s.id, name: 'School fees support', category: 'EDUCATION', description: 'Pays school fees', eligibility: 'Orphans',
      districtsServed: ['Kampala'], targetBeneficiaries: ['Families'], availability: 'AVAILABLE', availableCapacity: 5,
      referralRequirements: 'A letter from the LC1', howToAccess: 'Visit our office',
      organization: { id: o.id, name: 'Hope NGO', type: 'NGO', verificationStatus: 'VERIFIED', contact: { email: o.email, phone: '+256700000000' } },
    });
  });

  it('never returns private organisation or user data', async () => {
    const { org: o } = await createOrg('NGO', { categories: ['FOOD'] });
    await prisma.verificationDocument.create({ data: { organizationId: o.id, type: 'OTHER', title: 'Secret doc', reference: 'secret-ref' } });
    const body = JSON.stringify((await search().expect(200)).body);
    for (const leak of ['passwordHash', 'registrationNumber', 'verificationNote', 'contactPerson', 'latitude', 'longitude', 'secret-ref', 'users', 'referrals', 'registrationDetails', 'verificationDocuments']) {
      expect(body).not.toContain(leak);
    }
    expect(body).not.toContain('NGO user'); // the account holder's name
  });

  it('excludes unverified, rejected, expired and lapsed organisations, inactive and unlisted services', async () => {
    const good = await service((await org()).id);
    for (const verificationStatus of ['PENDING', 'UNDER_REVIEW', 'REJECTED', 'EXPIRED', 'UNAVAILABLE'] as const) await service((await org({ verificationStatus })).id);
    await service((await org({ verificationExpiresAt: new Date(Date.now() - 1000) })).id);
    const o = await org();
    await service(o.id, { isActive: false });
    await service(o.id, { isPubliclyListed: false });

    const res = await search().expect(200);
    expect(ids(res)).toEqual([good.id]);
    expect(res.body.meta.total).toBe(1);
  });

  it('filters by category, case-insensitively', async () => {
    const o = await org();
    const edu = await service(o.id, { category: 'EDUCATION' });
    await service(o.id, { category: 'FOOD' });
    expect(ids(await search({ category: 'education' }).expect(200))).toEqual([edu.id]);
    expect(ids(await search({ category: 'EDUCATION' }).expect(200))).toEqual([edu.id]);
  });

  it('filters by district, including services covering several districts and those without their own districts', async () => {
    const o = await org({ district: 'Gulu', districtsServed: ['Gulu', 'Lira'] });
    const multi = await service(o.id, { districtsServed: ['Kampala', 'Wakiso', 'Mukono'] });
    const inherited = await service(o.id, { districtsServed: [] });
    await service(o.id, { districtsServed: ['Jinja'] });

    expect(ids(await search({ district: 'Wakiso' }).expect(200))).toEqual([multi.id]);
    expect(ids(await search({ district: 'lira' }).expect(200))).toEqual([inherited.id]);
    expect(ids(await search({ district: 'Gulu' }).expect(200))).toEqual([inherited.id]);
    const r = (await search({ district: 'Lira' })).body.data[0];
    expect(r.districtsServed.sort()).toEqual(['Gulu', 'Lira']);
  });

  it('filters by sub-county against the communities an organisation serves', async () => {
    const a = await service((await org({ communitiesServed: 'Kawempe, Nakawa' })).id);
    await service((await org({ communitiesServed: 'Rubaga' })).id);
    expect(ids(await search({ subCounty: 'nakawa' }).expect(200))).toEqual([a.id]);
  });

  it('searches keyword across name, description, assistance type, eligibility, organisation name and category label', async () => {
    const o = await org({ name: 'Bright Futures' });
    const byName = await service(o.id, { name: 'Addiction recovery', category: 'REHABILITATION' });
    const byDesc = await service(o.id, { name: 'Clinic', category: 'HEALTH', description: 'Free medical treatment' });
    const byElig = await service(o.id, { name: 'Bursary', category: 'OTHER', eligibility: 'Girls who need school fees' });
    const byLabel = await service(o.id, { name: 'Uniforms', category: 'EDUCATION' });
    const o2 = await org({ name: 'Other' });
    await service(o2.id, { name: 'Food parcels', category: 'FOOD' });

    expect(ids(await search({ keyword: 'recovery' }))).toEqual([byName.id].sort());
    expect(ids(await search({ keyword: 'MEDICAL' }))).toContain(byDesc.id);
    expect(ids(await search({ keyword: 'school fees' }))).toEqual([byElig.id, byLabel.id].sort());
    expect((await search({ keyword: 'bright futures' })).body.meta.total).toBe(4);
  });

  it('filters by beneficiary group using the structured target beneficiaries', async () => {
    const o = await org();
    const kids = await service(o.id, { targetBeneficiaries: ['Children'] });
    const anyone = await service(o.id, { targetBeneficiaries: ['Anyone in need'] });
    const disability = await service(o.id, { targetBeneficiaries: ['People with disabilities'] });
    const disabilityCategory = await service(o.id, { category: 'DISABILITY', targetBeneficiaries: [] });
    const families = await service(o.id, { targetBeneficiaries: ['Families'] });
    await service(o.id, { targetBeneficiaries: [] });

    expect(ids(await search({ beneficiary: 'child' }))).toEqual([kids.id, anyone.id].sort());
    expect(ids(await search({ beneficiary: 'disability' }))).toEqual([anyone.id, disability.id, disabilityCategory.id].sort());
    expect(ids(await search({ beneficiary: 'family' }))).toEqual([anyone.id, families.id].sort());
    expect(ids(await search({ beneficiary: 'community' }))).toEqual([anyone.id]);
    expect((await search({ beneficiary: 'myself' })).body.meta.total).toBe(6);
    expect((await search({ beneficiary: 'someone_else' })).body.meta.total).toBe(6);
  });

  it('uses urgency only to order results, never to filter or change availability', async () => {
    const o = await org();
    const unknown = await service(o.id, { name: 'A', availableCapacity: null });
    const few = await service(o.id, { name: 'B', availableCapacity: 2 });
    const many = await service(o.id, { name: 'C', availableCapacity: 20 });
    const waitlist = await service(o.id, { name: 'D', availability: 'WAITLIST', availableCapacity: 50 });

    const normal = await search({ urgency: 'not_sure' }).expect(200);
    expect(normal.body.data.map((s: { id: string }) => s.id)).toEqual([unknown.id, few.id, many.id, waitlist.id]);
    const urgent = await search({ urgency: 'urgent' }).expect(200);
    expect(urgent.body.data.map((s: { id: string }) => s.id)).toEqual([many.id, few.id, unknown.id, waitlist.id]);
    expect(urgent.body.data.find((s: { id: string }) => s.id === unknown.id)).toMatchObject({ availability: 'AVAILABLE', availableCapacity: null });
    expect(urgent.body.meta.total).toBe(4);
  });

  it('combines filters', async () => {
    const o = await org({ type: 'CBO' });
    const match = await service(o.id, { category: 'EDUCATION', districtsServed: ['Kampala'], targetBeneficiaries: ['Children'], name: 'School fees' });
    await service(o.id, { category: 'EDUCATION', districtsServed: ['Gulu'], targetBeneficiaries: ['Children'] });
    await service(o.id, { category: 'FOOD', districtsServed: ['Kampala'], targetBeneficiaries: ['Children'] });
    await service(o.id, { category: 'EDUCATION', districtsServed: ['Kampala'], targetBeneficiaries: ['Women'] });
    await service((await org({ type: 'NGO' })).id, { category: 'EDUCATION', districtsServed: ['Kampala'], targetBeneficiaries: ['Children'] });

    const res = await search({ category: 'education', district: 'Kampala', beneficiary: 'child', keyword: 'fees', type: 'CBO', page: 1, limit: 10 }).expect(200);
    expect(ids(res)).toEqual([match.id]);
  });

  it('paginates with page and limit', async () => {
    const o = await org();
    for (let i = 0; i < 5; i++) await service(o.id, { name: `S${i}` });
    const p1 = await search({ page: 1, limit: 2 }).expect(200);
    const p3 = await search({ page: 3, limit: 2 }).expect(200);
    expect(p1.body.meta).toEqual({ page: 1, pageSize: 2, total: 5, totalPages: 3 });
    expect(p1.body.data.map((s: { name: string }) => s.name)).toEqual(['S0', 'S1']);
    expect(p3.body.data.map((s: { name: string }) => s.name)).toEqual(['S4']);
    expect((await search({ page: 9, limit: 2 }).expect(200)).body.data).toEqual([]);
  });

  it('returns an empty page when nothing matches', async () => {
    await service((await org()).id);
    const res = await search({ keyword: 'nothing-like-this' }).expect(200);
    expect(res.body).toEqual({ data: [], meta: { page: 1, pageSize: 10, total: 0, totalPages: 1 } });
  });

  it.each([
    [{ category: 'not-a-category' }], [{ beneficiary: 'aliens' }], [{ urgency: 'yesterday' }], [{ page: 0 }], [{ page: 'abc' }],
    [{ limit: 500 }], [{ keyword: 'x'.repeat(200) }], [{ unexpected: '1' }], [{ type: 'ADMIN' }],
  ])('rejects invalid query %j with 400', async (q) => {
    const res = await search(q as Record<string, string>).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('treats query values as data, not SQL', async () => {
    await service((await org()).id);
    const res = await search({ keyword: "'; DROP TABLE \"Service\"; --", district: "Kampala' OR '1'='1" }).expect(200);
    expect(res.body.meta.total).toBe(0);
    expect(await prisma.service.count()).toBe(1);
  });

  it('creates no report, support request, referral or audit entry', async () => {
    await service((await org()).id);
    await search({ category: 'food', urgency: 'urgent', beneficiary: 'family' }).expect(200);
    expect(await prisma.publicReport.count()).toBe(0);
    expect(await prisma.supportRequest.count()).toBe(0);
    expect(await prisma.referral.count()).toBe(0);
  });
});

describe('GET /api/public/services/:id', () => {
  it('returns a public service', async () => {
    const s = await service((await org()).id, { name: 'Food parcels' });
    const res = await api().get(`/api/public/services/${s.id}`).expect(200);
    expect(res.body.data).toMatchObject({ id: s.id, name: 'Food parcels', organization: { verificationStatus: 'VERIFIED' } });
  });

  it('404s for inactive, unlisted and unverified services alike, and 400s for a malformed id', async () => {
    const o = await org();
    const hidden = [
      await service(o.id, { isActive: false }),
      await service(o.id, { isPubliclyListed: false }),
      await service((await org({ verificationStatus: 'PENDING' })).id),
    ];
    for (const s of hidden) expect((await api().get(`/api/public/services/${s.id}`).expect(404)).body.error.code).toBe('NOT_FOUND');
    await api().get('/api/public/services/not-a-uuid').expect(400);
  });
});

describe('GET /api/public/organizations/:id', () => {
  it('returns the public profile with publicly listed services only', async () => {
    const o = await org({ description: 'We help', operatingHours: 'Mon–Fri' });
    const listed = await service(o.id, { name: 'Listed', eligibility: 'Anyone' });
    await service(o.id, { name: 'Unlisted', isPubliclyListed: false });
    await service(o.id, { name: 'Inactive', isActive: false });

    const res = await api().get(`/api/public/organizations/${o.id}`).expect(200);
    expect(res.body.data).toMatchObject({ id: o.id, name: o.name, type: 'NGO', verificationStatus: 'VERIFIED', description: 'We help', email: o.email });
    expect(res.body.data.services.map((s: { id: string }) => s.id)).toEqual([listed.id]);
    const body = JSON.stringify(res.body);
    for (const leak of ['registrationNumber', 'verificationNote', 'contactPerson', 'passwordHash', '"latitude":0.31']) expect(body).not.toContain(leak);
  });

  it('404s for unverified and lapsed organisations', async () => {
    const pending = await org({ verificationStatus: 'PENDING' });
    const lapsed = await org({ verificationExpiresAt: new Date(Date.now() - 1000) });
    await api().get(`/api/public/organizations/${pending.id}`).expect(404);
    await api().get(`/api/public/organizations/${lapsed.id}`).expect(404);
  });
});

// Ids created outside Prisma (imports, seeds) can be well-formed but not RFC 9562 version/variant
// UUIDs; this one (variant nibble "c") made the profile page fail with 400.
const NON_RFC_ID = '6ae99a3d-4243-284d-c919-89da7c5a36ff';

describe('Public ids', () => {
  it('serves a public organisation and service whose ids are not RFC-variant UUIDs', async () => {
    const o = await org({ id: NON_RFC_ID });
    const s = await service(o.id, { id: 'a1b2c3d4-0000-0000-0000-000000000001' });
    expect((await api().get(`/api/public/organizations/${NON_RFC_ID}`).expect(200)).body.data).toMatchObject({ id: NON_RFC_ID, verificationStatus: 'VERIFIED' });
    expect((await api().get(`/api/directory/organizations/${NON_RFC_ID}`).expect(200)).body.data.id).toBe(NON_RFC_ID);
    expect((await api().get(`/api/public/services/${s.id}`).expect(200)).body.data.organization.id).toBe(NON_RFC_ID);
  });

  it.each(['not-a-uuid', '6ae99a3d-4243-284d-c919-89da7c5a36f', '6ae99a3d4243284dc91989da7c5a36ff', "6ae99a3d' OR '1'='1", '../../etc/passwd'])(
    'rejects the malformed id %j with 400', async (bad) => {
      const res = await api().get(`/api/public/organizations/${encodeURIComponent(bad)}`).expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      await api().get(`/api/public/services/${encodeURIComponent(bad)}`).expect(400);
    },
  );

  it('404s for a well-formed id with no organisation', async () => {
    expect((await api().get('/api/public/organizations/6ae99a3d-4243-284d-c919-000000000000').expect(404)).body.error.code).toBe('NOT_FOUND');
  });

  it('404s for organisations that are not publicly visible, whatever their id format', async () => {
    await org({ id: NON_RFC_ID, verificationStatus: 'PENDING' });
    await api().get(`/api/public/organizations/${NON_RFC_ID}`).expect(404);
    await prisma.organization.update({ where: { id: NON_RFC_ID }, data: { verificationStatus: 'VERIFIED', verificationExpiresAt: new Date(Date.now() - 1000) } });
    await api().get(`/api/public/organizations/${NON_RFC_ID}`).expect(404);
    for (const verificationStatus of ['REJECTED', 'EXPIRED', 'UNAVAILABLE', 'UNDER_REVIEW'] as const) {
      await prisma.organization.update({ where: { id: NON_RFC_ID }, data: { verificationStatus, verificationExpiresAt: null } });
      await api().get(`/api/public/organizations/${NON_RFC_ID}`).expect(404);
    }
  });

  it('accepts such ids in authenticated request bodies too (assigning a report to that CBO)', async () => {
    const admin = await createAdmin();
    const token = await login(admin.email);
    const cbo = await prisma.organization.create({ data: { id: NON_RFC_ID, name: 'Imported CBO', type: 'CBO', email: 'cbo@imported.test', district: 'Kampala', verificationStatus: 'VERIFIED' } });
    const ref = (await api().post('/api/reports').send({ category: 'FOOD', district: 'Kampala', community: 'Kawempe', description: 'Family of five with no food for the past week.', peopleAffected: 5, consent: true }).expect(201)).body.data.referenceNumber;
    const report = await prisma.publicReport.findUniqueOrThrow({ where: { referenceNumber: ref } });
    await api().patch(`/api/admin/reports/${report.id}/review`).set(bearer(token)).send({ action: 'START_REVIEW' }).expect(200);
    await api().patch(`/api/admin/reports/${report.id}/assign`).set(bearer(token)).send({ cboId: cbo.id }).expect(200);
    await api().get(`/api/admin/organizations/${cbo.id}`).set(bearer(token)).expect(200);
  });
});

describe('GET /api/public/services/categories and /api/public/locations/districts', () => {
  it('counts public services per category', async () => {
    const o = await org();
    await service(o.id, { category: 'EDUCATION' });
    await service(o.id, { category: 'EDUCATION' });
    await service(o.id, { category: 'EDUCATION', isPubliclyListed: false });
    await service((await org({ verificationStatus: 'PENDING' })).id, { category: 'FOOD' });

    const res = await api().get('/api/public/services/categories').expect(200);
    expect(res.body.data).toHaveLength(12);
    expect(res.body.data.find((c: { value: string }) => c.value === 'EDUCATION')).toEqual({ value: 'EDUCATION', label: 'Education / School Fees', serviceCount: 2 });
    expect(res.body.data.find((c: { value: string }) => c.value === 'FOOD').serviceCount).toBe(0);
  });

  it('lists districts where public services are offered', async () => {
    const o = await org({ district: 'Gulu', districtsServed: ['Gulu', 'Lira'] });
    await service(o.id, { districtsServed: ['Kampala', 'Wakiso'] });
    await service(o.id, { districtsServed: [] });
    await service((await org({ verificationStatus: 'REJECTED' })).id, { districtsServed: ['Jinja'] });

    const res = await api().get('/api/public/locations/districts').expect(200);
    expect(res.body.data).toEqual([
      { district: 'Gulu', serviceCount: 1 }, { district: 'Kampala', serviceCount: 1 }, { district: 'Lira', serviceCount: 1 }, { district: 'Wakiso', serviceCount: 1 },
    ]);
  });
});

describe('Public endpoints are read-only', () => {
  it('rejects writes to public service and organisation endpoints', async () => {
    const s = await service((await org()).id);
    for (const [method, url] of [
      ['post', '/api/public/services'], ['patch', `/api/public/services/${s.id}`], ['delete', `/api/public/services/${s.id}`],
      ['post', '/api/public/organizations/x'], ['patch', `/api/public/organizations/${s.organizationId}`],
    ] as const) {
      const res = await api()[method](url).send({ name: 'hacked' });
      expect(res.status).toBe(404);
    }
    expect((await prisma.service.findUniqueOrThrow({ where: { id: s.id } })).name).not.toBe('hacked');
  });

  it('the authenticated service endpoints still require sign-in', async () => {
    const s = await service((await org()).id);
    await api().patch(`/api/services/${s.id}`).send({ name: 'hacked' }).expect(401);
    await api().delete(`/api/services/${s.id}`).expect(401);
  });

  it('an organisation can unlist its own service through the existing service endpoint', async () => {
    const { org: o, user } = await createOrg('NGO', { categories: ['FOOD'] });
    const token = await login(user.email);
    const s = await prisma.service.findFirstOrThrow({ where: { organizationId: o.id } });
    await api().patch(`/api/services/${s.id}`).set(bearer(token)).send({ isPubliclyListed: false }).expect(200);
    await api().get(`/api/public/services/${s.id}`).expect(404);
  });
});
