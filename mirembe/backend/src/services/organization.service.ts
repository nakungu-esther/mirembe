import type { profileSectionsBody } from '../validators/cbo.validators.js';
import type { Prisma } from '@prisma/client';
import type { z } from 'zod';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { badRequest, conflict, forbidden, invalidState, notFound } from '../utils/errors.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { audit } from './audit.service.js';
import { capacitySnapshot } from './capacityReporting.service.js';
import { CHECKS, endOfUgandaDay, getVerificationWorkflow, lockVerification, recordLookup, requireEvidenceForApproval, submitted } from './organizationVerification.service.js';
import { assertOwnFiles, verificationTextSignals } from './file.service.js';
import { hashPassword } from './auth.service.js';
import { notifyAdmins, notifyOrganization } from './notification.service.js';
import type { AuthUser, OrgUser } from '../types/auth.js';
import { links } from '../utils/links.js';
import { assertNoDuplicateRegistration, flagProfileChange, noteRepeatedRegistration, raiseAlert } from './trust.service.js';
import { mustHideExactLocation, publicPoint, registrationExpiry } from '../utils/location.js';
import type { organizationListQuery, registerOrganizationBody, updateOrganizationBody, verificationDocumentBody, verifyOrganizationBody } from '../validators/organization.validators.js';

/**
 * Self-registration creates the organisation (PENDING) and its first user. The user can sign in
 * and edit the profile, but cannot work on cases until an administrator verifies the organisation.
 */
export async function registerOrganization(input: z.infer<typeof registerOrganizationBody>, ip?: string) {
  await assertNoDuplicateRegistration({
    name: input.organization.name, email: input.organization.email, phone: input.organization.phone,
    registration: input.organization.registration, registrationNumber: input.organization.registrationNumber,
  });
  await noteRepeatedRegistration(input.contact.phone ?? input.organization.phone, input.organization.name);
  const { organization: { location, registration, services = [], delivery, ...organization }, contact } = input;
  const [nameTaken, emailTaken] = await Promise.all([
    prisma.organization.findFirst({ where: { name: { equals: organization.name, mode: 'insensitive' } }, select: { id: true } }),
    prisma.user.findUnique({ where: { email: contact.email }, select: { id: true } }),
  ]);
  if (nameTaken) throw conflict('An organisation with this name is already registered');
  if (emailTaken) throw conflict('An account with this email already exists');

  const passwordHash = await hashPassword(contact.password);
  return prisma.$transaction(async (tx) => {
    // Status is always PENDING here: nothing in the request can verify an organisation.
    const categories = services.map((s) => s.category);
    const point = location ? { latitude: location.latitude, longitude: location.longitude, ...publicPoint(location.latitude, location.longitude, location.visibility, mustHideExactLocation(organization.type, categories)) } : {};
    const org = await tx.organization.create({
      data: {
        ...organization,
        ...point,
        contactPerson: organization.contactPerson ?? contact.fullName,
        // Delivery details fill the profile; the districts served are the union of everything given.
        ...(delivery && {
          communitiesServed: delivery.communitiesServed, operatingHours: delivery.operatingHours, availability: delivery.availability,
          acceptsPublicEnquiries: delivery.acceptsPublicEnquiries, requiresReferral: delivery.requiresReferral,
          availableCapacity: delivery.availableCapacity ?? organization.availableCapacity,
        }),
        districtsServed: [...new Set([...organization.districtsServed, ...(delivery?.districtsServed ?? []), ...services.flatMap((s) => s.districtsServed ?? [])])].sort(),
        registrationDetails: registration ?? undefined,
        // Status is always PENDING here: nothing in the request can verify an organisation.
        verificationStatus: 'PENDING',
      },
    });
    const createdServices = [];
    for (const s of services) {
      createdServices.push(await tx.service.create({ data: { ...s, organizationId: org.id }, select: { id: true, name: true, category: true } }));
    }
    const identityNumber = contact.identityNumber.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const identityTaken = await tx.user.findFirst({ where: { identityKind: contact.identityKind, identityNumber }, select: { id: true } });
    if (identityTaken) throw conflict('This identity number is already registered to another account. Nothing new was saved.');
    const user = await tx.user.create({
      data: {
        email: contact.email, fullName: contact.fullName, phone: contact.phone, passwordHash, role: organization.type, organizationId: org.id,
        identityKind: contact.identityKind, identityNumber,
      },
      select: { id: true, email: true, fullName: true, role: true },
    });
    if (registration?.kind === 'NGO' && registration.ursbNumber) {
      await recordLookup(tx, org.id, user.id, registration.ursbNumber, org.name);
    }
    await audit(tx, { actorId: user.id, action: 'organization.registered', entityType: 'Organization', entityId: org.id, ipAddress: ip, metadata: { type: org.type } });
    await notifyAdmins(tx, {
      type: 'ORGANIZATION_REGISTERED',
      title: 'Organisation awaiting verification',
      message: `${org.name} (${org.type}, ${org.district}) has registered.`,
      link: links.adminOrganisation(org.id),
    });
    return { organization: { id: org.id, name: org.name, type: org.type, verificationStatus: org.verificationStatus, services: createdServices }, user };
  });
}

const orgDetailInclude = {
  services: { orderBy: { name: 'asc' } },
  _count: { select: { users: true, assignedReports: true, referrals: true, supportRequests: true } },
} satisfies Prisma.OrganizationInclude;

export async function getMyOrganization(user: OrgUser) {
  return prisma.organization.findUniqueOrThrow({ where: { id: user.organizationId }, include: orgDetailInclude });
}

export async function updateMyOrganization(input: z.infer<typeof updateOrganizationBody>, user: OrgUser, ip?: string) {
  const { latitude, longitude, locationVisibility, ...rest } = input;
  let location: Prisma.OrganizationUpdateInput = {};
  if (latitude !== undefined || locationVisibility !== undefined) {
    // The public point is recalculated whenever the location or its visibility changes.
    const current = await prisma.organization.findUniqueOrThrow({
      where: { id: user.organizationId },
      select: { type: true, latitude: true, longitude: true, locationVisibility: true, services: { where: { isActive: true }, select: { category: true } } },
    });
    const lat = latitude ?? current.latitude;
    const lng = longitude ?? current.longitude;
    if (lat === null || lng === null) throw invalidState('Set the organisation’s location first');
    const hide = mustHideExactLocation(current.type, current.services.map((x) => x.category));
    location = { latitude: lat, longitude: lng, ...publicPoint(lat, lng, locationVisibility ?? current.locationVisibility, hide) };
  }
  const reportsCapacity = rest.availableCapacity !== undefined || rest.availability !== undefined;
  const saved = await prisma.$transaction(async (tx) => {
    const previous = reportsCapacity ? await tx.$queryRaw<{ availableCapacity: number; availability: import('@prisma/client').ServiceAvailability }[]>`
      SELECT "availableCapacity", "availability" FROM "Organization" WHERE id = ${user.organizationId} FOR UPDATE
    ` : [];
    const updated = await tx.organization.update({ where: { id: user.organizationId },
      data: { ...rest, ...location, ...(reportsCapacity && { capacityReportedAt: new Date() }) }, include: orgDetailInclude });
    await audit(tx, { actorId: user.id, action: 'organization.profile_updated', entityType: 'Organization', entityId: user.organizationId, ipAddress: ip, metadata: { fields: Object.keys(input) } });
    if (reportsCapacity && previous[0]) await audit(tx, { actorId: user.id, action: 'capacity.reported',
      entityType: 'Organization', entityId: user.organizationId, ipAddress: ip,
      metadata: { previous: capacitySnapshot(previous[0]), current: capacitySnapshot(updated) } });
    return updated;
  });
  await flagProfileChange(user.organizationId, Object.keys(input));
  return saved;
}

function orgWhere(q: z.infer<typeof organizationListQuery>): Prisma.OrganizationWhereInput {
  return {
    type: q.type,
    verificationStatus: q.status,
    ...(q.provider && { verificationChecks: { some: { provider: q.provider } } }),
    ...(q.district && { OR: [{ district: { equals: q.district, mode: 'insensitive' } }, { districtsServed: { has: q.district } }] }),
    ...(q.category && { services: { some: { category: q.category, isActive: true } } }),
    ...(q.search && { name: { contains: q.search, mode: 'insensitive' } }),
  };
}

/** Directory visible to any signed-in user: verified organisations only, no internal notes. */
export async function listOrganizations(q: z.infer<typeof organizationListQuery>) {
  const where = { ...orgWhere(q), verificationStatus: 'VERIFIED' as const };
  const [items, total] = await Promise.all([
    prisma.organization.findMany({
      where,
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q),
      select: {
        id: true, name: true, type: true, district: true, districtsServed: true, description: true, availableCapacity: true,
        eligibilityCriteria: true, email: true, phone: true,
        services: { where: { isActive: true }, select: { id: true, name: true, category: true } },
      },
    }),
    prisma.organization.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

export async function getOrganization(id: string, viewer: AuthUser) {
  const org = await prisma.organization.findUnique({ where: { id }, include: { services: { where: { isActive: true } } } });
  // Unverified organisations are only visible to admins and to their own members.
  if (!org || (org.verificationStatus !== 'VERIFIED' && viewer.role !== 'ADMIN' && viewer.organizationId !== id)) throw notFound('Organisation');
  if (viewer.role === 'ADMIN') return org;
  const { verificationNote: _note, verifiedById: _by, ...rest } = org;
  if (viewer.organizationId === id) return rest;
  // Other organisations see the public point only: never the registered coordinates (which may be
  // a shelter or rehabilitation facility), registration documents or review notes.
  const {
    latitude: _lat, longitude: _lng, registrationDetails: _reg, rejectionReason: _rej, reviewStartedAt: _rs,
    verificationMethod: _vm, verificationExpiresAt: _ve, leadership: _lead, governanceStructure: _gov, ...shared
  } = rest;
  const hidden = shared.locationVisibility === 'APPROXIMATE';
  return { ...shared, address: hidden ? null : shared.address };
}

// ---- Admin ----

export async function adminListOrganizations(q: z.infer<typeof organizationListQuery>) {
  const where = orgWhere(q);
  const [items, total] = await Promise.all([
    prisma.organization.findMany({
      where,
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q),
      include: { services: { select: { id: true, name: true, category: true, isActive: true } }, _count: orgDetailInclude._count },
    }),
    prisma.organization.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

export async function adminGetOrganization(id: string) {
  const org = await prisma.organization.findUnique({
    where: { id },
    include: {
      ...orgDetailInclude,
      users: { select: { id: true, fullName: true, email: true, isActive: true, lastLoginAt: true, identityKind: true, identityNumber: true } },
      verifiedBy: { select: { id: true, fullName: true } },
      verificationDocuments: { where: { withdrawnAt: null }, select: documentSelect, orderBy: { createdAt: 'desc' } },
    },
  });
  if (!org) throw notFound('Organisation');
  return { ...org, workflow: await getVerificationWorkflow(id, true) };
}

/**
 * The administrator's decision. Verification status is separate from user accounts: rejecting an
 * organisation does not deactivate its users, it only keeps them out of operational features.
 */
export async function verifyOrganization(id: string, input: z.infer<typeof verifyOrganizationBody>, actor: AuthUser, ip?: string) {
  // Read and validate outside the transaction: nothing here needs a lock, and the update below is
  // guarded on the status we validated against, so a concurrent decision cannot be overwritten.
  if (actor.role !== 'ADMIN') throw forbidden();
  const org = await prisma.organization.findUnique({ where: { id }, select: { verificationStatus: true, registrationDetails: true, type: true } });
  if (!org) throw notFound('Organisation');
  if (input.status === 'UNDER_REVIEW' && !['PENDING', 'SUSPENDED', 'UNAVAILABLE', 'EXPIRED', 'REJECTED'].includes(org.verificationStatus)) {
    throw invalidState('Only organisations waiting for verification can be put under review');
  }
  if (input.status === 'VERIFIED' && !['PENDING', 'UNDER_REVIEW'].includes(org.verificationStatus)) throw invalidState('Reopen or resubmit this verification before approval.');
  if (input.status === 'REJECTED' && !['PENDING', 'UNDER_REVIEW', 'UNAVAILABLE'].includes(org.verificationStatus)) throw invalidState('Reject an open review, or suspend an approved organisation.');
  if (input.status === org.verificationStatus) throw invalidState(`This organisation is already ${org.verificationStatus.toLowerCase().replace('_', ' ')}`);

  const now = new Date();
  // Verification lasts until the permit or licence it relied on expires (or a date the administrator gives).
  const expiresAt = input.expiresAt ? endOfUgandaDay(input.expiresAt) : registrationExpiry(org.registrationDetails);
  if (input.status === 'VERIFIED' && expiresAt && expiresAt < now) throw invalidState('The permit or licence on record has expired. Ask the organisation to submit a current one first.');
  // Scalar verifiedById (the authenticated admin) rather than a relation connect, which costs Prisma
  // extra queries inside the transaction.
  const data: Prisma.OrganizationUncheckedUpdateInput =
    input.status === 'UNDER_REVIEW'
      ? { verificationStatus: 'UNDER_REVIEW', reviewStartedAt: now, verifiedById: actor.id }
      : input.status === 'VERIFIED'
        ? { verificationStatus: 'VERIFIED', verificationNote: input.note ?? null, rejectionReason: null, verifiedAt: now, verificationExpiresAt: expiresAt, verificationMethod: 'DOCUMENT_REVIEW', verifiedById: actor.id }
        : input.status === 'UNAVAILABLE'
          // The registry or documents could not be checked: not approved, not rejected.
          ? { verificationStatus: 'UNAVAILABLE', verificationNote: input.note!, verifiedAt: null, verifiedById: actor.id }
          : input.status === 'SUSPENDED'
            ? { verificationStatus: 'SUSPENDED', rejectionReason: input.note!, verificationNote: null, verifiedById: actor.id }
            : { verificationStatus: 'REJECTED', rejectionReason: input.note!, verificationNote: null, verifiedAt: null, verificationExpiresAt: null, verifiedById: actor.id };

  // The decision and its audit entry commit together; nothing else runs inside the transaction.
  const updated = await prisma.$transaction(async (tx) => {
    await lockVerification(tx, id);
    if (input.status === 'VERIFIED') {
      const verifiedExpiry = await requireEvidenceForApproval(tx, id);
      data.verificationExpiresAt = expiresAt && verifiedExpiry ? new Date(Math.min(+expiresAt, +verifiedExpiry)) : verifiedExpiry ?? expiresAt;
    }
    const result = await tx.organization.updateMany({ where: { id, verificationStatus: org.verificationStatus }, data });
    if (result.count === 0) throw invalidState('This organisation\'s verification status changed while you were reviewing it. Reload and try again.');
    await audit(tx, { actorId: actor.id, action: `organization.${input.status.toLowerCase()}`, entityType: 'Organization', entityId: id, ipAddress: ip, metadata: { from: org.verificationStatus, to: input.status, note: input.note ?? null, registerChecked: input.registerChecked ?? null, personChecked: input.personChecked ?? null } });
    return tx.organization.findUniqueOrThrow({ where: { id } });
  });

  // Notifications go out after the commit. A failure here is logged, never reported as a failed
  // verification: the decision is already recorded and audited.
  try {
    await notifyOrganization(prisma, id,
      input.status === 'VERIFIED'
        ? { type: 'ORGANIZATION_VERIFIED', title: 'Your organisation is verified', message: 'You can now receive and work on cases in Mirembe.', link: links.dashboard(org.type) }
        : input.status === 'UNDER_REVIEW'
          ? { type: 'ORGANIZATION_UNDER_REVIEW', title: 'Verification in progress', message: 'An administrator has started reviewing your organisation.', link: links.verification(org.type) }
          : input.status === 'UNAVAILABLE'
            ? { type: 'ORGANIZATION_VERIFICATION_UNAVAILABLE', title: 'Verification could not be completed', message: input.note!, link: links.verification(org.type) }
            : { type: input.status === 'SUSPENDED' ? 'ORGANIZATION_SUSPENDED' : 'ORGANIZATION_REJECTED', title: input.status === 'SUSPENDED' ? 'Verification suspended' : 'Verification not approved', message: input.note!, link: links.verification(org.type) });
  } catch (err) {
    logger.error({ err, organizationId: id, status: input.status }, 'Organisation verification saved, but notifying its users failed');
  }
  return updated;
}

// ---------------------------------------------------------------- Self-service verification

const documentSelect = { id: true, type: true, title: true, reference: true, note: true, checkKind: true, fileId: true, extraction: true, createdAt: true, submittedBy: { select: { id: true, fullName: true } } } satisfies Prisma.VerificationDocumentSelect;

/** What an organisation sees about its own verification. Internal admin notes are not included. */
export async function getVerification(user: OrgUser) {
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: user.organizationId },
    select: {
      id: true, name: true, type: true, registrationNumber: true, email: true, phone: true, address: true, district: true, description: true,
      contactPerson: true, verificationStatus: true, rejectionReason: true, reviewStartedAt: true, verifiedAt: true, createdAt: true, updatedAt: true,
      verificationExpiresAt: true, verificationMethod: true, registrationDetails: true,
      // UNAVAILABLE: the note explains what could not be checked, so the organisation can act on it.
      verificationNote: true,
      verificationDocuments: { where: { withdrawnAt: null }, select: documentSelect, orderBy: { createdAt: 'desc' } },
      _count: { select: { services: true } },
    },
  });
  // A checklist the organisation can act on before the administrator decides.
  const checklist = [
    { key: 'profile', label: 'Contact details and description', done: !!(org.phone && org.address && org.description && org.contactPerson) },
    { key: 'registration', label: 'Registration number', done: !!org.registrationNumber },
    { key: 'documents', label: 'At least one supporting document', done: org.verificationDocuments.length > 0 },
    ...(org.type !== 'CBO' ? [{ key: 'services', label: 'Services you offer', done: org._count.services > 0 }] : []),
  ];
  const { verificationNote, ...visible } = org;
  return { ...visible, workflow: await getVerificationWorkflow(user.organizationId), unavailableReason: org.verificationStatus === 'UNAVAILABLE' ? verificationNote : null, checklist };
}

async function assertEditable(user: OrgUser) {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: user.organizationId }, select: { verificationStatus: true } });
  if (org.verificationStatus === 'SUSPENDED') throw invalidState('An administrator must reopen the suspended verification.');
  return org;
}

export async function addVerificationDocument(input: z.infer<typeof verificationDocumentBody>, user: OrgUser, ip?: string) {
  await assertEditable(user);
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: user.organizationId } });
  if (input.checkKind && !CHECKS[org.type].includes(input.checkKind)) throw badRequest('Choose a verification document for your organisation type.');
  const expected = input.checkKind ? submitted(org, input.checkKind) : { name: org.name, number: input.reference };
  const extraction = input.fileId ? await verificationTextSignals(org.id, input.fileId, expected) : undefined;
  return prisma.$transaction(async (tx) => {
    await lockVerification(tx, org.id);
    const live = await tx.organization.findUniqueOrThrow({ where: { id: org.id }, select: { verificationStatus: true } });
    if (live.verificationStatus === 'SUSPENDED') throw invalidState('An administrator must reopen the suspended verification.');
    if (live.verificationStatus === 'VERIFIED' && !input.fileId) throw invalidState('Upload a renewal file to add evidence to a verified organisation.');
    if (input.fileId) await assertOwnFiles(tx, org.id, [input.fileId], 'VERIFICATION_EVIDENCE');
    const count = await tx.verificationDocument.count({ where: { organizationId: org.id, withdrawnAt: null } });
    if (count >= 20) throw invalidState('You can submit up to 20 current documents');
    const doc = await tx.verificationDocument.create({
      data: { ...input, extraction: extraction as Prisma.InputJsonValue | undefined, organizationId: org.id, submittedById: user.id }, select: documentSelect,
    });
    if (input.checkKind) {
      await tx.organizationVerificationCheck.updateMany({
        where: { organizationId: org.id, kind: input.checkKind, status: { in: ['NOT_STARTED', 'PENDING_DOCUMENTS'] } },
        data: { status: 'PENDING_AUTHORITY_CONFIRMATION' },
      });
    }
    await audit(tx, { actorId: user.id, action: 'organization.document_added', entityType: 'Organization', entityId: org.id, ipAddress: ip,
      metadata: { documentId: doc.id, type: doc.type, checkKind: input.checkKind ?? null, fileId: input.fileId ?? null } });
    return doc;
  });
}

export async function removeVerificationDocument(documentId: string, user: OrgUser, ip?: string) {
  await assertEditable(user);
  await prisma.$transaction(async (tx) => {
    await lockVerification(tx, user.organizationId);
    const doc = await tx.verificationDocument.findFirst({ where: { id: documentId, organizationId: user.organizationId, withdrawnAt: null } });
    if (!doc) throw notFound('Document');
    if (await tx.organizationVerificationCheck.count({ where: { evidenceDocumentId: doc.id } })) {
      throw invalidState('This document is part of a recorded authority check and is retained for the audit trail.');
    }
    await tx.verificationDocument.update({ where: { id: documentId }, data: { withdrawnAt: new Date() } });
    await audit(tx, { actorId: user.id, action: 'organization.document_removed', entityType: 'Organization', entityId: user.organizationId, ipAddress: ip, metadata: { documentId } });
  });
}

/** After a rejection the organisation fixes its details and asks to be reviewed again. */
export async function resubmitForVerification(user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const org = await tx.organization.findUniqueOrThrow({ where: { id: user.organizationId } });
    if (!['REJECTED', 'EXPIRED', 'UNAVAILABLE'].includes(org.verificationStatus)) throw invalidState('Only a rejected, expired or incomplete verification can be resubmitted');
    const updated = await tx.organization.update({ where: { id: org.id }, data: { verificationStatus: 'PENDING', rejectionReason: null, reviewStartedAt: null }, select: { id: true, verificationStatus: true } });
    await audit(tx, { actorId: user.id, action: 'organization.resubmitted', entityType: 'Organization', entityId: org.id, ipAddress: ip, metadata: { previousReason: org.rejectionReason } });
    await notifyAdmins(tx, { type: 'ORGANIZATION_RESUBMITTED', title: 'Organisation resubmitted for verification', message: `${org.name} updated its details after a rejection.`, link: links.adminOrganisation(org.id) });
    return updated;
  });
}

/**
 * Verification lapses with the permit or licence it relied on. Runs periodically; affected
 * organisations lose operational access until they submit a current document and are re-verified.
 */
export async function expireLapsedVerifications(now = new Date()) {
  const warningLimit = new Date(now.getTime() + 30 * 86_400_000);
  const approaching = await prisma.organization.findMany({ where: { verificationStatus: 'VERIFIED', verificationExpiresAt: { gte: now, lte: warningLimit } }, select: { id: true } });
  for (const { id } of approaching) {
    await prisma.$transaction(async (tx) => {
      await lockVerification(tx, id);
      const org = await tx.organization.findUniqueOrThrow({ where: { id }, select: { name: true, type: true, verificationStatus: true, verificationExpiresAt: true } });
      const expiry = org.verificationExpiresAt;
      if (org.verificationStatus !== 'VERIFIED' || !expiry || expiry < now || expiry > warningLimit) return;
      const expiresAt = expiry.toISOString();
      const sent = await tx.auditLog.findFirst({ where: { entityType: 'Organization', entityId: id, action: 'organization.expiry_reminder', metadata: { path: ['expiresAt'], equals: expiresAt } } });
      if (sent) return;
      await audit(tx, { actorId: null, action: 'organization.expiry_reminder', entityType: 'Organization', entityId: id, metadata: { expiresAt } });
      await notifyOrganization(tx, id, { type: 'ORGANIZATION_EXPIRING', title: 'Your verified permit or licence expires soon', message: 'Submit current renewal evidence on your Verification page.', link: links.verification(org.type) });
      await notifyAdmins(tx, { type: 'ORGANIZATION_EXPIRING', title: 'Organisation permit expires soon', message: org.name + ' has a permit or licence expiring within 30 days.', link: links.adminOrganisation(id) });
    });
  }
  const lapsed = await prisma.organization.findMany({
    where: { verificationStatus: 'VERIFIED', verificationExpiresAt: { lt: now } },
    select: { id: true, type: true, name: true },
  });
  let expired = 0;
  for (const org of lapsed) {
    await prisma.$transaction(async (tx) => {
      const result = await tx.organization.updateMany({ where: { id: org.id, verificationStatus: 'VERIFIED', verificationExpiresAt: { lt: now } },
        data: { verificationStatus: 'EXPIRED' } });
      if (!result.count) return;
      await tx.organizationVerificationCheck.updateMany({ where: { organizationId: org.id, expiresAt: { lt: now } }, data: { status: 'EXPIRED' } });
      expired++;
      await audit(tx, { actorId: null, action: 'organization.expired', entityType: 'Organization', entityId: org.id, metadata: { reason: 'permit_or_licence_expired' } });
      await notifyOrganization(tx, org.id, {
        type: 'ORGANIZATION_EXPIRED', title: 'Your verification has expired',
        message: 'The permit or licence your verification relied on has expired. Add the renewed document and resubmit.', link: links.verification(org.type),
      });
      await notifyAdmins(tx, { type: 'ORGANIZATION_EXPIRED', title: 'Organisation verification expired', message: `${org.name}’s permit or licence has expired.`, link: links.adminOrganisation(org.id) });
      await raiseAlert(tx, {
        organizationId: org.id, kind: 'EXPIRED_PERMIT', fingerprint: 'expired',
        summary: `${org.name}’s operating permit or licence has expired. This is not a finding of fraud.`,
        evidence: { reason: 'permit_or_licence_expired' },
      });
    });
  }
  return expired;
}

/**
 * The CBO profile sections beyond basic details: subcounty, parish, governance and leadership.
 * Verification fields are never editable by the organisation itself.
 */
export async function updateProfileSections(input: z.infer<typeof profileSectionsBody>, user: OrgUser, ip?: string) {
  const { leadership, ...rest } = input;
  await prisma.organization.update({
    where: { id: user.organizationId },
    data: { ...rest, ...(leadership !== undefined && { leadership: leadership as Prisma.InputJsonValue }) },
  });
  await audit(prisma, { actorId: user.id, action: 'organization.profile_updated', entityType: 'Organization', entityId: user.organizationId, ipAddress: ip, metadata: { fields: Object.keys(input) } });
  return getMyOrganization(user);
}
