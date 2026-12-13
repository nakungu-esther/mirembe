import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { api, bearer, createAdmin, createOrg, login } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { expireLapsedVerifications } from '../src/services/organization.service.js';
import { readUrsb, ursbManualProvider, type UrsbVerificationProvider } from '../src/services/ursbVerification.provider.js';
import type { OrganizationType } from '@prisma/client';

const mine = '/api/organizations/me/verification';
const iso = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const issue = iso(-30);
const expiry = iso(12);
const description = 'Authority confirmed the submitted record.';
const mock = (lookup: UrsbVerificationProvider['lookup']): UrsbVerificationProvider => ({ name: 'TEST_ONLY', lookup });

async function context(type: OrganizationType) {
  const account = await createOrg(type, { verified: false });
  const actor = await createAdmin();
  const user = bearer(await login(account.user.email));
  const admin = bearer(await login(actor.email));
  return { ...account, actor, admin, user, path: '/api/admin/organizations/' + account.org.id };
}

async function file(user: Record<string, string>, name = 'evidence.pdf') {
  return (await api().post(mine + '/uploads').query({ name }).set(user).set('Content-Type', 'application/octet-stream')
    .send(Buffer.from('%PDF-1.7\n%%EOF\n')).expect(201)).body.data.id as string;
}

async function document(user: Record<string, string>, checkKind: string, reference: string) {
  const fileId = await file(user);
  const res = await api().post(mine + '/documents').set(user)
    .send({ title: 'Authority evidence', reference, checkKind, fileId, type: 'OTHER' }).expect(201);
  return { id: res.body.data.id as string, fileId };
}

function authority(ctx: Awaited<ReturnType<typeof context>>, kind: string, extras: Record<string, unknown> = {}) {
  return api().post(ctx.path + '/verification/checks').set(ctx.admin)
    .send({ kind, decision: 'RECORD_FOUND', authority: 'Issuing authority', reference: 'Confirmation-' + randomUUID(),
      reason: description, registeredName: ctx.org.name, ...extras });
}

describe('URSB verification providers', () => {
  const submitted = { name: 'Example Community Association', number: 'ABC-100' };
  it('distinguishes a match, a mismatch, an absent record, a failed registry, and the manual provider', async () => {
    expect(await readUrsb(mock(async () => ({ outcome: 'RECORD_FOUND', name: submitted.name.toUpperCase(), number: 'abc-100' })), submitted)).toMatchObject({
      outcome: 'RECORD_FOUND', nameMatches: true, numberMatches: true,
    });
    expect(await readUrsb(mock(async () => ({ outcome: 'RECORD_FOUND', name: 'Another organisation', number: submitted.number })), submitted))
      .toMatchObject({ outcome: 'DETAILS_MISMATCH', nameMatches: false });
    expect(await readUrsb(mock(async () => ({ outcome: 'RECORD_NOT_FOUND' })), submitted)).toEqual({ outcome: 'RECORD_NOT_FOUND' });
    expect(await readUrsb(mock(async () => { throw new Error('registry timeout'); }), submitted)).toEqual({ outcome: 'REGISTRY_UNAVAILABLE' });
    expect(await readUrsb(ursbManualProvider, submitted)).toMatchObject({ outcome: 'MANUAL_CONFIRMATION_REQUIRED', portalUrl: expect.stringContaining('ursb.go.ug') });
    await api().post('/api/organizations/ursb-lookup').send({ name: submitted.name, registrationNumber: submitted.number }).expect(200);
  });
});

describe('Organisation authority verification', () => {
  it('requires a matching applicant-confirmed URSB record, a Bureau certificate and a current operating permit', async () => {
    const ctx = await context('NGO');
    const registration = { kind: 'NGO', ursbNumber: 'INC-100', ngoBureauNumber: 'NGO-200', permitNumber: 'PER-300', permitIssueDate: issue, permitExpiry: expiry };
    await api().patch(mine + '/registration').set(ctx.user).send({ registration }).expect(200);
    const path = ctx.path + '/verify';
    const approve = () => api().patch(path).set(ctx.admin).send({ status: 'VERIFIED', note: description, registerChecked: true, personChecked: true });
    await approve().expect(409);
    await api().post(mine + '/ursb-lookup').set(ctx.user).expect(202);
    const unavailable = await authority(ctx, 'URSB_REGISTRATION', { decision: 'REGISTRY_UNAVAILABLE' }).expect(200);
    expect(unavailable.body.data).toMatchObject({ status: 'PENDING_EXTERNAL_VERIFICATION', result: 'REGISTRY_UNAVAILABLE' });
    const mismatched = await authority(ctx, 'URSB_REGISTRATION', { registeredName: 'A different applicant', documentNumber: 'INC-100' }).expect(200);
    expect(mismatched.body.data.result).toBe('DETAILS_MISMATCH');
    await api().post(mine + '/ursb-confirmation').set(ctx.user).expect(409);
    await authority(ctx, 'URSB_REGISTRATION', { documentNumber: 'INC-100', entityType: 'Company limited by guarantee', registrationStatus: 'REGISTERED' }).expect(200);
    const cert = await document(ctx.user, 'NGO_CERTIFICATE', 'NGO-200');
    await authority(ctx, 'NGO_CERTIFICATE', { documentNumber: 'NGO-200', documentId: cert.id }).expect(409);
    await api().post(mine + '/ursb-confirmation').set(ctx.user).expect(200);
    await authority(ctx, 'NGO_CERTIFICATE', { documentNumber: 'NGO-200', documentId: cert.id }).expect(200);
    await authority(ctx, 'NGO_PERMIT', { documentNumber: 'PER-300', issueDate: issue, expiryDate: expiry }).expect(400);
    const permit = await document(ctx.user, 'NGO_PERMIT', 'PER-300');
    await authority(ctx, 'NGO_PERMIT', { documentNumber: 'PER-300', documentId: permit.id, issueDate: issue, expiryDate: expiry }).expect(200);
    await approve().expect(200);
    await api().get('/api/ngo/dashboard').set(ctx.user).expect(200);

    const history = await api().get(ctx.path + '/verification/history').set(ctx.admin).expect(200);
    expect(history.body.data.map((row: { action: string }) => row.action)).toEqual(expect.arrayContaining([
      'organization.verification_ursb_requested', 'organization.verification_authority_checked',
      'organization.verification_ursb_confirmed', 'organization.verified',
    ]));
    const publicDetail = await api().get('/api/directory/organizations/' + ctx.org.id).expect(200);
    expect(publicDetail.body.data.confirmedChecks).toContain('NGO_PERMIT');
    expect(JSON.stringify(publicDetail.body)).not.toContain(permit.fileId);

    await expireLapsedVerifications();
    await expireLapsedVerifications();
    expect(await prisma.auditLog.count({ where: { entityId: ctx.org.id, action: 'organization.expiry_reminder' } })).toBe(1);
    await expireLapsedVerifications(new Date(Date.now() + 20 * 86_400_000));
    await api().get('/api/directory/organizations/' + ctx.org.id).expect(404);
    await api().get('/api/ngo/dashboard').set(ctx.user).expect(403);
    const status = await api().get(mine).set(ctx.user).expect(200);
    expect(status.body.data.workflow.status).toBe('EXPIRED');
    expect(status.body.data.workflow.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'URSB_REGISTRATION', status: 'VERIFIED' }),
      expect.objectContaining({ kind: 'NGO_PERMIT', status: 'EXPIRED' }),
    ]));
  });

  it('checks the CBO district and Form L, requires independent district confirmation for Form L1 exemptions, and isolates files', async () => {
    const ctx = await context('CBO');
    const other = await context('CBO');
    await api().post(mine + '/ursb-lookup').set(ctx.user).expect(403);
    await api().patch(mine + '/registration').set(ctx.user).send({
      subcounty: 'Kawempe', registration: { kind: 'CBO', cboRegistrationNumber: 'DIST-100', registrationDistrict: 'Kampala', issuingAuthority: 'Issuing authority', permitNumber: 'FORM-L1-100', permitIssueDate: issue, permitExpiry: expiry },
    }).expect(200);
    const cert = await document(ctx.user, 'CBO_CERTIFICATE', 'DIST-100');
    await api().get('/api/files/' + cert.fileId).set(ctx.user).expect(200);
    await api().get('/api/files/' + cert.fileId).set(other.user).expect(404);
    await api().post(mine + '/documents').set(other.user).send({ title: 'Private file', type: 'OTHER', reference: 'DIST-100', fileId: cert.fileId }).expect(404);
    await api().get(ctx.path + '/verification/history').set(other.user).expect(403);
    await api().post(ctx.path + '/verification/checks').set(ctx.user).send({}).expect(403);
    const mismatch = await authority(ctx, 'CBO_CERTIFICATE', { documentNumber: 'DIST-100', district: 'Gulu', documentId: cert.id }).expect(200);
    expect(mismatch.body.data.result).toBe('DETAILS_MISMATCH');
    await authority(ctx, 'CBO_CERTIFICATE', { documentNumber: 'DIST-100', district: 'Kampala', documentId: cert.id }).expect(200);
    const decision = () => api().patch(ctx.path + '/verify').set(ctx.admin).send({ status: 'VERIFIED', note: 'District and certificate confirmed.', registerChecked: true, personChecked: true });
    await decision().expect(409);
    const districtPermit = await document(ctx.user, 'CBO_PERMIT', 'FORM-L1-100');
    await authority(ctx, 'CBO_PERMIT', { documentNumber: 'FORM-L1-100', district: 'Kampala', documentId: districtPermit.id, issueDate: issue, expiryDate: expiry }).expect(200);
    await decision().expect(200);
    await api().get('/api/directory/organizations/' + ctx.org.id).expect(200);
    await api().patch(ctx.path + '/verify').set(ctx.admin).send({ status: 'SUSPENDED', note: 'District requested suspension.' }).expect(200);
    await api().get('/api/directory/organizations/' + ctx.org.id).expect(404);
    await api().get('/api/cbo/dashboard').set(ctx.user).expect(403);
  });

  it('verifies a rehabilitation licence using the issuing authority and blocks an expired licence', async () => {
    const ctx = await context('REHABILITATION_CENTRE');
    const registration = { kind: 'REHABILITATION_CENTRE', legalRegistrationNumber: 'LEGAL-100', licenceType: 'Facility accreditation',
      licensingAuthority: 'Issuing authority', licenceNumber: 'LIC-200', licenceIssueDate: issue, licenceExpiry: expiry };
    await api().patch(mine + '/registration').set(ctx.user).send({ registration: { ...registration, licenceExpiry: iso(-1) } }).expect(400);
    await api().patch(mine + '/registration').set(ctx.user).send({ registration }).expect(200);
    const legal = await document(ctx.user, 'REHAB_REGISTRATION', 'LEGAL-100');
    const licence = await document(ctx.user, 'REHAB_LICENCE', 'LIC-200');
    await authority(ctx, 'REHAB_REGISTRATION', { documentNumber: 'LEGAL-100', documentId: legal.id }).expect(200);
    await authority(ctx, 'REHAB_LICENCE', { documentNumber: 'LIC-200', documentId: licence.id, issueDate: issue, expiryDate: expiry }).expect(200);
    await api().patch(ctx.path + '/verify').set(ctx.admin).send({ status: 'VERIFIED', note: description, registerChecked: true, personChecked: true }).expect(200);
    await api().get('/api/rehabilitation/dashboard').set(ctx.user).expect(200);
    await expireLapsedVerifications(new Date(Date.now() + 20 * 86_400_000));
    await api().get('/api/rehabilitation/dashboard').set(ctx.user).expect(403);
  });
});
