import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAdmin, createOrg, login, resetDb } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';

beforeEach(resetDb);

const future = '2030-01-01';
const ngoRegistration = (number: string) => ({
  kind: 'NGO', ngoBureauNumber: number, permitNumber: 'PER-1', permitExpiry: future,
});

describe('trust and fraud controls', () => {
  it('rejects a duplicate NGO Bureau number, keeps the original, and records an alert', async () => {
    const first = await createOrg('NGO', { name: 'First NGO' });
    await prisma.organization.update({ where: { id: first.org.id }, data: { registrationDetails: ngoRegistration('NGO-900') } });
    const res = await api().post('/api/auth/register').send({
      organization: { name: 'Second NGO', type: 'NGO', email: 'second@org.dev', district: 'Gulu', registration: ngoRegistration('ngo-900') },
      contact: { fullName: 'Second User', email: 'second-user@org.dev', password: 'Register123', identityKind: 'NATIONAL_ID', identityNumber: 'CM900000000002' },
    }).expect(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(await prisma.organization.count()).toBe(1);
    const alert = await prisma.fraudAlert.findFirstOrThrow();
    expect(alert).toMatchObject({ organizationId: first.org.id, kind: 'DUPLICATE_REGISTRATION_NUMBER', status: 'OPEN' });
    expect(await prisma.user.findUnique({ where: { email: 'second-user@org.dev' } })).toBeNull();
  });

  it('accepts a complaint without suspending the organisation, and hides the queue from other organisations', async () => {
    const org = await createOrg('NGO', { verified: true });
    const outsider = await createOrg('CBO', { verified: true });
    const admin = await createAdmin();
    const sent = await api().post('/api/fraud-complaints').send({
      organizationId: org.org.id, organisationName: org.org.name, category: 'PAYMENT_FOR_REFERRAL',
      description: 'The organisation asked a family to pay before it would accept a referral.',
      reporterName: 'A neighbour', reporterContact: 'neighbour@example.com',
    }).expect(201);
    expect(sent.body.data.referenceNumber).toMatch(/^FRD-/);
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: org.org.id } })).verificationStatus).toBe('VERIFIED');
    await api().get('/api/admin/fraud/complaints').set(bearer(await login(outsider.user.email))).expect(403);
    const list = await api().get('/api/admin/fraud/complaints').set(bearer(await login(admin.email))).expect(200);
    expect(list.body.data[0].reporterContact).toBe('neighbour@example.com');
    await api().patch(`/api/admin/fraud/complaints/${list.body.data[0].id}`).set(bearer(await login(admin.email)))
      .send({ status: 'SUBSTANTIATED', resolution: 'The payment request was confirmed with the family.', suspend: true, suspensionReason: 'Payment was demanded for a referral.' }).expect(200);
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: org.org.id } })).verificationStatus).toBe('SUSPENDED');
  });

  it('does not suspend an organisation when a complaint is only submitted, and an organisation cannot verify itself', async () => {
    const org = await createOrg('NGO', { verified: false });
    await api().post('/api/fraud-complaints').send({
      organisationName: 'Unknown group', category: 'FAKE_ORGANISATION',
      description: 'This name is being used by someone who is not the registered organisation.',
    }).expect(201);
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: org.org.id } })).verificationStatus).toBe('PENDING');
    await api().patch(`/api/admin/organizations/${org.org.id}/verify`).set(bearer(await login(org.user.email)))
      .send({ status: 'VERIFIED', note: 'We approve ourselves.' }).expect(403);
  });

  it('flags the same verification file uploaded by two organisations and still keeps both files', async () => {
    const a = await createOrg('NGO', { verified: false });
    const b = await createOrg('CBO', { verified: false });
    const tokenA = bearer(await login(a.user.email));
    const tokenB = bearer(await login(b.user.email));
    const body = Buffer.from('%PDF-1.7\nidentical evidence\n%%EOF\n');
    await api().post('/api/organizations/me/verification/uploads').query({ name: 'evidence.pdf' }).set(tokenA).set('Content-Type', 'application/octet-stream').send(body).expect(201);
    await api().post('/api/organizations/me/verification/uploads').query({ name: 'evidence.pdf' }).set(tokenB).set('Content-Type', 'application/octet-stream').send(body).expect(201);
    expect(await prisma.storedFile.count({ where: { purpose: 'VERIFICATION_EVIDENCE' } })).toBe(2);
    expect(await prisma.fraudAlert.count({ where: { kind: 'DUPLICATE_DOCUMENT' } })).toBe(2);
  });

  it('allows a reviewer to waive URSB only for a foreign NGO, and only with the foreign certificate attached', async () => {
    const org = await createOrg('NGO', { verified: false });
    await prisma.organization.update({ where: { id: org.org.id }, data: { registrationDetails: { ...ngoRegistration('NGO-1'), origin: 'FOREIGN', countryOfIncorporation: 'Kenya', foreignRegistrationNumber: 'KE-10' } } });
    const admin = bearer(await login((await createAdmin()).email));
    const user = bearer(await login(org.user.email));
    const fileId = (await api().post('/api/organizations/me/verification/uploads').query({ name: 'certificate.pdf' }).set(user).set('Content-Type', 'application/octet-stream').send(Buffer.from('%PDF-1.7\n%%EOF\n')).expect(201)).body.data.id;
    const documentId = (await api().post('/api/organizations/me/verification/documents').set(user).send({ title: 'Foreign certificate', reference: 'KE-10', checkKind: 'URSB_REGISTRATION', fileId, type: 'REGISTRATION_CERTIFICATE' }).expect(201)).body.data.id;
    await api().post(`/api/admin/organizations/${org.org.id}/verification/checks`).set(admin).send({
      kind: 'URSB_REGISTRATION', decision: 'NOT_APPLICABLE', authority: 'Reviewer', reference: 'FOREIGN-1', reason: 'Incorporated in Kenya, so a Ugandan URSB number does not apply.',
    }).expect(400);
    await api().post(`/api/admin/organizations/${org.org.id}/verification/checks`).set(admin).send({
      kind: 'URSB_REGISTRATION', decision: 'NOT_APPLICABLE', authority: 'Reviewer', reference: 'FOREIGN-1', documentId,
      reason: 'Incorporated in Kenya, so a Ugandan URSB number does not apply.',
    }).expect(200);
    const ugandan = await createOrg('NGO', { verified: false });
    await api().post(`/api/admin/organizations/${ugandan.org.id}/verification/checks`).set(admin).send({
      kind: 'URSB_REGISTRATION', decision: 'NOT_APPLICABLE', authority: 'Reviewer', reference: 'NO', reason: 'Trying to skip URSB.',
    }).expect(400);
  });
});
