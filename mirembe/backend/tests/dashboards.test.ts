import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAdmin, createOrg, login, PASSWORD, resetDb, supportRequestFor, verifiedCase } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { expireLapsedVerifications } from '../src/services/organization.service.js';

beforeEach(resetDb);

const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

const rehabRegistration = (suffix: string, visibility: 'EXACT' | 'APPROXIMATE' = 'EXACT') => ({
  organization: {
    name: `Hope Recovery ${suffix}`, type: 'REHABILITATION_CENTRE', email: `info-${suffix}@rehab.dev`, phone: '+256 700 111111',
    district: 'Gulu', districtsServed: ['Gulu'], address: 'Plot 9, Gulu', description: 'Residential recovery support for young people.',
    location: { latitude: 2.7746, longitude: 32.299, visibility },
    // No NGO Bureau number: rehabilitation centres register with their licence.
    registration: {
      kind: 'REHABILITATION_CENTRE', legalRegistrationNumber: `LR-${suffix}`, licenceType: 'Rehabilitation facility licence',
      licensingAuthority: 'Ministry of Health', licenceNumber: `LIC-${suffix}`, licenceExpiry: future(200),
    },
    services: [{ name: 'Residential recovery', category: 'REHABILITATION', description: 'Twelve-week residential programme.' }],
    delivery: { districtsServed: ['Gulu', 'Amuru'], operatingHours: 'Mon–Fri 8–5', availability: 'LIMITED', acceptsPublicEnquiries: true, requiresReferral: true },
  },
  contact: { fullName: `Rehab ${suffix}`, email: `user-${suffix}@rehab.dev`, phone: '+256 700 222222', password: 'Register123', identityKind: 'NATIONAL_ID', identityNumber: `CF${suffix.toUpperCase().padEnd(12, '1').slice(0, 12)}` },
});

describe('Rehabilitation centres', () => {
  it('register without an NGO Bureau number, start PENDING, and get their own workspace once verified', async () => {
    const res = await api().post('/api/auth/register').send(rehabRegistration('a')).expect(201);
    expect(res.body.data.organization.verificationStatus).toBe('PENDING');
    expect(res.body.data.organization.services).toHaveLength(1);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'user-a@rehab.dev' }, include: { organization: true } });
    expect(user.role).toBe('REHABILITATION_CENTRE');
    expect(user.phone).toBe('+256 700 222222');
    // A rehabilitation centre's map point is always a general area, whatever it chose.
    expect(user.organization?.locationVisibility).toBe('APPROXIMATE');
    expect(user.organization?.publicLatitude).not.toBe(2.7746);

    const token = (await api().post('/api/auth/login').send({ email: user.email, password: 'Register123' }).expect(200)).body.data.accessToken as string;
    expect((await api().get('/api/rehabilitation/dashboard').set(bearer(token)).expect(403)).body.error.code).toBe('ORGANIZATION_NOT_VERIFIED');

    const admin = await createAdmin();
    const adminToken = await login(admin.email);
    const { prepareApprovedEvidence } = await import('./helpers.js');
    await prepareApprovedEvidence(user.organizationId!, admin.id);
    await api().patch(`/api/admin/organizations/${user.organizationId}/verify`).set(bearer(adminToken)).send({ status: 'VERIFIED', note: 'Evidence confirmed.', registerChecked: true, personChecked: true }).expect(200);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: user.organizationId! } });
    expect(org.verificationMethod).toBe('DOCUMENT_REVIEW');
    expect(org.verificationExpiresAt?.toISOString().slice(0, 10)).toBe(future(200));

    await api().get('/api/rehabilitation/dashboard').set(bearer(token)).expect(200);
    await api().get('/api/rehabilitation/referrals').set(bearer(token)).expect(200);
    // The NGO workspace is a different role.
    await api().get('/api/ngo/dashboard').set(bearer(token)).expect(403);
  });

  it('rejects a rehabilitation registration with NGO registration details', async () => {
    const body = rehabRegistration('b');
    (body.organization as Record<string, unknown>).registration = { kind: 'NGO', ngoBureauNumber: 'X1', permitNumber: 'P1', permitExpiry: future(30) };
    await api().post('/api/auth/register').send(body).expect(400);
  });

  it('receives referrals from a CBO and sees only those addressed to its own organisation', async () => {
    const a = await createOrg('REHABILITATION_CENTRE', { categories: ['FOOD'] });
    const b = await createOrg('REHABILITATION_CENTRE', { categories: ['FOOD'] });
    const ngo = await createOrg('NGO');
    const cbo = await createOrg('CBO');
    const admin = await createAdmin();
    const cboToken = await login(cbo.user.email);
    const report = await verifiedCase(await login(admin.email), { org: cbo.org, token: cboToken });
    const request = await supportRequestFor(report.id, cboToken);

    // Rehabilitation centres appear among eligible providers and can be referred to.
    const eligible = await api().get(`/api/cbo/ngos/eligible?supportRequestId=${request.id}`).set(bearer(cboToken)).expect(200);
    expect(JSON.stringify(eligible.body)).toContain(a.org.id);
    await api().post(`/api/cbo/support-requests/${request.id}/referrals`).set(bearer(cboToken)).send({ ngoIds: [a.org.id] }).expect(201);
    const referral = await prisma.referral.findFirstOrThrow({ where: { ngoId: a.org.id } });
    const note = await prisma.notification.findFirstOrThrow({ where: { userId: a.user.id } });
    expect(note.link).toBe(`/rehabilitation/referrals/${referral.id}`);

    const [tokenA, tokenB, tokenNgo] = await Promise.all([login(a.user.email), login(b.user.email), login(ngo.user.email)]);
    await api().get(`/api/rehabilitation/referrals/${referral.id}`).set(bearer(tokenA)).expect(200);
    await api().get(`/api/rehabilitation/referrals/${referral.id}`).set(bearer(tokenB)).expect(404);
    await api().get(`/api/ngo/referrals/${referral.id}`).set(bearer(tokenNgo)).expect(404);
    expect((await api().get('/api/rehabilitation/referrals').set(bearer(tokenB)).expect(200)).body.data).toHaveLength(0);

    // Accepting starts a recovery programme (an intervention) only the centre itself can open.
    await api().patch(`/api/rehabilitation/referrals/${referral.id}/accept`).set(bearer(tokenA)).send({}).expect(200);
    const created = await api().post(`/api/rehabilitation/referrals/${referral.id}/interventions`).set(bearer(tokenA))
      .send({ assistanceProvided: 'Residential recovery programme', description: 'Twelve weeks.', startDate: new Date().toISOString() }).expect(201);
    const interventionId = created.body.data.id as string;
    await api().get(`/api/rehabilitation/interventions/${interventionId}`).set(bearer(tokenA)).expect(200);
    await api().get(`/api/rehabilitation/interventions/${interventionId}`).set(bearer(tokenB)).expect(404);
  });
});

describe('Public directory', () => {
  it('lists verified organisations only, with active services and no internal data', async () => {
    const verified = await createOrg('NGO', { name: 'Gulu Food Bank', district: 'Gulu', categories: ['FOOD'] });
    await createOrg('NGO', { name: 'Pending Food Org', verified: false, categories: ['FOOD'] });
    await prisma.service.create({ data: { organizationId: verified.org.id, name: 'Old programme', category: 'EDUCATION', isActive: false } });
    await prisma.organization.update({ where: { id: verified.org.id }, data: { verificationNote: 'internal note', registrationDetails: { kind: 'NGO', permitNumber: 'SECRET-1' } } });

    const res = await api().get('/api/directory/organizations').expect(200);
    expect(res.body.meta.total).toBe(1);
    const [card] = res.body.data;
    expect(card.name).toBe('Gulu Food Bank');
    expect(card.services.map((s: { name: string }) => s.name)).toEqual(['food service']);
    const text = JSON.stringify(res.body);
    for (const secret of ['internal note', 'SECRET-1', 'passwordHash', verified.user.email]) expect(text).not.toContain(secret);

    expect((await api().get('/api/directory/organizations?category=EDUCATION').expect(200)).body.meta.total).toBe(0);
    expect((await api().get('/api/directory/organizations?district=gulu').expect(200)).body.meta.total).toBe(1);
    expect((await api().get('/api/directory/organizations?search=bank').expect(200)).body.meta.total).toBe(1);
    expect((await api().get('/api/directory/organizations?type=CBO').expect(200)).body.meta.total).toBe(0);
    await api().get('/api/directory/organizations?category=NOT_A_CATEGORY').expect(400);
  });

  it('returns 404 alike for unknown and unverified organisations', async () => {
    const pending = await createOrg('NGO', { verified: false });
    await api().get(`/api/directory/organizations/${pending.org.id}`).expect(404);
    await api().get('/api/directory/organizations/00000000-0000-4000-8000-000000000000').expect(404);
  });

  it('never reveals the registered point or address of an approximate location', async () => {
    const res = await api().post('/api/auth/register').send(rehabRegistration('map')).expect(201);
    const id = res.body.data.organization.id as string;
    await prisma.organization.update({ where: { id }, data: { verificationStatus: 'VERIFIED', verifiedAt: new Date() } });

    const map = await api().get('/api/directory/organizations/map').expect(200);
    expect(map.body.meta).toEqual({ total: 1, withoutLocation: 0, truncated: false });
    const point = map.body.data[0].location;
    expect(point.precision).toBe('APPROXIMATE');
    expect([point.latitude, point.longitude]).not.toEqual([2.7746, 32.299]);

    const profile = await api().get(`/api/directory/organizations/${id}`).expect(200);
    expect(profile.body.data.address).toBeNull();
    expect(profile.body.data.location).toEqual(point);
    const text = JSON.stringify(profile.body);
    expect(text).not.toContain('2.7746');
    expect(text).not.toContain('LIC-map');
    expect(profile.body.data.services[0].category).toBe('REHABILITATION');

    // Repeated requests return the same stored point, so it cannot be averaged out.
    const again = await api().get('/api/directory/organizations/map').expect(200);
    expect(again.body.data[0].location).toEqual(point);
  });

  it('moves an exact location to a general area when a sensitive service is added', async () => {
    const ngo = await createOrg('NGO', { categories: ['FOOD'] });
    await prisma.organization.update({
      where: { id: ngo.org.id },
      data: { latitude: 0.3476, longitude: 32.5825, publicLatitude: 0.3476, publicLongitude: 32.5825, locationVisibility: 'EXACT' },
    });
    expect((await api().get(`/api/directory/organizations/${ngo.org.id}`).expect(200)).body.data.location.precision).toBe('EXACT');
    const token = await login(ngo.user.email);
    await api().post('/api/services').set(bearer(token)).send({ name: 'Emergency shelter', category: 'SHELTER' }).expect(201);
    const loc = (await api().get(`/api/directory/organizations/${ngo.org.id}`).expect(200)).body.data.location;
    expect(loc.precision).toBe('APPROXIMATE');
    expect(loc.latitude).not.toBe(0.3476);
  });

  it('keeps registered coordinates from other signed-in organisations', async () => {
    const res = await api().post('/api/auth/register').send(rehabRegistration('peer')).expect(201);
    const id = res.body.data.organization.id as string;
    await prisma.organization.update({ where: { id }, data: { verificationStatus: 'VERIFIED' } });
    const cbo = await createOrg('CBO');
    const token = await login(cbo.user.email);
    const seen = await api().get(`/api/organizations/${id}`).set(bearer(token)).expect(200);
    expect(seen.body.data.latitude).toBeUndefined();
    expect(seen.body.data.registrationDetails).toBeUndefined();
    expect(seen.body.data.address).toBeNull();
  });
});

describe('Verification states', () => {
  it('marks a verified organisation EXPIRED when its permit lapses, and lets it resubmit', async () => {
    const ngo = await createOrg('NGO');
    await prisma.organization.update({ where: { id: ngo.org.id }, data: { verificationExpiresAt: new Date(Date.now() - 1000) } });
    await expireLapsedVerifications();
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: ngo.org.id } })).verificationStatus).toBe('EXPIRED');

    const token = await login(ngo.user.email);
    expect((await api().get('/api/ngo/dashboard').set(bearer(token)).expect(403)).body.error.code).toBe('ORGANIZATION_NOT_VERIFIED');
    expect((await api().get('/api/directory/organizations').expect(200)).body.meta.total).toBe(0);
    const v = await api().get('/api/organizations/me/verification').set(bearer(token)).expect(200);
    expect(v.body.data.verificationStatus).toBe('EXPIRED');
  });

  it('UNAVAILABLE requires a reason, which the organisation can read', async () => {
    const cbo = await createOrg('CBO', { verified: false });
    const admin = await createAdmin();
    const adminToken = await login(admin.email);
    await api().patch(`/api/admin/organizations/${cbo.org.id}/verify`).set(bearer(adminToken)).send({ status: 'UNAVAILABLE' }).expect(400);
    await api().patch(`/api/admin/organizations/${cbo.org.id}/verify`).set(bearer(adminToken))
      .send({ status: 'UNAVAILABLE', note: 'The district registry could not be reached; we will retry next week.' }).expect(200);
    const token = await login(cbo.user.email);
    const v = await api().get('/api/organizations/me/verification').set(bearer(token)).expect(200);
    expect(v.body.data.verificationStatus).toBe('UNAVAILABLE');
    expect(v.body.data.unavailableReason).toContain('registry');
    await api().get('/api/cbo/dashboard').set(bearer(token)).expect(403);
  });
});

describe('Account settings', () => {
  it('updates the signed-in user\'s own name and phone only', async () => {
    const cbo = await createOrg('CBO');
    const token = await login(cbo.user.email);
    const res = await api().patch('/api/auth/me').set(bearer(token)).send({ fullName: 'Grace Akello', phone: '+256 701 000000', role: 'ADMIN', email: 'x@y.z' }).expect(200);
    expect(res.body.data.fullName).toBe('Grace Akello');
    expect(res.body.data.phone).toBe('+256 701 000000');
    const user = await prisma.user.findUniqueOrThrow({ where: { id: cbo.user.id } });
    expect(user.role).toBe('CBO');
    expect(user.email).toBe(cbo.user.email);
    await api().patch('/api/auth/me').send({ fullName: 'Nobody' }).expect(401);
  });

  it('changes the password after checking the current one and signs out other sessions', async () => {
    const ngo = await createOrg('NGO');
    const first = await api().post('/api/auth/login').send({ email: ngo.user.email, password: PASSWORD }).expect(200);
    const otherCookie = (first.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('mirembe_rt='))!.split(';')[0]!;
    const token = first.body.data.accessToken as string;

    const wrong = await api().post('/api/auth/change-password').set(bearer(token)).send({ currentPassword: 'wrong-password', newPassword: 'Newpass456' }).expect(400);
    expect(wrong.body.error.details[0].path).toBe('currentPassword');

    const res = await api().post('/api/auth/change-password').set(bearer(token)).send({ currentPassword: PASSWORD, newPassword: 'Newpass456' }).expect(200);
    expect(res.body.data.accessToken).toBeTruthy();
    expect((res.headers['set-cookie'] as unknown as string[]).some((c) => c.startsWith('mirembe_rt='))).toBe(true);

    // The other device's refresh token no longer works; the new password does.
    await api().post('/api/auth/refresh').set('Cookie', otherCookie).expect(401);
    await api().post('/api/auth/login').send({ email: ngo.user.email, password: PASSWORD }).expect(401);
    await api().post('/api/auth/login').send({ email: ngo.user.email, password: 'Newpass456' }).expect(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: ngo.user.id } });
    expect(user.passwordHash).not.toContain('Newpass456');
    expect(await prisma.auditLog.count({ where: { action: 'auth.password_changed', entityId: ngo.user.id } })).toBe(1);
  });
});

describe('Admin overviews', () => {
  it('reports service categories and organisations by type and status from real records', async () => {
    await createOrg('NGO', { categories: ['FOOD', 'HEALTH'] });
    await createOrg('REHABILITATION_CENTRE', { categories: ['REHABILITATION'], verified: false });
    const admin = await createAdmin();
    const token = await login(admin.email);
    const cats = (await api().get('/api/admin/service-categories').set(bearer(token)).expect(200)).body.data as { category: string; activeServices: number; verifiedOrganizations: number; organizations: number }[];
    expect(cats.find((c) => c.category === 'FOOD')).toMatchObject({ activeServices: 1, organizations: 1, verifiedOrganizations: 1 });
    expect(cats.find((c) => c.category === 'REHABILITATION')).toMatchObject({ activeServices: 1, organizations: 1, verifiedOrganizations: 0 });
    expect(cats.find((c) => c.category === 'EDUCATION')).toMatchObject({ activeServices: 0 });

    const dash = (await api().get('/api/admin/dashboard').set(bearer(token)).expect(200)).body.data;
    expect(dash.organizationsByTypeAndStatus).toEqual(expect.arrayContaining([
      { type: 'NGO', status: 'VERIFIED', count: 1 },
      { type: 'REHABILITATION_CENTRE', status: 'PENDING', count: 1 },
    ]));

    const cbo = await createOrg('CBO');
    await api().get('/api/admin/service-categories').set(bearer(await login(cbo.user.email))).expect(403);
  });
});
