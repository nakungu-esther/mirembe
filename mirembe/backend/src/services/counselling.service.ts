// Counselling at rehabilitation centres: counsellors, their assignment to cases, sessions and
// confidential notes.
//
// Access rules:
// - Everything here is scoped to the caller's own organisation (the rehabilitation centre). The
//   routes admit only verified REHABILITATION_CENTRE users.
// - Session lists carry scheduling and attendance only. Note bodies are returned by listNotes alone,
//   and every call to it is written to the audit log.
// - CBOs and referring organisations get counsellingSummary(): counts and dates, never notes or
//   the counsellor's identity.
// - Administrators review counsellors' professional credentials; they cannot read notes.
import type { CounsellingSessionStatus, CredentialStatus, InterventionStatus, Prisma } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { assertNotesConfigured, decryptNote, encryptNote } from '../lib/noteCrypto.js';
import { logger } from '../lib/logger.js';
import { badRequest, invalidState, notFound } from '../utils/errors.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { audit } from './audit.service.js';
import type { AuthUser, OrgUser } from '../types/auth.js';
import type {
  adminCounsellorListQuery, assignCounsellorBody, counsellingCaseListQuery, counsellorListQuery, createCounsellorBody, createNoteBody,
  createSessionBody, reviewCredentialBody, sessionListQuery, updateCounsellorBody, updateSessionBody,
} from '../validators/counselling.validators.js';

const CLOSED_INTERVENTION: InterventionStatus[] = ['COMPLETED', 'UNSUCCESSFUL'];
const FINAL_SESSION: CounsellingSessionStatus[] = ['COMPLETED', 'MISSED', 'CANCELLED'];

// ---------- Counsellors ----------

/** Registration details present → waiting for an administrator; absent → nothing to verify. */
const credentialFor = (body?: string | null, number?: string | null): CredentialStatus => (body && number ? 'UNVERIFIED' : 'NOT_PROVIDED');

const counsellorSelect = {
  id: true, fullName: true, email: true, phone: true, qualifications: true, specialisations: true, deliveryModes: true,
  availability: true, availabilityNote: true, registrationBody: true, registrationNumber: true, credentialStatus: true,
  credentialReviewNote: true, credentialReviewedAt: true, isActive: true, createdAt: true, updatedAt: true,
} satisfies Prisma.CounsellorSelect;

export async function listCounsellors(q: z.infer<typeof counsellorListQuery>, user: OrgUser) {
  const counsellors = await prisma.counsellor.findMany({
    where: {
      organizationId: user.organizationId,
      ...(!q.includeInactive && { isActive: true }),
      ...(q.specialisation && { specialisations: { has: q.specialisation } }),
    },
    orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }],
    select: {
      ...counsellorSelect,
      _count: { select: { interventions: { where: { status: { notIn: CLOSED_INTERVENTION } } } } },
    },
  });
  return counsellors.map(({ _count, ...c }) => ({ ...c, activeCases: _count.interventions }));
}

async function ownedCounsellor(id: string, user: OrgUser) {
  const c = await prisma.counsellor.findFirst({ where: { id, organizationId: user.organizationId } });
  if (!c) throw notFound('Counsellor');
  return c;
}

export async function getCounsellor(id: string, user: OrgUser) {
  await ownedCounsellor(id, user);
  return prisma.counsellor.findUniqueOrThrow({ where: { id }, select: counsellorSelect });
}

export async function createCounsellor(input: z.infer<typeof createCounsellorBody>, user: OrgUser, ip?: string) {
  const counsellor = await prisma.counsellor.create({
    data: { ...input, organizationId: user.organizationId, credentialStatus: credentialFor(input.registrationBody, input.registrationNumber) },
    select: counsellorSelect,
  });
  await audit(prisma, { actorId: user.id, action: 'counsellor.created', entityType: 'Counsellor', entityId: counsellor.id, ipAddress: ip });
  return counsellor;
}

export async function updateCounsellor(id: string, input: z.infer<typeof updateCounsellorBody>, user: OrgUser, ip?: string) {
  const current = await ownedCounsellor(id, user);
  const body = input.registrationBody === undefined ? current.registrationBody : input.registrationBody;
  const number = input.registrationNumber === undefined ? current.registrationNumber : input.registrationNumber;
  if (Boolean(body) !== Boolean(number)) {
    throw badRequest('Give both the registration body and the registration number, or neither', { field: 'registrationNumber' });
  }
  // A changed registration has not been checked, whatever its previous status was.
  const registrationChanged = body !== current.registrationBody || number !== current.registrationNumber;
  const data: Prisma.CounsellorUpdateInput = {
    ...input,
    ...(registrationChanged && {
      credentialStatus: credentialFor(body, number), credentialReviewNote: null, credentialReviewedAt: null, credentialReviewedBy: { disconnect: true },
    }),
  };
  const updated = await prisma.counsellor.update({ where: { id }, data, select: counsellorSelect });
  const action = input.isActive === false && current.isActive ? 'counsellor.deactivated' : input.isActive === true && !current.isActive ? 'counsellor.activated' : 'counsellor.updated';
  await audit(prisma, { actorId: user.id, action, entityType: 'Counsellor', entityId: id, ipAddress: ip, metadata: { registrationChanged } });
  return updated;
}

// ---------- Credential review (administrators) ----------

export async function listCounsellorsForReview(q: z.infer<typeof adminCounsellorListQuery>) {
  const where: Prisma.CounsellorWhereInput = q.credentialStatus ? { credentialStatus: q.credentialStatus } : { credentialStatus: { not: 'NOT_PROVIDED' } };
  const [items, total] = await Promise.all([
    prisma.counsellor.findMany({
      where,
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q),
      // What is needed to check a registration with the issuing body; no case or session data.
      select: {
        id: true, fullName: true, qualifications: true, specialisations: true, registrationBody: true, registrationNumber: true,
        credentialStatus: true, credentialReviewNote: true, credentialReviewedAt: true, isActive: true, updatedAt: true,
        organization: { select: { id: true, name: true, district: true } },
        credentialReviewedBy: { select: { id: true, fullName: true } },
      },
    }),
    prisma.counsellor.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

export async function reviewCredential(id: string, input: z.infer<typeof reviewCredentialBody>, admin: AuthUser, ip?: string) {
  const c = await prisma.counsellor.findUnique({ where: { id }, select: { credentialStatus: true } });
  if (!c) throw notFound('Counsellor');
  if (c.credentialStatus === 'NOT_PROVIDED') throw invalidState('This counsellor has no registration details to verify');
  // Guarded on the status that was read, so two administrators cannot both decide.
  const { count } = await prisma.counsellor.updateMany({
    where: { id, credentialStatus: c.credentialStatus },
    data: { credentialStatus: input.status, credentialReviewNote: input.note ?? null, credentialReviewedAt: new Date(), credentialReviewedById: admin.id },
  });
  if (count === 0) throw invalidState('The credential changed while you were reviewing it. Reload and try again.');
  await audit(prisma, { actorId: admin.id, action: 'counsellor.credential_reviewed', entityType: 'Counsellor', entityId: id, ipAddress: ip, metadata: { from: c.credentialStatus, to: input.status } });
  return prisma.counsellor.findUniqueOrThrow({ where: { id }, select: { id: true, credentialStatus: true, credentialReviewNote: true, credentialReviewedAt: true } });
}

// ---------- Cases (the centre's interventions) ----------

type SessionLite = { status: CounsellingSessionStatus; scheduledAt: Date; isFollowUp: boolean };

/** Counts and dates only: what a CBO or referring organisation may see about counselling progress. */
export function counsellingSummary(sessions: SessionLite[], counsellorAssigned: boolean) {
  const now = Date.now();
  const count = (s: CounsellingSessionStatus) => sessions.filter((x) => x.status === s).length;
  const completed = sessions.filter((s) => s.status === 'COMPLETED').map((s) => s.scheduledAt.getTime());
  const upcoming = sessions.filter((s) => s.status === 'SCHEDULED' && s.scheduledAt.getTime() >= now).map((s) => s.scheduledAt.getTime());
  return {
    counsellorAssigned,
    sessionsCompleted: count('COMPLETED'),
    sessionsScheduled: count('SCHEDULED'),
    sessionsMissed: count('MISSED'),
    followUpsScheduled: sessions.filter((s) => s.status === 'SCHEDULED' && s.isFollowUp).length,
    lastSessionAt: completed.length ? new Date(Math.max(...completed)) : null,
    nextSessionAt: upcoming.length ? new Date(Math.min(...upcoming)) : null,
  };
}

const caseSupportRequest = {
  select: { id: true, referenceNumber: true, title: true, category: true, urgency: true, district: true, community: true, cbo: { select: { id: true, name: true } } },
} satisfies Prisma.SupportRequestDefaultArgs;

export async function listCases(q: z.infer<typeof counsellingCaseListQuery>, user: OrgUser) {
  const where: Prisma.InterventionWhereInput = {
    ngoId: user.organizationId,
    ...(q.unassigned && { counsellorId: null }),
    ...(q.counsellorId && { counsellorId: q.counsellorId }),
  };
  const [rows, total] = await Promise.all([
    prisma.intervention.findMany({
      where,
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q),
      select: {
        id: true, status: true, progress: true, assistanceProvided: true, startDate: true, updatedAt: true,
        counsellor: { select: { id: true, fullName: true, isActive: true } },
        sessions: { select: { status: true, scheduledAt: true, isFollowUp: true } },
        referral: { select: { id: true, supportRequest: caseSupportRequest } },
      },
    }),
    prisma.intervention.count({ where }),
  ]);
  const items = rows.map(({ sessions, ...r }) => ({ ...r, counselling: counsellingSummary(sessions, r.counsellor !== null) }));
  return { items, meta: pageMeta(q, total) };
}

async function ownedCase(id: string, user: OrgUser) {
  const intervention = await prisma.intervention.findFirst({ where: { id, ngoId: user.organizationId }, select: { id: true, status: true, counsellorId: true } });
  if (!intervention) throw notFound('Case');
  return intervention;
}

const sessionSelect = {
  id: true, type: true, deliveryMode: true, scheduledAt: true, durationMinutes: true, isFollowUp: true, status: true, completedAt: true, createdAt: true,
  counsellor: { select: { id: true, fullName: true } },
  createdBy: { select: { id: true, fullName: true } },
  _count: { select: { notes: true } },
} satisfies Prisma.CounsellingSessionSelect;

export async function getCase(id: string, user: OrgUser) {
  await ownedCase(id, user);
  const c = await prisma.intervention.findUniqueOrThrow({
    where: { id },
    select: {
      id: true, status: true, progress: true, assistanceProvided: true, description: true, startDate: true, completionDate: true, outcome: true, updatedAt: true,
      counsellor: { select: { id: true, fullName: true, isActive: true, specialisations: true, deliveryModes: true } },
      sessions: { orderBy: { scheduledAt: 'desc' }, select: sessionSelect },
      referral: {
        select: {
          id: true, createdAt: true, respondedAt: true,
          supportRequest: { select: { ...caseSupportRequest.select, description: true, peopleAffected: true, requiredServices: true } },
        },
      },
    },
  });
  const { sessions, ...rest } = c;
  return {
    ...rest,
    counselling: counsellingSummary(sessions, c.counsellor !== null),
    sessions: sessions.map(({ _count, ...s }) => ({ ...s, noteCount: _count.notes })),
  };
}

async function activeCounsellor(id: string, user: OrgUser) {
  const c = await prisma.counsellor.findFirst({ where: { id, organizationId: user.organizationId }, select: { id: true, isActive: true, fullName: true } });
  if (!c) throw notFound('Counsellor');
  if (!c.isActive) throw invalidState(`${c.fullName} is deactivated. Reactivate the counsellor first.`);
  return c;
}

export async function assignCounsellor(id: string, input: z.infer<typeof assignCounsellorBody>, user: OrgUser, ip?: string) {
  const current = await ownedCase(id, user);
  if (CLOSED_INTERVENTION.includes(current.status)) throw invalidState('This case is closed');
  if (input.counsellorId) await activeCounsellor(input.counsellorId, user);
  await prisma.intervention.update({ where: { id }, data: { counsellorId: input.counsellorId } });
  await audit(prisma, {
    actorId: user.id, action: input.counsellorId ? 'counselling.counsellor_assigned' : 'counselling.counsellor_unassigned',
    entityType: 'Intervention', entityId: id, ipAddress: ip, metadata: { from: current.counsellorId, to: input.counsellorId },
  });
  return getCase(id, user);
}

// ---------- Sessions ----------

export async function createSession(caseId: string, input: z.infer<typeof createSessionBody>, user: OrgUser, ip?: string) {
  const current = await ownedCase(caseId, user);
  if (CLOSED_INTERVENTION.includes(current.status)) throw invalidState('This case is closed; sessions can no longer be scheduled');
  const counsellorId = input.counsellorId ?? current.counsellorId;
  if (!counsellorId) throw badRequest('Assign a counsellor to the case, or choose one for this session', { field: 'counsellorId' });
  await activeCounsellor(counsellorId, user);
  const session = await prisma.counsellingSession.create({
    data: { ...input, counsellorId, interventionId: caseId, createdById: user.id },
    select: sessionSelect,
  });
  await audit(prisma, { actorId: user.id, action: 'counselling.session_scheduled', entityType: 'CounsellingSession', entityId: session.id, ipAddress: ip, metadata: { caseId, followUp: input.isFollowUp } });
  const { _count, ...s } = session;
  return { ...s, noteCount: _count.notes };
}

async function ownedSession(id: string, user: OrgUser) {
  const s = await prisma.counsellingSession.findFirst({ where: { id, intervention: { ngoId: user.organizationId } }, select: { id: true, status: true, interventionId: true } });
  if (!s) throw notFound('Session');
  return s;
}

export async function updateSession(id: string, input: z.infer<typeof updateSessionBody>, user: OrgUser, ip?: string) {
  const current = await ownedSession(id, user);
  if (FINAL_SESSION.includes(current.status)) throw invalidState('This session has been closed and can no longer be changed');
  const completing = input.status === 'COMPLETED';
  const session = await prisma.counsellingSession.update({
    where: { id },
    data: { ...input, ...(completing && { completedAt: new Date() }) },
    select: sessionSelect,
  });
  await audit(prisma, { actorId: user.id, action: 'counselling.session_updated', entityType: 'CounsellingSession', entityId: id, ipAddress: ip, metadata: { from: current.status, to: session.status } });
  const { _count, ...s } = session;
  return { ...s, noteCount: _count.notes };
}

// ---------- Confidential notes ----------

export async function addNote(sessionId: string, input: z.infer<typeof createNoteBody>, user: OrgUser, ip?: string) {
  assertNotesConfigured();
  await ownedSession(sessionId, user);
  const note = await prisma.counsellingNote.create({
    data: { sessionId, authorId: user.id, encryptedBody: encryptNote(input.body) },
    select: { id: true, createdAt: true, author: { select: { id: true, fullName: true } } },
  });
  // The note's content is never written to the audit log or to application logs.
  await audit(prisma, { actorId: user.id, action: 'counselling.note_created', entityType: 'CounsellingSession', entityId: sessionId, ipAddress: ip, metadata: { noteId: note.id } });
  return { ...note, body: input.body };
}

export async function listNotes(sessionId: string, user: OrgUser, ip?: string) {
  assertNotesConfigured();
  await ownedSession(sessionId, user);
  const notes = await prisma.counsellingNote.findMany({
    where: { sessionId },
    orderBy: { createdAt: 'asc' },
    select: { id: true, createdAt: true, encryptedBody: true, author: { select: { id: true, fullName: true } } },
  });
  await audit(prisma, { actorId: user.id, action: 'counselling.notes_viewed', entityType: 'CounsellingSession', entityId: sessionId, ipAddress: ip, metadata: { count: notes.length } });
  return notes.map(({ encryptedBody, ...n }) => {
    try {
      return { ...n, body: decryptNote(encryptedBody) };
    } catch (err) {
      // A wrong key or a damaged record: say so without exposing anything about the stored value.
      logger.error({ err: (err as Error).message, noteId: n.id }, 'Counselling note could not be decrypted');
      return { ...n, body: null, unreadable: true as const };
    }
  });
}

/**
 * The centre's sessions across all cases: scheduling and attendance only, never note content.
 * Without filters: scheduled sessions from now on, soonest first.
 */
export async function listSessions(q: z.infer<typeof sessionListQuery>, user: OrgUser) {
  const now = new Date();
  const status: CounsellingSessionStatus[] = q.overdue ? ['SCHEDULED'] : (q.status ?? ['SCHEDULED']);
  // Overdue: scheduled before now. No status given: upcoming, from now on.
  const from = q.overdue ? undefined : (q.from ?? (q.status ? undefined : now));
  const to = q.overdue ? now : q.to;
  const and: Prisma.CounsellingSessionWhereInput[] = [{ intervention: { ngoId: user.organizationId } }, { status: { in: status } }];
  if (from || to) and.push({ scheduledAt: { ...(from && { gte: from }), ...(to && { lt: to }) } });
  if (q.counsellorId) and.push({ counsellorId: q.counsellorId });
  if (q.followUp) and.push({ isFollowUp: true });
  const where: Prisma.CounsellingSessionWhereInput = { AND: and };
  const upcoming = !q.overdue && status.every((s) => s === 'SCHEDULED');
  const [rows, total] = await Promise.all([
    prisma.counsellingSession.findMany({
      where,
      orderBy: { scheduledAt: upcoming ? 'asc' : 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      select: { ...sessionSelect, intervention: { select: { id: true, status: true, referral: { select: { supportRequest: { select: { referenceNumber: true, title: true } } } } } } },
    }),
    prisma.counsellingSession.count({ where }),
  ]);
  return { items: rows.map(({ _count, ...s }) => ({ ...s, noteCount: _count.notes })), meta: pageMeta(q, total) };
}
