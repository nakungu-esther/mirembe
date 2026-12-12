import { Prisma, type FraudAlertKind, type FraudAlertStatus, type FraudComplaintStatus } from '@prisma/client';
import type { z } from 'zod';
import { prisma, type Db } from '../lib/prisma.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { links } from '../utils/links.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { nextReference } from '../utils/reference.js';
import { audit } from './audit.service.js';
import { notifyAdmins, notifyOrganization } from './notification.service.js';
import { registrationKey } from './ursbVerification.provider.js';
import type { AuthUser } from '../types/auth.js';
import type { complaintBody, complaintDecisionBody, operationalBody, representativeBody } from '../validators/trust.validators.js';

const OPEN = ['OPEN', 'UNDER_INVESTIGATION'] as const;
const FREE_EMAIL = new Set(['gmail.com', 'yahoo.com', 'yahoo.co.uk', 'outlook.com', 'hotmail.com', 'icloud.com', 'live.com']);

type Identifier = { kind: string; fingerprint: string; label: string };

function detailsOf(value: unknown) {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}
function text(row: Record<string, unknown>, key: string) {
  return typeof row[key] === 'string' ? row[key].trim() : '';
}

/** Registration numbers that must not be shared by two organisations. Permit numbers are excluded: different authorities can reuse a format. */
export function registrationIdentifiers(registration: unknown, registrationNumber?: string | null): Identifier[] {
  const row = detailsOf(registration);
  const items: Identifier[] = [];
  const add = (kind: string, value: string, scope = '') => {
    const key = registrationKey(value);
    if (key.length < 2) return;
    items.push({ kind, fingerprint: `${kind}:${scope}${key}`, label: value.trim() });
  };
  add('URSB', text(row, 'ursbNumber'));
  add('NGO_BUREAU', text(row, 'ngoBureauNumber'));
  add('CBO', text(row, 'cboRegistrationNumber'), registrationKey(text(row, 'registrationDistrict')) + ':');
  add('REHAB_LEGAL', text(row, 'legalRegistrationNumber'));
  add('REHAB_LICENCE', text(row, 'licenceNumber'), registrationKey(text(row, 'licensingAuthority')) + ':');
  add('FOREIGN', text(row, 'foreignRegistrationNumber'), registrationKey(text(row, 'countryOfIncorporation')) + ':');
  add('CERTIFICATE', text(row, 'certificateNumber'));
  if (registrationNumber) add('REGISTRATION', registrationNumber);
  return items;
}

export async function raiseAlert(db: Db, input: {
  organizationId: string; kind: FraudAlertKind; fingerprint: string; summary: string; evidence: Prisma.InputJsonObject;
}) {
  const existing = await db.fraudAlert.findFirst({
    where: { organizationId: input.organizationId, kind: input.kind, fingerprint: input.fingerprint, status: { in: [...OPEN] } },
  });
  if (existing) return existing;
  const row = await db.fraudAlert.create({ data: input });
  await audit(db, { actorId: null, action: 'fraud.alert_opened', entityType: 'FraudAlert', entityId: row.id,
    metadata: { organizationId: input.organizationId, kind: input.kind, fingerprint: input.fingerprint } });
  await notifyAdmins(db, {
    type: 'FRAUD_ALERT', title: 'Suspicious registration needs a person to review it',
    message: input.summary, link: links.adminFraud,
  });
  return row;
}

/** Blocks a second organisation from taking a number already on record, and tells reviewers about the attempt. */
export async function assertNoDuplicateRegistration(input: { name: string; email: string; phone?: string | null; registration?: unknown; registrationNumber?: string | null }, excludeId?: string) {
  const incoming = registrationIdentifiers(input.registration, input.registrationNumber);
  if (incoming.length === 0) return;
  const others = await prisma.organization.findMany({
    where: excludeId ? { id: { not: excludeId } } : undefined,
    select: { id: true, name: true, registrationNumber: true, registrationDetails: true },
  });
  for (const org of others) {
    const held = registrationIdentifiers(org.registrationDetails, org.registrationNumber);
    const hit = incoming.find((item) => held.some((existing) => existing.fingerprint === item.fingerprint));
    if (!hit) continue;
    await prisma.$transaction((tx) => raiseAlert(tx, {
      organizationId: org.id, kind: 'DUPLICATE_REGISTRATION_NUMBER', fingerprint: hit.fingerprint,
      summary: `${input.name} tried to register a number already recorded for ${org.name}.`,
      evidence: { attemptedName: input.name, attemptedEmail: input.email, numberKind: hit.kind, number: hit.label },
    }));
    throw conflict('This registration number is already recorded for another organisation. The attempt was flagged for review. Nothing new was saved.');
  }
}

export async function noteRepeatedRegistration(phone: string | undefined, name: string) {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length < 9) return;
  const since = new Date(Date.now() - 14 * 86_400_000);
  const users = await prisma.user.findMany({
    where: { phone: { not: null }, createdAt: { gte: since }, organizationId: { not: null } },
    select: { phone: true, organizationId: true },
  });
  const matches = users.filter((user) => (user.phone ?? '').replace(/\D/g, '') === digits);
  if (matches.length < 2 || !matches[0]?.organizationId) return;
  await prisma.$transaction((tx) => raiseAlert(tx, {
    organizationId: matches[0]!.organizationId!, kind: 'REPEATED_REGISTRATION', fingerprint: `phone:${digits}`,
    summary: `${matches.length} organisation accounts in 14 days used the same phone number. ${name} is another attempt.`,
    evidence: { phoneDigits: digits, recentAccounts: matches.length },
  }));
}

export async function flagDuplicateDocument(file: { id: string; organizationId: string; sha256: string }) {
  const copies = await prisma.storedFile.findMany({
    where: { sha256: file.sha256, purpose: 'VERIFICATION_EVIDENCE', deletedAt: null, organizationId: { not: file.organizationId } },
    select: { id: true, organizationId: true },
  });
  if (copies.length === 0) return;
  await prisma.$transaction(async (tx) => {
    const orgs = [file.organizationId, ...new Set(copies.map((copy) => copy.organizationId))];
    for (const organizationId of orgs) {
      await raiseAlert(tx, {
        organizationId, kind: 'DUPLICATE_DOCUMENT', fingerprint: `sha256:${file.sha256}`,
        summary: 'The same verification file was uploaded by more than one organisation.',
        evidence: { sha256: file.sha256, fileIds: [file.id, ...copies.map((copy) => copy.id)], organizationIds: orgs },
      });
    }
  });
}

export async function flagProfileChange(organizationId: string, fields: string[]) {
  const watched = fields.filter((field) => ['email', 'phone', 'address', 'district'].includes(field));
  if (watched.length === 0) return;
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { verificationStatus: true, name: true } });
  if (!org || org.verificationStatus !== 'VERIFIED') return;
  await prisma.$transaction((tx) => raiseAlert(tx, {
    organizationId, kind: 'PROFILE_CHANGE', fingerprint: 'profile',
    summary: `${org.name} changed ${watched.join(', ')} after it was verified.`,
    evidence: { fields: watched },
  }));
}

export async function listAlerts(q: { page: number; pageSize: number; status?: string; kind?: string }) {
  const where: Prisma.FraudAlertWhereInput = {
    ...(q.status && { status: q.status as FraudAlertStatus }),
    ...(q.kind && { kind: q.kind as FraudAlertKind }),
  };
  const [items, total] = await Promise.all([
    prisma.fraudAlert.findMany({
      where, ...pageArgs(q), orderBy: [{ createdAt: 'desc' }],
      include: { organization: { select: { id: true, name: true, type: true, verificationStatus: true } }, investigator: { select: { id: true, fullName: true } } },
    }),
    prisma.fraudAlert.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

export async function decideAlert(id: string, input: { status: 'UNDER_INVESTIGATION' | 'DISMISSED' | 'CONFIRMED'; findings: string }, actor: AuthUser, ip?: string) {
  if (actor.role !== 'ADMIN') throw forbidden();
  return prisma.$transaction(async (tx) => {
    const row = await tx.fraudAlert.findUnique({ where: { id } });
    if (!row) throw notFound('Fraud alert');
    const updated = await tx.fraudAlert.update({
      where: { id },
      data: { status: input.status, findings: input.findings, investigatorId: actor.id, resolvedAt: input.status === 'UNDER_INVESTIGATION' ? null : new Date() },
    });
    await audit(tx, { actorId: actor.id, action: 'fraud.alert_decided', entityType: 'FraudAlert', entityId: id, ipAddress: ip,
      metadata: { from: row.status, to: input.status, organizationId: row.organizationId } });
    return updated;
  });
}

export async function submitComplaint(input: z.infer<typeof complaintBody>, reporter: AuthUser | undefined, ip?: string) {
  let organizationId: string | undefined;
  if (input.organizationId) {
    const org = await prisma.organization.findUnique({ where: { id: input.organizationId }, select: { id: true, name: true } });
    if (!org) throw notFound('Organisation');
    organizationId = org.id;
  }
  const row = await prisma.$transaction(async (tx) => {
    const referenceNumber = await nextReference(tx, 'FRD');
    const created = await tx.fraudComplaint.create({
      data: {
        referenceNumber, organizationId, organisationName: input.organisationName, category: input.category,
        description: input.description, confidential: input.confidential, reporterName: input.reporterName,
        reporterContact: input.reporterContact, reporterUserId: reporter?.id,
      },
    });
    await audit(tx, { actorId: reporter?.id ?? null, action: 'fraud.complaint_submitted', entityType: 'FraudComplaint', entityId: created.id, ipAddress: ip,
      metadata: { referenceNumber, category: input.category, organizationId: organizationId ?? null, confidential: input.confidential } });
    await notifyAdmins(tx, {
      type: 'FRAUD_COMPLAINT', title: 'Fraud complaint submitted',
      message: `${referenceNumber}: ${input.organisationName}. A complaint does not suspend an organisation.`, link: links.adminFraud,
    });
    return created;
  });
  return { referenceNumber: row.referenceNumber, status: row.status };
}

export async function listComplaints(q: { page: number; pageSize: number; status?: string }) {
  const where: Prisma.FraudComplaintWhereInput = q.status ? { status: q.status as FraudComplaintStatus } : {};
  const [items, total] = await Promise.all([
    prisma.fraudComplaint.findMany({
      where, ...pageArgs(q), orderBy: [{ createdAt: 'desc' }],
      include: { organization: { select: { id: true, name: true, verificationStatus: true } }, investigator: { select: { id: true, fullName: true } } },
    }),
    prisma.fraudComplaint.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

export async function getComplaint(id: string) {
  const row = await prisma.fraudComplaint.findUnique({
    where: { id },
    include: { organization: { select: { id: true, name: true, type: true, verificationStatus: true } }, investigator: { select: { id: true, fullName: true } } },
  });
  if (!row) throw notFound('Fraud complaint');
  return row;
}

export async function decideComplaint(id: string, input: z.infer<typeof complaintDecisionBody>, actor: AuthUser, ip?: string) {
  if (actor.role !== 'ADMIN') throw forbidden();
  const closing = ['SUBSTANTIATED', 'UNSUBSTANTIATED', 'RESOLVED', 'CLOSED'].includes(input.status);
  if (closing && !input.resolution) throw badRequest('Record how this complaint was resolved.');
  if (input.suspend && input.status !== 'SUBSTANTIATED') throw badRequest('Suspend an organisation only after the complaint is recorded as substantiated.');
  if (input.suspend && !input.suspensionReason) throw badRequest('Give the reason for the suspension.');
  return prisma.$transaction(async (tx) => {
    const row = await tx.fraudComplaint.findUnique({ where: { id } });
    if (!row) throw notFound('Fraud complaint');
    const updated = await tx.fraudComplaint.update({
      where: { id },
      data: {
        status: input.status, investigatorId: actor.id, investigationNotes: input.investigationNotes, resolution: input.resolution,
      },
    });
    await audit(tx, { actorId: actor.id, action: 'fraud.complaint_updated', entityType: 'FraudComplaint', entityId: id, ipAddress: ip,
      metadata: { from: row.status, to: input.status, organizationId: row.organizationId } });
    if (input.suspend && row.organizationId) {
      await tx.organization.update({
        where: { id: row.organizationId },
        data: { verificationStatus: 'SUSPENDED', verificationNote: input.suspensionReason },
      });
      await audit(tx, { actorId: actor.id, action: 'organization.suspended', entityType: 'Organization', entityId: row.organizationId, ipAddress: ip,
        metadata: { complaintId: id, reason: input.suspensionReason } });
      const suspended = await tx.organization.findUniqueOrThrow({ where: { id: row.organizationId }, select: { type: true } });
      await notifyOrganization(tx, row.organizationId, {
        type: 'ORGANIZATION_SUSPENDED', title: 'Your organisation is suspended',
        message: input.suspensionReason!, link: links.verification(suspended.type),
      });
    }
    if (closing) {
      await notifyAdmins(tx, { type: 'FRAUD_COMPLAINT_RESOLVED', title: 'Fraud complaint updated', message: `${row.referenceNumber} is ${input.status}.`, link: links.adminFraud });
    }
    return updated;
  });
}

function websiteHost(website: string | null) {
  if (!website) return '';
  try { return new URL(website.includes('://') ? website : `https://${website}`).hostname.replace(/^www\./, '').toLowerCase(); }
  catch { return ''; }
}

export async function recordRepresentative(organizationId: string, input: z.infer<typeof representativeBody>, actor: AuthUser, ip?: string) {
  if (actor.role !== 'ADMIN') throw forbidden();
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, website: true } });
  if (!org) throw notFound('Organisation');
  const domain = input.email.split('@')[1]?.toLowerCase() ?? '';
  const host = websiteHost(org.website);
  const emailDomainMatchesWebsite = !!domain && !FREE_EMAIL.has(domain) && !!host && (host === domain || host.endsWith(`.${domain}`) || domain.endsWith(`.${host}`));
  let authorisationDocumentId: string | undefined;
  if (input.authorisationDocumentId) {
    const file = await prisma.storedFile.findFirst({ where: { id: input.authorisationDocumentId, organizationId, deletedAt: null, purpose: 'VERIFICATION_EVIDENCE' } });
    if (!file) throw notFound('Authorisation document');
    authorisationDocumentId = file.id;
  }
  const status = authorisationDocumentId ? 'AUTHORISATION_ON_FILE' as const : emailDomainMatchesWebsite ? 'CONTACT_CHECKED' as const : 'RECORDED' as const;
  return prisma.$transaction(async (tx) => {
    const row = await tx.representativeVerification.create({
      data: { organizationId, ...input, authorisationDocumentId, emailDomainMatchesWebsite, status, reviewerId: actor.id },
    });
    await audit(tx, { actorId: actor.id, action: 'organization.representative_recorded', entityType: 'RepresentativeVerification', entityId: row.id, ipAddress: ip,
      metadata: { organizationId, status, emailDomainMatchesWebsite } });
    return row;
  });
}

export async function recordOperational(organizationId: string, input: z.infer<typeof operationalBody>, actor: AuthUser, ip?: string) {
  if (actor.role !== 'ADMIN') throw forbidden();
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true } });
  if (!org) throw notFound('Organisation');
  if (input.kind === 'SITE_VISIT' && !input.evidenceDocumentId) throw badRequest('A site visit needs uploaded evidence. It cannot be marked done without it.');
  if (input.evidenceDocumentId) {
    const file = await prisma.storedFile.findFirst({ where: { id: input.evidenceDocumentId, organizationId, deletedAt: null } });
    if (!file) throw notFound('Evidence document');
  }
  return prisma.$transaction(async (tx) => {
    const row = await tx.operationalVerification.create({
      data: {
        organizationId, kind: input.kind, observedAt: new Date(input.observedAt), notes: input.notes,
        locationNote: input.locationNote, evidenceDocumentId: input.evidenceDocumentId, reviewerId: actor.id,
      },
    });
    await audit(tx, { actorId: actor.id, action: 'organization.operational_check_recorded', entityType: 'OperationalVerification', entityId: row.id, ipAddress: ip,
      metadata: { organizationId, kind: input.kind, hasEvidence: !!input.evidenceDocumentId } });
    return row;
  });
}

export async function trustRecords(organizationId: string) {
  const [alerts, complaints, operational, representatives] = await Promise.all([
    prisma.fraudAlert.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.fraudComplaint.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.operationalVerification.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.representativeVerification.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' }, take: 20 }),
  ]);
  return { alerts, complaints, operational, representatives };
}

