import type { InterventionStatus, Prisma } from '@prisma/client';
import type { z } from 'zod';
import { links } from '../utils/links.js';
import { prisma } from '../lib/prisma.js';
import { badRequest, conflict, invalidState, notFound } from '../utils/errors.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { directContext, directContextSelect } from './referralContext.js';
import { audit } from './audit.service.js';
import { notifyOrganization } from './notification.service.js';
import { syncRequestStatus } from './supportRequest.service.js';
import { counsellingSummary } from './counselling.service.js';
import { assertOwnFiles } from './file.service.js';
import type { OrgUser } from '../types/auth.js';
import type { createInterventionBody, interventionListQuery, updateInterventionBody } from '../validators/supportRequest.validators.js';

const FINAL: InterventionStatus[] = ['COMPLETED', 'UNSUCCESSFUL'];

export async function createIntervention(referralId: string, input: z.infer<typeof createInterventionBody>, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const referral = await tx.referral.findFirst({
      where: { id: referralId, ngoId: user.organizationId },
      include: { intervention: { select: { id: true } }, supportRequest: { select: { cboId: true, referenceNumber: true } } },
    });
    if (!referral) throw notFound('Referral');
    if (referral.status !== 'ACCEPTED') throw invalidState('Accept the referral before recording an intervention');
    if (referral.intervention) throw conflict('An intervention already exists for this referral; update it instead');
    if (FINAL.includes(input.status)) throw badRequest('Create the intervention first, then record its outcome as an update');

    const startDate = input.startDate ?? (input.status === 'NOT_STARTED' ? undefined : new Date());
    const intervention = await tx.intervention.create({
      data: {
        referralId, ngoId: user.organizationId, assistanceProvided: input.assistanceProvided, description: input.description,
        status: input.status, progress: input.progress, startDate, expectedCompletionDate: input.expectedCompletionDate,
        updates: { create: { authorId: user.id, status: input.status, progress: input.progress, note: 'Intervention created' } },
      },
    });
    if (referral.supportRequestId) await syncRequestStatus(tx, referral.supportRequestId);
    const cboId = referral.supportRequest?.cboId ?? referral.cboId;
    if (!cboId) throw invalidState('Referral owner is missing');
    await notifyOrganization(tx, cboId, {
      type: 'INTERVENTION_CREATED',
      title: 'Intervention started',
      message: `An intervention was recorded on ${referral.supportRequest?.referenceNumber ?? 'a direct referral'}: ${input.assistanceProvided}.`,
      link: referral.supportRequestId ? links.cboSupportRequest(referral.supportRequestId) : links.cboDirectReferral(referralId),
    });
    await audit(tx, { actorId: user.id, action: 'intervention.created', entityType: 'Intervention', entityId: intervention.id, ipAddress: ip });
    return intervention;
  });
}

export async function updateIntervention(id: string, input: z.infer<typeof updateInterventionBody>, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.intervention.findFirst({
      where: { id, ngoId: user.organizationId },
      include: { referral: { select: { id: true, cboId: true, supportRequestId: true, supportRequest: { select: { cboId: true, referenceNumber: true } } } } },
    });
    if (!current) throw notFound('Intervention');
    if (FINAL.includes(current.status)) throw invalidState('This intervention is closed and can no longer be updated');

    const status = input.status ?? current.status;
    let progress = input.progress ?? current.progress;
    if (status === 'COMPLETED') progress = 100;
    if (FINAL.includes(status) && !(input.outcome ?? current.outcome)) {
      throw badRequest('Record the outcome when completing or closing an intervention', { field: 'outcome' });
    }
    if (status === 'NOT_STARTED' && progress > 0) throw badRequest('An intervention that has not started cannot have progress');
    // Evidence files must be the delivering organisation's own uploads.
    const newEvidence = await assertOwnFiles(tx, user.organizationId, input.evidenceFileIds, 'INTERVENTION_EVIDENCE');

    const now = new Date();
    const updated = await tx.intervention.update({
      where: { id },
      data: {
        status,
        progress,
        assistanceProvided: input.assistanceProvided,
        description: input.description,
        outcome: input.outcome,
        challenges: input.challenges,
        evidenceSummary: input.evidenceSummary,
        expectedCompletionDate: input.expectedCompletionDate,
        evidenceFileIds: newEvidence.length ? [...new Set([...current.evidenceFileIds, ...newEvidence])] : undefined,
        // Posting an update answers any outstanding update request from the CBO.
        updateRequestedAt: null,
        updateRequestNote: null,
        startDate: input.startDate ?? (status !== 'NOT_STARTED' && !current.startDate ? now : undefined),
        completionDate: input.completionDate ?? (FINAL.includes(status) ? now : undefined),
        updates: { create: { authorId: user.id, status, progress, note: input.note } },
      },
      include: { updates: { orderBy: { createdAt: 'desc' }, take: 5 } },
    });

    const { supportRequestId, supportRequest } = current.referral;
    if (supportRequestId) await syncRequestStatus(tx, supportRequestId);
    const completed = status === 'COMPLETED' && current.status !== 'COMPLETED';
    const cboId = supportRequest?.cboId ?? current.referral.cboId;
    if (!cboId) throw invalidState('Referral owner is missing');
    await notifyOrganization(tx, cboId, {
      type: completed ? 'INTERVENTION_COMPLETED' : 'INTERVENTION_UPDATED',
      title: completed ? 'Intervention completed: confirm the outcome' : status === current.status ? 'Intervention progress update' : `Intervention ${status.toLowerCase().replaceAll('_', ' ')}`,
      message: `${supportRequest?.referenceNumber ?? 'Direct referral'}: ${progress}% · ${input.note}`,
      link: supportRequestId ? (completed ? links.cboIntervention(id) : links.cboSupportRequest(supportRequestId)) : links.cboDirectReferral(current.referral.id),
    });
    await audit(tx, { actorId: user.id, action: 'intervention.updated', entityType: 'Intervention', entityId: id, ipAddress: ip, metadata: { from: current.status, to: status, progress } });
    return updated;
  });
}

/** Every intervention on the CBO's own support requests, for intervention tracking. */
export async function listCboInterventions(q: z.infer<typeof interventionListQuery>, user: OrgUser) {
  const where: Prisma.InterventionWhereInput = {
    referral: { supportRequest: { cboId: user.organizationId } },
    ...(q.status && { status: { in: q.status } }),
  };
  const [rows, total] = await Promise.all([
    prisma.intervention.findMany({
      where,
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q),
      include: {
        ngo: { select: { id: true, name: true } },
        updates: { orderBy: { createdAt: 'desc' }, take: 3, include: { author: { select: { id: true, fullName: true } } } },
        referral: { select: { id: true, supportRequest: { select: { id: true, referenceNumber: true, title: true, status: true, district: true, community: true } } } },
        // Read only to summarise; neither the sessions nor the counsellor are returned to the CBO.
        sessions: { select: { status: true, scheduledAt: true, isFollowUp: true } },
      },
    }),
    prisma.intervention.count({ where }),
  ]);
  return {
    items: rows.map(({ sessions, counsellorId, ...r }) => ({
      ...r,
      counselling: sessions.length > 0 || counsellorId ? counsellingSummary(sessions, counsellorId !== null) : null,
    })),
    meta: pageMeta(q, total),
  };
}

export async function listInterventions(q: z.infer<typeof interventionListQuery>, user: OrgUser) {
  const where: Prisma.InterventionWhereInput = { ngoId: user.organizationId, ...(q.status && { status: { in: q.status } }) };
  const [items, total] = await Promise.all([
    prisma.intervention.findMany({
      where,
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q),
      include: {
        referral: {
          select: {
            ...directContextSelect,
            supportRequest: { select: { id: true, referenceNumber: true, title: true, district: true, community: true, urgency: true, cbo: { select: { name: true } } } },
          },
        },
      },
    }),
    prisma.intervention.count({ where }),
  ]);
  return { items: items.map((item) => ({ ...item, referral: { ...item.referral, directCase: directContext(item.referral) } })), meta: pageMeta(q, total) };
}

/** One of the caller's own interventions (NGO or rehabilitation centre), with its full history. */
export async function getIntervention(id: string, user: OrgUser) {
  const intervention = await prisma.intervention.findFirst({
    where: { id, ngoId: user.organizationId },
    include: {
      updates: { orderBy: { createdAt: 'desc' }, include: { author: { select: { id: true, fullName: true } } } },
      referral: {
        select: {
          ...directContextSelect, status: true, createdAt: true, respondedAt: true,
          supportRequest: {
            select: {
              id: true, referenceNumber: true, title: true, description: true, category: true, urgency: true, district: true, community: true,
              peopleAffected: true, status: true, cbo: { select: { id: true, name: true, phone: true, email: true } },
            },
          },
        },
      },
    },
  });
  if (!intervention) throw notFound('Intervention');
  return { ...intervention, referral: { ...intervention.referral, directCase: directContext(intervention.referral) } };
}

/**
 * One intervention on the CBO's own request, read-only: the CBO follows progress and evidence but
 * never changes the delivering organisation's record. Counselling sessions and notes are not included.
 */
export async function getCboIntervention(id: string, user: OrgUser) {
  const intervention = await prisma.intervention.findFirst({
    where: { id, referral: { supportRequest: { cboId: user.organizationId } } },
    select: {
      id: true, status: true, progress: true, assistanceProvided: true, description: true, startDate: true, expectedCompletionDate: true,
      completionDate: true, outcome: true, challenges: true, evidenceSummary: true, evidenceFileIds: true, updateRequestedAt: true,
      updateRequestNote: true, createdAt: true, updatedAt: true,
      ngo: { select: { id: true, name: true, phone: true, email: true } },
      updates: { orderBy: { createdAt: 'desc' }, select: { id: true, status: true, progress: true, note: true, createdAt: true, author: { select: { id: true, fullName: true } } } },
      referral: { select: { id: true, status: true, supportRequest: { select: { id: true, referenceNumber: true, title: true, status: true, district: true, community: true } } } },
      outcomes: { orderBy: { createdAt: 'desc' }, select: { id: true, status: true, createdAt: true } },
    },
  });
  if (!intervention) throw notFound('Intervention');
  const files = intervention.evidenceFileIds.length
    ? await prisma.storedFile.findMany({ where: { id: { in: intervention.evidenceFileIds }, deletedAt: null }, select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true } })
    : [];
  return { ...intervention, files };
}

/** The CBO asks the delivering organisation for a progress update. Notifies the organisation; changes nothing in its record. */
export async function requestInterventionUpdate(id: string, message: string, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const intervention = await tx.intervention.findFirst({
      where: { id, referral: { supportRequest: { cboId: user.organizationId } } },
      select: { id: true, status: true, ngoId: true, ngo: { select: { type: true } }, referral: { select: { supportRequest: { select: { referenceNumber: true } } } } },
    });
    if (!intervention) throw notFound('Intervention');
    if (FINAL.includes(intervention.status)) throw invalidState('This intervention is closed; there is nothing more to update');
    const updated = await tx.intervention.update({ where: { id }, data: { updateRequestedAt: new Date(), updateRequestNote: message }, select: { id: true, updateRequestedAt: true, updateRequestNote: true } });
    await notifyOrganization(tx, intervention.ngoId, {
      type: 'INTERVENTION_UPDATE_REQUESTED',
      title: 'Progress update requested',
      message: `${intervention.referral.supportRequest?.referenceNumber ?? 'Direct referral'}: ${message}`,
      link: links.providerIntervention(intervention.ngo.type, id),
    });
    await audit(tx, { actorId: user.id, action: 'intervention.update_requested', entityType: 'Intervention', entityId: id, ipAddress: ip });
    return updated;
  });
}
