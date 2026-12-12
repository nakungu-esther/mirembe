import type { InterventionStatus, Prisma } from '@prisma/client';
import type { z } from 'zod';
import { links } from '../utils/links.js';
import { prisma } from '../lib/prisma.js';
import { badRequest, conflict, invalidState, notFound } from '../utils/errors.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { audit } from './audit.service.js';
import { notifyOrganization } from './notification.service.js';
import { syncRequestStatus } from './supportRequest.service.js';
import { counsellingSummary } from './counselling.service.js';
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
        status: input.status, progress: input.progress, startDate,
        updates: { create: { authorId: user.id, status: input.status, progress: input.progress, note: 'Intervention created' } },
      },
    });
    await syncRequestStatus(tx, referral.supportRequestId);
    await notifyOrganization(tx, referral.supportRequest.cboId, {
      type: 'INTERVENTION_CREATED',
      title: 'Intervention started',
      message: `An intervention was recorded on ${referral.supportRequest.referenceNumber}: ${input.assistanceProvided}.`,
      link: links.cboSupportRequest(referral.supportRequestId),
    });
    await audit(tx, { actorId: user.id, action: 'intervention.created', entityType: 'Intervention', entityId: intervention.id, ipAddress: ip });
    return intervention;
  });
}

export async function updateIntervention(id: string, input: z.infer<typeof updateInterventionBody>, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.intervention.findFirst({
      where: { id, ngoId: user.organizationId },
      include: { referral: { select: { supportRequestId: true, supportRequest: { select: { cboId: true, referenceNumber: true } } } } },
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

    const now = new Date();
    const updated = await tx.intervention.update({
      where: { id },
      data: {
        status,
        progress,
        assistanceProvided: input.assistanceProvided,
        description: input.description,
        outcome: input.outcome,
        startDate: input.startDate ?? (status !== 'NOT_STARTED' && !current.startDate ? now : undefined),
        completionDate: input.completionDate ?? (FINAL.includes(status) ? now : undefined),
        updates: { create: { authorId: user.id, status, progress, note: input.note } },
      },
      include: { updates: { orderBy: { createdAt: 'desc' }, take: 5 } },
    });

    const { supportRequestId, supportRequest } = current.referral;
    await syncRequestStatus(tx, supportRequestId);
    await notifyOrganization(tx, supportRequest.cboId, {
      type: 'INTERVENTION_UPDATED',
      title: status === current.status ? 'Intervention progress update' : `Intervention ${status.toLowerCase().replaceAll('_', ' ')}`,
      message: `${supportRequest.referenceNumber}: ${progress}% · ${input.note}`,
      link: links.cboSupportRequest(supportRequestId),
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
            id: true,
            supportRequest: { select: { id: true, referenceNumber: true, title: true, district: true, community: true, urgency: true, cbo: { select: { name: true } } } },
          },
        },
      },
    }),
    prisma.intervention.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

/** One of the caller's own interventions (NGO or rehabilitation centre), with its full history. */
export async function getIntervention(id: string, user: OrgUser) {
  const intervention = await prisma.intervention.findFirst({
    where: { id, ngoId: user.organizationId },
    include: {
      updates: { orderBy: { createdAt: 'desc' }, include: { author: { select: { id: true, fullName: true } } } },
      referral: {
        select: {
          id: true, status: true, createdAt: true, respondedAt: true,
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
  return intervention;
}
