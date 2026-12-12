import type { WorkflowEventType } from '@prisma/client';
import type { Db } from '../lib/prisma.js';
import { invalidState, notFound } from '../utils/errors.js';
import { pageArgs, pageMeta, listQuery } from '../utils/pagination.js';
import { prisma } from '../lib/prisma.js';
import type { OrgUser } from '../types/auth.js';
import { z } from 'zod';

export interface WorkflowInput {
  type: WorkflowEventType;
  idempotencyKey: string;
  organizationId: string;
  actorId?: string | null;
  supportRequestId?: string | null;
  referralId?: string | null;
  reportId?: string | null;
  task?: { kind: string; dueAt?: Date | null; idempotencyKey: string };
}

/** Inserts the event once. A repeated key, including a retried request, leaves the existing row in place. */
export async function recordWorkflowEvent(db: Db, event: WorkflowInput) {
  const existing = await db.workflowEvent.findUnique({ where: { idempotencyKey: event.idempotencyKey }, select: { id: true } });
  const row = existing ?? await db.workflowEvent.create({
    data: {
      type: event.type,
      idempotencyKey: event.idempotencyKey,
      organizationId: event.organizationId,
      actorId: event.actorId ?? null,
      supportRequestId: event.supportRequestId ?? null,
      referralId: event.referralId ?? null,
      reportId: event.reportId ?? null,
    },
    select: { id: true },
  });
  if (event.task) {
    const task = await db.automationTask.findUnique({ where: { idempotencyKey: event.task.idempotencyKey }, select: { id: true } });
    if (!task) {
      await db.automationTask.create({
        data: {
          organizationId: event.organizationId,
          supportRequestId: event.supportRequestId ?? null,
          referralId: event.referralId ?? null,
          kind: event.task.kind,
          dueAt: event.task.dueAt ?? null,
          idempotencyKey: event.task.idempotencyKey,
        },
      });
    }
  }
  return row;
}

export const taskListQuery = listQuery(['dueAt', 'createdAt'], 'dueAt').extend({
  status: z.enum(['PENDING', 'DONE', 'CANCELLED']).optional(),
});

export async function listAutomationTasks(q: z.infer<typeof taskListQuery>, user: OrgUser) {
  const where = { organizationId: user.organizationId, ...(q.status && { status: q.status }) };
  const [items, total] = await Promise.all([
    prisma.automationTask.findMany({
      where,
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q),
      select: { id: true, kind: true, status: true, dueAt: true, supportRequestId: true, referralId: true, createdAt: true },
    }),
    prisma.automationTask.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

export async function updateAutomationTask(id: string, status: 'DONE' | 'CANCELLED', user: OrgUser) {
  const task = await prisma.automationTask.findFirst({ where: { id, organizationId: user.organizationId } });
  if (!task) throw notFound('Follow-up');
  if (task.status !== 'PENDING') throw invalidState('This follow-up is already closed');
  return prisma.automationTask.update({
    where: { id },
    data: { status, ...(status === 'CANCELLED' && { cancelledById: user.id }) },
    select: { id: true, status: true, kind: true, dueAt: true },
  });
}
