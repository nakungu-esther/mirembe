import type { Prisma } from '@prisma/client';
import { prisma, type Db } from '../lib/prisma.js';
import { listQuery, pageArgs, pageMeta } from '../utils/pagination.js';
import { z } from 'zod';

export interface AuditEntry {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}

/** Records an important action. Pass the transaction client so the log commits with the change. */
export async function audit(db: Db, entry: AuditEntry) {
  await db.auditLog.create({
    data: {
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      metadata: entry.metadata,
      ipAddress: entry.ipAddress ?? null,
    },
  });
}

export const auditListQuery = listQuery(['createdAt', 'action'], 'createdAt').extend({
  entityType: z.string().optional(),
  entityId: z.string().optional(),
  actorId: z.string().optional(),
  action: z.string().optional(),
});

export async function listAuditLogs(q: z.infer<typeof auditListQuery>) {
  const where: Prisma.AuditLogWhereInput = {
    entityType: q.entityType,
    entityId: q.entityId,
    actorId: q.actorId,
    action: q.action ? { contains: q.action, mode: 'insensitive' } : undefined,
  };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { [q.sortBy]: q.sortOrder },
      ...pageArgs(q),
      include: { actor: { select: { id: true, fullName: true, role: true } } },
    }),
    prisma.auditLog.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}
