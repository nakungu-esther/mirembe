import { Prisma, type Organization, type OrganizationType, type VerificationCheckKind, type VerificationCheckStatus } from '@prisma/client';
import type { z } from 'zod';
import { prisma, type Db } from '../lib/prisma.js';
import { badRequest, forbidden, invalidState, notFound } from '../utils/errors.js';
import { links } from '../utils/links.js';
import { audit } from './audit.service.js';
import { notifyAdmins, notifyOrganization } from './notification.service.js';
import { readUrsb, registrationKey, sameName, ursbManualProvider, NGO_BUREAU_REGISTER_URL, URSB_SEARCH_URL } from './ursbVerification.provider.js';
import { raiseAlert } from './trust.service.js';
import type { AuthUser, OrgUser } from '../types/auth.js';
import type { authorityDecisionBody } from '../validators/verification.validators.js';
import type { registrationDetails } from '../validators/organization.validators.js';

type Registration = z.infer<typeof registrationDetails>;
export const CHECKS: Record<OrganizationType, VerificationCheckKind[]> = {
  NGO: ['URSB_REGISTRATION', 'NGO_CERTIFICATE', 'NGO_PERMIT'],
  CBO: ['CBO_CERTIFICATE', 'CBO_PERMIT'],
  REHABILITATION_CENTRE: ['REHAB_REGISTRATION', 'REHAB_LICENCE'],
};
const PROVIDERS: Record<VerificationCheckKind, string> = {
  URSB_REGISTRATION: 'URSB_MANUAL', NGO_CERTIFICATE: 'NGO_BUREAU_MANUAL', NGO_PERMIT: 'NGO_BUREAU_MANUAL',
  CBO_CERTIFICATE: 'DISTRICT_AUTHORITY_MANUAL', CBO_PERMIT: 'DISTRICT_AUTHORITY_MANUAL',
  REHAB_REGISTRATION: 'LEGAL_AUTHORITY_MANUAL', REHAB_LICENCE: 'LICENSING_AUTHORITY_MANUAL',
};
const PERMITS = new Set<VerificationCheckKind>(['NGO_PERMIT', 'CBO_PERMIT', 'REHAB_LICENCE']);
const registrationValues = (registration: unknown) => (registration && typeof registration === 'object' ? registration : {}) as Record<string, unknown>;
const str = (row: Record<string, unknown>, key: string) => typeof row[key] === 'string' ? row[key] as string : undefined;
export const endOfUgandaDay = (value: string) => new Date(value + 'T23:59:59.999+03:00');

export function submitted(org: Pick<Organization, 'name' | 'registrationDetails' | 'registrationNumber' | 'type'>, kind: VerificationCheckKind) {
  const r = registrationValues(org.registrationDetails);
  const numberKey: Record<VerificationCheckKind, string> = {
    URSB_REGISTRATION: 'ursbNumber', NGO_CERTIFICATE: 'ngoBureauNumber', NGO_PERMIT: 'permitNumber',
    CBO_CERTIFICATE: 'cboRegistrationNumber', CBO_PERMIT: 'permitNumber',
    REHAB_REGISTRATION: 'legalRegistrationNumber', REHAB_LICENCE: 'licenceNumber',
  };
  const permit = PERMITS.has(kind);
  const rehab = kind === 'REHAB_LICENCE';
  const cbo = kind === 'CBO_CERTIFICATE' || kind === 'CBO_PERMIT';
  const certificate = kind === 'NGO_CERTIFICATE' || kind === 'CBO_CERTIFICATE';
  const registrationNumber = str(r, numberKey[kind]);
  const certificateNumber = certificate ? str(r, 'certificateNumber') : undefined;
  return {
    name: org.name,
    number: certificateNumber ?? registrationNumber ?? (kind === 'CBO_CERTIFICATE' || kind === 'REHAB_REGISTRATION' ? org.registrationNumber ?? undefined : undefined),
    linkedRegistrationNumber: certificateNumber && registrationNumber && registrationKey(certificateNumber) !== registrationKey(registrationNumber) ? registrationNumber : undefined,
    district: cbo ? str(r, 'registrationDistrict') : undefined,
    issueDate: permit ? str(r, rehab ? 'licenceIssueDate' : 'permitIssueDate') : str(r, 'certificateIssueDate'),
    expiryDate: permit ? str(r, rehab ? 'licenceExpiry' : 'permitExpiry') : undefined,
    authority: str(r, rehab ? 'licensingAuthority' : 'issuingAuthority'),
    entityType: kind === 'URSB_REGISTRATION' ? str(r, 'legalEntityType') : undefined,
  };
}

export async function lockVerification(db: Db, organizationId: string) {
  await db.$queryRaw`SELECT id FROM "Organization" WHERE id = ${organizationId} FOR UPDATE`;
}

export async function requireEvidenceForApproval(db: Db, organizationId: string) {
  const org = await db.organization.findUniqueOrThrow({ where: { id: organizationId },
    select: { type: true, verificationChecks: { include: { evidenceDocument: { select: { withdrawnAt: true, fileId: true } } } } } });
  const now = new Date();
  const checks = CHECKS[org.type].map((kind) => org.verificationChecks.find((check) => check.kind === kind));
  for (const check of checks) {
    const fileOk = !!check?.evidenceDocument?.fileId && !check.evidenceDocument.withdrawnAt;
    const ursbWaived = check?.kind === 'URSB_REGISTRATION' && check.result === 'NOT_APPLICABLE';
    if (!check || check.status !== 'VERIFIED' ||
      (check.kind === 'URSB_REGISTRATION' && !check.applicantConfirmedAt && !ursbWaived) ||
      (ursbWaived && !fileOk) ||
      (check.kind !== 'URSB_REGISTRATION' && check.result !== 'NOT_APPLICABLE' && !fileOk) ||
      (check.expiresAt && check.expiresAt < now)) {
      throw invalidState('Complete each required check with current evidence before approving this organisation.');
    }
  }
  return checks.flatMap((check) => check?.expiresAt ? [check.expiresAt] : []).sort((a, b) => +a - +b)[0] ?? null;
}

export async function getVerificationWorkflow(organizationId: string, admin = false) {
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { id: true, name: true, type: true, subcounty: true, registrationDetails: true, registrationNumber: true,
      verificationStatus: true, verificationExpiresAt: true, verificationChecks: true,
      verificationDocuments: { where: { withdrawnAt: null }, select: {
        id: true, type: true, title: true, checkKind: true, reference: true, extraction: true, createdAt: true,
        file: { select: { id: true, originalName: true, mimeType: true, sizeBytes: true } },
      }, orderBy: { createdAt: 'desc' } },
    },
  });
  if (!org) throw notFound('Organisation');
  const checks = CHECKS[org.type].map((kind) => {
    const check = org.verificationChecks.find((item) => item.kind === kind);
    const documents = org.verificationDocuments.some((doc) => doc.checkKind === kind && doc.file);
    const foreignWithoutUrsb = kind === 'URSB_REGISTRATION' && str(registrationValues(org.registrationDetails), 'origin') === 'FOREIGN' && !submitted(org, kind).number;
    const status: VerificationCheckStatus = check?.expiresAt && check.expiresAt < new Date() ? 'EXPIRED' :
      check?.status ?? (kind === 'URSB_REGISTRATION' ? (foreignWithoutUrsb ? 'PENDING_AUTHORITY_CONFIRMATION' : submitted(org, kind).number ? 'PENDING_EXTERNAL_VERIFICATION' : 'NOT_STARTED') :
        documents ? 'PENDING_AUTHORITY_CONFIRMATION' : 'PENDING_DOCUMENTS');
    return { kind, status, provider: PROVIDERS[kind], submitted: submitted(org, kind), result: check?.result,
      observed: kind === 'URSB_REGISTRATION' || admin ? check?.observed : undefined,
      reviewedAt: check?.reviewedAt, expiresAt: check?.expiresAt, applicantConfirmedAt: check?.applicantConfirmedAt,
      reason: check?.reason, ...(admin && { authorityReference: check?.authorityReference, reviewerId: check?.reviewerId }) };
  });
  const status: VerificationCheckStatus = org.verificationStatus === 'SUSPENDED' ? 'SUSPENDED' :
    org.verificationStatus === 'EXPIRED' || (org.verificationExpiresAt && org.verificationExpiresAt < new Date()) ? 'EXPIRED' :
    org.verificationStatus === 'VERIFIED' ? 'VERIFIED' : org.verificationStatus === 'REJECTED' ? 'VERIFICATION_FAILED' :
    checks.some((item) => item.status === 'REQUIRES_REVIEW' || item.status === 'VERIFICATION_FAILED') ? 'REQUIRES_REVIEW' :
    checks.some((item) => item.status === 'PENDING_DOCUMENTS') ? 'PENDING_DOCUMENTS' :
    checks.some((item) => item.status === 'PENDING_EXTERNAL_VERIFICATION' || item.status === 'PENDING_AUTHORITY_CONFIRMATION') ?
      (checks.some((item) => item.kind === 'URSB_REGISTRATION' && item.status === 'PENDING_EXTERNAL_VERIFICATION') ?
        'PENDING_EXTERNAL_VERIFICATION' : 'PENDING_AUTHORITY_CONFIRMATION') :
      checks.every((item) => item.status === 'VERIFIED') ? 'PENDING_AUTHORITY_CONFIRMATION' : 'NOT_STARTED';
  return { status, checks, registration: org.registrationDetails, subcounty: org.subcounty, documents: org.verificationDocuments,
    legacyApproval: org.verificationStatus === 'VERIFIED' && org.verificationChecks.length === 0,
    portalUrl: org.type === 'NGO' ? URSB_SEARCH_URL : undefined,
    ngoBureauUrl: org.type === 'NGO' ? NGO_BUREAU_REGISTER_URL : undefined };
}

export async function recordLookup(db: Db, organizationId: string, actorId: string, number: string, name: string) {
  const result = await readUrsb(ursbManualProvider, { number, name });
  // The default provider issues a reviewer task. No applicant details are sent to URSB.
  const existing = await db.organizationVerificationCheck.findUnique({
    where: { organizationId_kind: { organizationId, kind: 'URSB_REGISTRATION' } },
  });
  if (!existing || !existing.reviewedAt) {
    const state = { provider: ursbManualProvider.name, status: 'PENDING_EXTERNAL_VERIFICATION' as const, result: result.outcome };
    await db.organizationVerificationCheck.upsert({ where: { organizationId_kind: { organizationId, kind: 'URSB_REGISTRATION' } },
      create: { organizationId, kind: 'URSB_REGISTRATION', ...state }, update: state });
  }
  await audit(db, { actorId, action: 'organization.verification_ursb_requested', entityType: 'Organization', entityId: organizationId,
    metadata: { provider: ursbManualProvider.name, result: result.outcome } });
  return result;
}

export async function requestUrsb(user: OrgUser) {
  return prisma.$transaction(async (tx) => {
    await lockVerification(tx, user.organizationId);
    const org = await tx.organization.findUniqueOrThrow({ where: { id: user.organizationId } });
    if (org.type !== 'NGO' || ['VERIFIED', 'SUSPENDED'].includes(org.verificationStatus)) throw invalidState('An open NGO verification is required.');
    const input = submitted(org, 'URSB_REGISTRATION');
    if (!input.number) throw badRequest('Save the URSB registration number first.');
    return recordLookup(tx, org.id, user.id, input.number, input.name);
  });
}

export async function confirmUrsb(user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    await lockVerification(tx, user.organizationId);
    const check = await tx.organizationVerificationCheck.findFirst({ where: { organizationId: user.organizationId, kind: 'URSB_REGISTRATION' } });
    if (!check || check.result !== 'RECORD_FOUND' || check.status !== 'PENDING_AUTHORITY_CONFIRMATION') throw invalidState('There is no matching registry result to confirm.');
    const org = await tx.organization.findUniqueOrThrow({ where: { id: user.organizationId } });
    if (org.verificationStatus === 'SUSPENDED') throw invalidState('Verification is suspended.');
    await tx.organizationVerificationCheck.update({ where: { id: check.id }, data: { applicantConfirmedAt: new Date(), status: 'VERIFIED' } });
    await audit(tx, { actorId: user.id, action: 'organization.verification_ursb_confirmed', entityType: 'Organization', entityId: org.id, ipAddress: ip,
      metadata: { checkId: check.id, from: check.status, to: 'VERIFIED' } });
    return { confirmed: true };
  });
}

export async function reviseRegistration(input: { registration: Registration; subcounty?: string }, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    await lockVerification(tx, user.organizationId);
    const org = await tx.organization.findUniqueOrThrow({ where: { id: user.organizationId } });
    if (org.type !== input.registration.kind) throw badRequest('Registration details must match your organisation type.');
    if (org.verificationStatus === 'SUSPENDED') throw invalidState('An administrator must reopen a suspended verification.');
    if (org.type === 'CBO' && !(input.subcounty || org.subcounty)) throw badRequest('Enter the CBO subcounty.');
    const checks = CHECKS[org.type];
    const revised = { ...org, registrationDetails: input.registration };
    const changed = checks.filter((kind) => JSON.stringify(submitted(org, kind)) !== JSON.stringify(submitted(revised, kind)));
    const currentStatus = org.verificationStatus === 'VERIFIED' && changed.length ? 'UNDER_REVIEW' : org.verificationStatus;
    await tx.organization.update({ where: { id: org.id }, data: {
      registrationDetails: input.registration as Prisma.InputJsonValue, subcounty: input.subcounty, verificationStatus: currentStatus,
    } });
    for (const kind of changed) {
      const status = kind === 'URSB_REGISTRATION' ? 'PENDING_EXTERNAL_VERIFICATION' : 'PENDING_DOCUMENTS';
      await tx.organizationVerificationCheck.upsert({
        where: { organizationId_kind: { organizationId: org.id, kind } },
        create: { organizationId: org.id, kind, provider: PROVIDERS[kind], status },
        update: { status, result: null, observed: Prisma.DbNull, evidenceDocumentId: null, authorityReference: null,
          reviewerId: null, reviewedAt: null, applicantConfirmedAt: null, expiresAt: null, reason: null },
      });
    }
    await audit(tx, { actorId: user.id, action: 'organization.verification_registration_updated', entityType: 'Organization', entityId: org.id, ipAddress: ip,
      metadata: { changed, previous: registrationValues(org.registrationDetails) as Prisma.InputJsonObject, previousStatus: org.verificationStatus, newStatus: currentStatus } });
    if (currentStatus === 'UNDER_REVIEW' && changed.length) await notifyAdmins(tx, {
      type: 'ORGANIZATION_RESUBMITTED', title: 'Updated verification details',
      message: org.name + ' submitted updated registration or renewal details.', link: links.adminOrganisation(org.id),
    });
    return { updated: true };
  });
}

export async function recordAuthorityCheck(id: string, input: z.infer<typeof authorityDecisionBody>, actor: AuthUser, ip?: string) {
  if (actor.role !== 'ADMIN') throw forbidden();
  return prisma.$transaction(async (tx) => {
    await lockVerification(tx, id);
    const org = await tx.organization.findUnique({ where: { id } });
    if (!org) throw notFound('Organisation');
    if (!CHECKS[org.type].includes(input.kind)) throw badRequest('This authority check is for a different organisation type.');
    if (org.verificationStatus === 'SUSPENDED') throw invalidState('Reopen the suspended verification before recording a decision.');
    const ursb = input.kind === 'URSB_REGISTRATION';
    const expected = submitted(org, input.kind);
    const previous = await tx.organizationVerificationCheck.findUnique({
      where: { organizationId_kind: { organizationId: id, kind: input.kind } },
    });
    if (input.decision !== 'DOCUMENTS_REQUESTED' && (!input.authority || !input.reference)) {
      throw badRequest('Record the issuing authority and its verification reference.');
    }
    const foreignNgo = org.type === 'NGO' && str(registrationValues(org.registrationDetails), 'origin') === 'FOREIGN';
    if (input.decision === 'NOT_APPLICABLE' && input.kind !== 'CBO_PERMIT' && !(input.kind === 'URSB_REGISTRATION' && foreignNgo)) {
      throw badRequest('Only a district authority can confirm that a CBO permit is not applicable, or a reviewer can record that URSB does not apply to a foreign organisation.');
    }
    const document = input.documentId ? await tx.verificationDocument.findFirst({
      where: { id: input.documentId, organizationId: id, checkKind: input.kind, withdrawnAt: null, fileId: { not: null }, file: { deletedAt: null } },
    }) : null;
    if (input.documentId && !document) throw notFound('Verification document');
    if (input.decision === 'NOT_APPLICABLE' && input.kind === 'URSB_REGISTRATION' && !document) {
      throw badRequest('Attach the foreign incorporation certificate that was reviewed.');
    }
    let result: import('@prisma/client').VerificationResult = input.decision;
    let status: VerificationCheckStatus = result === 'REGISTRY_UNAVAILABLE' ? (ursb ? 'PENDING_EXTERNAL_VERIFICATION' : 'PENDING_AUTHORITY_CONFIRMATION') :
      result === 'DOCUMENTS_REQUESTED' ? 'PENDING_DOCUMENTS' : result === 'RECORD_NOT_FOUND' ? 'REQUIRES_REVIEW' : 'VERIFIED';
    const expiresAt = PERMITS.has(input.kind) && input.expiryDate ? endOfUgandaDay(input.expiryDate) : null;
    if (result === 'RECORD_FOUND') {
      if (input.kind === 'NGO_CERTIFICATE' || input.kind === 'NGO_PERMIT') {
        const legal = await tx.organizationVerificationCheck.findFirst({
          where: { organizationId: id, kind: 'URSB_REGISTRATION', status: 'VERIFIED', OR: [{ applicantConfirmedAt: { not: null } }, { result: 'NOT_APPLICABLE' }] },
        });
        if (!legal) throw invalidState('Confirm legal incorporation, or record that a Ugandan URSB number does not apply, before the NGO Bureau check can pass.');
      }
      if (!input.registeredName || !input.documentNumber || !expected.number || (!ursb && !document)) {
        throw badRequest('Enter the observed legal name and number, and select a securely uploaded document for this check.');
      }
      if ((input.kind === 'CBO_CERTIFICATE' || input.kind === 'CBO_PERMIT') && (!expected.district || !input.district || !org.subcounty)) {
        throw badRequest('The CBO subcounty and both submitted and confirmed registration districts are required.');
      }
      if (PERMITS.has(input.kind) && (!input.issueDate || !input.expiryDate || input.issueDate > input.expiryDate ||
        !expected.expiryDate || !expected.issueDate)) throw badRequest('Both submitted and confirmed permit or licence dates are required and must be in order.');
      const matches = sameName(expected.name, input.registeredName) && registrationKey(expected.number) === registrationKey(input.documentNumber) &&
        (!document || registrationKey(document.reference) === registrationKey(input.documentNumber)) &&
        (!expected.linkedRegistrationNumber || (!!input.registrationNumber && registrationKey(expected.linkedRegistrationNumber) === registrationKey(input.registrationNumber))) &&
        (!expected.district || (!!input.district && sameName(expected.district, input.district))) &&
        (!expected.expiryDate || input.expiryDate === expected.expiryDate) && (!expected.issueDate || input.issueDate === expected.issueDate) &&
        (!expected.entityType || (!!input.entityType && sameName(expected.entityType, input.entityType))) &&
        (!expected.authority || ursb || sameName(expected.authority, input.authority!));
      if (!matches || (ursb && input.registrationStatus && !/^(registered|active)$/i.test(input.registrationStatus))) {
        result = 'DETAILS_MISMATCH';
        status = 'REQUIRES_REVIEW';
      } else if (expiresAt && expiresAt < new Date()) status = 'EXPIRED';
      else if (ursb) status = 'PENDING_AUTHORITY_CONFIRMATION';
    }
    const observed = { registeredName: input.registeredName, number: input.documentNumber, linkedRegistrationNumber: input.registrationNumber, district: input.district,
      entityType: input.entityType, registrationStatus: input.registrationStatus, authority: input.authority,
      issueDate: input.issueDate, expiryDate: input.expiryDate };
    const values = { provider: PROVIDERS[input.kind], status, result, observed, expiresAt,
      applicantConfirmedAt: null, evidenceDocumentId: document?.id ?? null, authorityReference: input.reference ?? null,
      reviewerId: actor.id, reviewedAt: new Date(), reason: input.reason };
    const row = await tx.organizationVerificationCheck.upsert({
      where: { organizationId_kind: { organizationId: id, kind: input.kind } },
      create: { organizationId: id, kind: input.kind, ...values }, update: values,
    });
    if (org.verificationStatus === 'VERIFIED' || org.verificationStatus === 'UNAVAILABLE') {
      await tx.organization.update({ where: { id }, data: { verificationStatus: status === 'EXPIRED' ? 'EXPIRED' : 'UNDER_REVIEW' } });
    }
    await audit(tx, { actorId: actor.id, action: 'organization.verification_authority_checked', entityType: 'Organization', entityId: id, ipAddress: ip,
      metadata: { kind: input.kind, provider: values.provider, result, from: previous?.status ?? null, to: status, reason: input.reason,
        evidenceDocumentId: values.evidenceDocumentId, authorityReference: values.authorityReference, observed } });
    if (result === 'DETAILS_MISMATCH') {
      await raiseAlert(tx, {
        organizationId: id, kind: 'NAME_MISMATCH', fingerprint: `mismatch:${input.kind}`,
        summary: `${org.name} does not match the record a reviewer observed for ${input.kind}.`,
        evidence: { kind: input.kind, submittedName: expected.name, observedName: input.registeredName ?? null },
      });
    }
    await notifyOrganization(tx, id, { type: 'ORGANIZATION_VERIFICATION_UPDATED', title: 'Verification check updated',
      message: result === 'DOCUMENTS_REQUESTED' ? input.reason : 'Open Verification to see the latest result and any next steps.', link: links.verification(org.type) });
    return row;
  });
}
