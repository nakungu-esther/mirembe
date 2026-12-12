import type { AiInteractionStatus, Prisma } from '@prisma/client';
import { prisma, type Db } from '../lib/prisma.js';

/** Records that a call was attempted. The case text and the provider key are not stored. */
export async function logAiInteraction(db: Db, entry: {
  actorId: string;
  organizationId?: string | null;
  purpose: string;
  model?: string | null;
  status: AiInteractionStatus;
  durationMs?: number | null;
  recordRefs: Prisma.InputJsonValue;
}) {
  return db.aiInteraction.create({
    data: {
      actorId: entry.actorId,
      organizationId: entry.organizationId ?? null,
      purpose: entry.purpose,
      model: entry.model ?? null,
      status: entry.status,
      durationMs: entry.durationMs ?? null,
      recordRefs: entry.recordRefs,
    },
    select: { id: true, status: true, purpose: true, model: true, durationMs: true, createdAt: true },
  });
}

export async function aiActivitySummary() {
  const [grouped, recent] = await Promise.all([
    prisma.aiInteraction.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.aiInteraction.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, purpose: true, status: true, model: true, durationMs: true, recordRefs: true, createdAt: true, organization: { select: { id: true, name: true } } },
    }),
  ]);
  return {
    counts: grouped.map((row) => ({ status: row.status, count: row._count._all })),
    recent,
  };
}
