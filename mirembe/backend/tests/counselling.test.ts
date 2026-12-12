import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAdmin, createOrg, login, resetDb, supportRequestFor, verifiedCase } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { decryptNote, encryptNote } from '../src/lib/noteCrypto.js';

beforeEach(resetDb);

const counsellor = (extra: Record<string, unknown> = {}) => ({
  fullName: 'Grace Achieng',
  email: 'grace.achieng@centre.test',
  phone: '+256 700 333444',
  qualifications: 'BA Counselling Psychology, Makerere University',
  specialisations: ['ADDICTION', 'RELAPSE_PREVENTION'],
  deliveryModes: ['IN_PERSON', 'REMOTE'],
  availabilityNote: 'Mon–Wed mornings',
  ...extra,
});

async function centre() {
  const c = await createOrg('REHABILITATION_CENTRE', { categories: ['REHABILITATION'] });
  return { ...c, token: await login(c.user.email) };
}

/** A centre with an accepted counselling referral and its intervention (the counselling case). */
async function caseFor(rehab: Awaited<ReturnType<typeof centre>>) {
  const cbo = await createOrg('CBO');
  const cboToken = await login(cbo.user.email);
  const admin = await createAdmin();
  const report = await verifiedCase(await login(admin.email), { org: cbo.org, token: cboToken });
  const request = await supportRequestFor(report.id, cboToken, { title: 'Counselling after relapse', requiredServices: ['counselling'] });
  await api().post(`/api/cbo/support-requests/${request.id}/referrals`).set(bearer(cboToken)).send({ ngoIds: [rehab.org.id] }).expect(201);
  const referral = await prisma.referral.findFirstOrThrow({ where: { ngoId: rehab.org.id } });
  await api().patch(`/api/rehabilitation/referrals/${referral.id}/accept`).set(bearer(rehab.token)).send({}).expect(200);
  const intervention = await api().post(`/api/rehabilitation/referrals/${referral.id}/interventions`).set(bearer(rehab.token))
    .send({ assistanceProvided: 'Outpatient addiction counselling', status: 'IN_PROGRESS', progress: 10 }).expect(201);
  return { caseId: intervention.body.data.id as string, cboToken, adminToken: await login(admin.email) };
}

describe('Counsellor management', () => {
  it('creates counsellors for the caller’s own centre, and records unverified credentials as unverified', async () => {
    const a = await centre();
    const b = await centre();

    const withReg = await api().post('/api/rehabilitation/counsellors').set(bearer(a.token))
      .send(counsellor({ registrationBody: 'Uganda Counselling Association', registrationNumber: 'UCA-0192' })).expect(201);
    expect(withReg.body.data.credentialStatus).toBe('UNVERIFIED');
    const without = await api().post('/api/rehabilitation/counsellors').set(bearer(a.token)).send(counsellor({ fullName: 'Peter Okot' })).expect(201);
    expect(without.body.data.credentialStatus).toBe('NOT_PROVIDED');

    // A centre cannot mark its own counsellor as verified.
    const selfVerify = await api().post('/api/rehabilitation/counsellors').set(bearer(a.token))
      .send(counsellor({ registrationBody: 'UCA', registrationNumber: 'UCA-1', credentialStatus: 'VERIFIED' })).expect(201);
    expect(selfVerify.body.data.credentialStatus).toBe('UNVERIFIED');

    // Registration body and number come together.
    await api().post('/api/rehabilitation/counsellors').set(bearer(a.token)).send(counsellor({ registrationNumber: 'X-1' })).expect(400);
    await api().post('/api/rehabilitation/counsellors').set(bearer(a.token)).send(counsellor({ specialisations: [] })).expect(400);

    expect((await api().get('/api/rehabilitation/counsellors').set(bearer(a.token)).expect(200)).body.data).toHaveLength(3);
    expect((await api().get('/api/rehabilitation/counsellors').set(bearer(b.token)).expect(200)).body.data).toHaveLength(0);
    await api().get(`/api/rehabilitation/counsellors/${withReg.body.data.id}`).set(bearer(b.token)).expect(404);
    await api().patch(`/api/rehabilitation/counsellors/${withReg.body.data.id}`).set(bearer(b.token)).send({ fullName: 'Taken over' }).expect(404);

    // Other roles have no access.
    const ngo = await createOrg('NGO');
    await api().get('/api/rehabilitation/counsellors').set(bearer(await login(ngo.user.email))).expect(403);
    await api().get('/api/rehabilitation/counsellors').expect(401);
  });

  it('deactivates instead of deleting, and hides inactive counsellors unless asked', async () => {
    const a = await centre();
    const c = (await api().post('/api/rehabilitation/counsellors').set(bearer(a.token)).send(counsellor()).expect(201)).body.data;
    await api().patch(`/api/rehabilitation/counsellors/${c.id}`).set(bearer(a.token)).send({ isActive: false }).expect(200);
    expect((await api().get('/api/rehabilitation/counsellors').set(bearer(a.token))).body.data).toHaveLength(0);
    expect((await api().get('/api/rehabilitation/counsellors?includeInactive=true').set(bearer(a.token))).body.data).toHaveLength(1);
    expect(await prisma.auditLog.count({ where: { action: 'counsellor.deactivated', entityId: c.id } })).toBe(1);
  });
});

describe('Credential verification', () => {
  it('is decided by an administrator, and editing the registration sends it back for review', async () => {
    const a = await centre();
    const admin = await createAdmin();
    const adminToken = await login(admin.email);
    const c = (await api().post('/api/rehabilitation/counsellors').set(bearer(a.token))
      .send(counsellor({ registrationBody: 'Uganda Counselling Association', registrationNumber: 'UCA-0192' })).expect(201)).body.data;
    const bare = (await api().post('/api/rehabilitation/counsellors').set(bearer(a.token)).send(counsellor({ fullName: 'No Registration' })).expect(201)).body.data;

    const queue = await api().get('/api/admin/counsellors?credentialStatus=UNVERIFIED').set(bearer(adminToken)).expect(200);
    expect(queue.body.data.map((x: { id: string }) => x.id)).toEqual([c.id]);
    // The review queue carries no contact details.
    expect(queue.body.data[0].email).toBeUndefined();

    await api().patch(`/api/admin/counsellors/${c.id}/credential`).set(bearer(a.token)).send({ status: 'VERIFIED' }).expect(403);
    await api().patch(`/api/admin/counsellors/${bare.id}/credential`).set(bearer(adminToken)).send({ status: 'VERIFIED' }).expect(409);
    await api().patch(`/api/admin/counsellors/${c.id}/credential`).set(bearer(adminToken)).send({ status: 'REJECTED' }).expect(400);
    const ok = await api().patch(`/api/admin/counsellors/${c.id}/credential`).set(bearer(adminToken)).send({ status: 'VERIFIED', note: 'Confirmed with UCA register' }).expect(200);
    expect(ok.body.data.credentialStatus).toBe('VERIFIED');

    // Unrelated edits keep the verification; a changed registration number does not.
    expect((await api().patch(`/api/rehabilitation/counsellors/${c.id}`).set(bearer(a.token)).send({ availabilityNote: 'Thursdays' }).expect(200)).body.data.credentialStatus).toBe('VERIFIED');
    const changed = await api().patch(`/api/rehabilitation/counsellors/${c.id}`).set(bearer(a.token)).send({ registrationNumber: 'UCA-9999' }).expect(200);
    expect(changed.body.data.credentialStatus).toBe('UNVERIFIED');
    expect(changed.body.data.credentialReviewedAt).toBeNull();
  });
});

describe('Counselling services in the public directory', () => {
  it('requires counselling types and delivery, and can be searched by them', async () => {
    const a = await centre();
    await api().post('/api/services').set(bearer(a.token)).send({ name: 'Family counselling', category: 'COUNSELLING' }).expect(400);
    await api().post('/api/services').set(bearer(a.token))
      .send({ name: 'Family counselling', category: 'COUNSELLING', counsellingTypes: ['FAMILY', 'GROUP'], deliveryModes: ['IN_PERSON'] }).expect(201);
    // Non-counselling services never carry counselling fields.
    const food = await api().post('/api/services').set(bearer(a.token))
      .send({ name: 'Meals', category: 'FOOD', counsellingTypes: ['FAMILY'], deliveryModes: ['REMOTE'] }).expect(201);
    expect(food.body.data.counsellingTypes).toEqual([]);
    await api().post('/api/rehabilitation/counsellors').set(bearer(a.token)).send(counsellor()).expect(201);

    const family = await api().get('/api/directory/organizations?counsellingType=FAMILY').expect(200);
    expect(family.body.data.map((o: { id: string }) => o.id)).toEqual([a.org.id]);
    expect((await api().get('/api/directory/organizations?counsellingType=TRAUMA').expect(200)).body.data).toHaveLength(0);
    expect((await api().get('/api/directory/organizations?counsellingType=FAMILY&delivery=REMOTE').expect(200)).body.data).toHaveLength(0);
    expect((await api().get('/api/directory/organizations?delivery=IN_PERSON&district=Kampala').expect(200)).body.data).toHaveLength(1);

    // Counsellors are never published.
    const profile = await api().get(`/api/directory/organizations/${a.org.id}`).expect(200);
    expect(JSON.stringify(profile.body)).not.toContain('grace.achieng@centre.test');
    expect(JSON.stringify(profile.body)).not.toContain('Grace Achieng');
    expect(profile.body.data.services.find((s: { category: string }) => s.category === 'COUNSELLING').counsellingTypes).toEqual(['FAMILY', 'GROUP']);
  });
});

describe('Counselling cases, sessions and confidential notes', () => {
  it('assigns a counsellor, schedules and completes sessions, and keeps notes encrypted and audited', async () => {
    const a = await centre();
    const b = await centre();
    const { caseId, cboToken } = await caseFor(a);
    const c = (await api().post('/api/rehabilitation/counsellors').set(bearer(a.token)).send(counsellor()).expect(201)).body.data;
    const inactive = (await api().post('/api/rehabilitation/counsellors').set(bearer(a.token)).send(counsellor({ fullName: 'Left Centre' })).expect(201)).body.data;
    await api().patch(`/api/rehabilitation/counsellors/${inactive.id}`).set(bearer(a.token)).send({ isActive: false }).expect(200);
    const otherCentres = (await api().post('/api/rehabilitation/counsellors').set(bearer(b.token)).send(counsellor()).expect(201)).body.data;

    expect((await api().get('/api/rehabilitation/counselling/cases?unassigned=true').set(bearer(a.token)).expect(200)).body.data).toHaveLength(1);
    // A session needs a counsellor.
    await api().post(`/api/rehabilitation/counselling/cases/${caseId}/sessions`).set(bearer(a.token))
      .send({ type: 'ADDICTION', deliveryMode: 'IN_PERSON', scheduledAt: new Date().toISOString() }).expect(400);
    await api().patch(`/api/rehabilitation/counselling/cases/${caseId}/counsellor`).set(bearer(a.token)).send({ counsellorId: inactive.id }).expect(409);
    await api().patch(`/api/rehabilitation/counselling/cases/${caseId}/counsellor`).set(bearer(a.token)).send({ counsellorId: otherCentres.id }).expect(404);
    await api().patch(`/api/rehabilitation/counselling/cases/${caseId}/counsellor`).set(bearer(a.token)).send({ counsellorId: c.id }).expect(200);

    const first = await api().post(`/api/rehabilitation/counselling/cases/${caseId}/sessions`).set(bearer(a.token))
      .send({ type: 'ADDICTION', deliveryMode: 'IN_PERSON', scheduledAt: new Date(Date.now() - 3_600_000).toISOString(), durationMinutes: 50 }).expect(201);
    expect(first.body.data.counsellor.id).toBe(c.id);
    const nextWeek = new Date(Date.now() + 7 * 86_400_000).toISOString();
    await api().post(`/api/rehabilitation/counselling/cases/${caseId}/sessions`).set(bearer(a.token))
      .send({ type: 'RELAPSE_PREVENTION', deliveryMode: 'REMOTE', scheduledAt: nextWeek, isFollowUp: true }).expect(201);

    const sessionId = first.body.data.id as string;
    const done = await api().patch(`/api/rehabilitation/counselling/sessions/${sessionId}`).set(bearer(a.token)).send({ status: 'COMPLETED' }).expect(200);
    expect(done.body.data.completedAt).not.toBeNull();
    await api().patch(`/api/rehabilitation/counselling/sessions/${sessionId}`).set(bearer(a.token)).send({ status: 'SCHEDULED' }).expect(409);

    // Notes: encrypted at rest, readable by the centre, every read audited.
    const secret = 'Client disclosed relapse triggers at home; agreed coping plan.';
    await api().post(`/api/rehabilitation/counselling/sessions/${sessionId}/notes`).set(bearer(a.token)).send({ body: secret }).expect(201);
    const stored = await prisma.counsellingNote.findFirstOrThrow({ where: { sessionId } });
    expect(stored.encryptedBody.startsWith('v1:')).toBe(true);
    expect(stored.encryptedBody).not.toContain('relapse');
    const notes = await api().get(`/api/rehabilitation/counselling/sessions/${sessionId}/notes`).set(bearer(a.token)).expect(200);
    expect(notes.headers['cache-control']).toBe('no-store');
    expect(notes.body.data[0].body).toBe(secret);
    expect(await prisma.auditLog.count({ where: { action: 'counselling.notes_viewed', entityId: sessionId } })).toBe(1);
    const logs = await prisma.auditLog.findMany({ where: { entityId: sessionId } });
    expect(JSON.stringify(logs)).not.toContain('relapse triggers');

    // Session lists and the case view never include note bodies.
    const detail = await api().get(`/api/rehabilitation/counselling/cases/${caseId}`).set(bearer(a.token)).expect(200);
    expect(detail.body.data.sessions).toHaveLength(2);
    expect(detail.body.data.sessions.find((s: { id: string }) => s.id === sessionId).noteCount).toBe(1);
    expect(JSON.stringify(detail.body)).not.toContain(secret);
    expect(detail.body.data.counselling).toMatchObject({ counsellorAssigned: true, sessionsCompleted: 1, sessionsScheduled: 1, followUpsScheduled: 1 });

    // Another centre reaches nothing.
    await api().get(`/api/rehabilitation/counselling/cases/${caseId}`).set(bearer(b.token)).expect(404);
    await api().get(`/api/rehabilitation/counselling/sessions/${sessionId}/notes`).set(bearer(b.token)).expect(404);
    await api().post(`/api/rehabilitation/counselling/sessions/${sessionId}/notes`).set(bearer(b.token)).send({ body: 'Injected note' }).expect(404);

    // The CBO sees progress (counts and dates), not notes and not who the counsellor is.
    const cboView = await api().get('/api/cbo/interventions').set(bearer(cboToken)).expect(200);
    const item = cboView.body.data[0];
    expect(item.counselling).toMatchObject({ counsellorAssigned: true, sessionsCompleted: 1, sessionsScheduled: 1 });
    expect(item.counselling.nextSessionAt).not.toBeNull();
    const text = JSON.stringify(cboView.body);
    expect(text).not.toContain(secret);
    expect(text).not.toContain('Grace Achieng');
    expect(item.counsellorId).toBeUndefined();
    expect(item.sessions).toBeUndefined();
  });

  it('filters the referral inbox to counselling referrals', async () => {
    const a = await centre();
    await caseFor(a);
    expect((await api().get('/api/rehabilitation/referrals?category=FOOD').set(bearer(a.token)).expect(200)).body.data).toHaveLength(1);
    expect((await api().get('/api/rehabilitation/referrals?category=COUNSELLING').set(bearer(a.token)).expect(200)).body.data).toHaveLength(0);
  });
});

describe('Note encryption', () => {
  it('round-trips, uses a fresh IV each time, and rejects tampering', () => {
    const a = encryptNote('confidential');
    const b = encryptNote('confidential');
    expect(a).not.toBe(b);
    expect(decryptNote(a)).toBe('confidential');
    const parts = a.split(':');
    const body = Buffer.from(parts[3]!, 'base64');
    body[0] = body[0]! ^ 1;
    expect(() => decryptNote([parts[0], parts[1], parts[2], body.toString('base64')].join(':'))).toThrow();
  });
});
