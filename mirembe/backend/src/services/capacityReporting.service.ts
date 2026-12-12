import type { Prisma, ServiceAvailability } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { notFound } from '../utils/errors.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import type { OrgUser } from '../types/auth.js';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export function capacityFreshness(reportedAt: Date | null, now = new Date()) {
  if (!reportedAt) return 'UNCONFIRMED' as const;
  return now.getTime() - reportedAt.getTime() > WEEK_MS ? 'STALE' as const : 'CURRENT' as const;
}

export type CapacitySnapshot = { availableCapacity: number | null; availability: ServiceAvailability };
export function capacitySnapshot(value: CapacitySnapshot): CapacitySnapshot {
  return { availableCapacity: value.availableCapacity, availability: value.availability };
}

export async function capacityHistory(user: OrgUser, page: { page: number; pageSize: number }, serviceId?: string) {
  if (serviceId && !(await prisma.service.findFirst({ where: { id: serviceId, organizationId: user.organizationId }, select: { id: true } }))) {
    throw notFound('Service');
  }
  const where: Prisma.AuditLogWhereInput = {
    entityType: serviceId ? 'Service' : 'Organization',
    entityId: serviceId ?? user.organizationId,
    action: 'capacity.reported',
  };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(page), select: {
      id: true, createdAt: true, metadata: true, actor: { select: { fullName: true } },
    } }),
    prisma.auditLog.count({ where }),
  ]);
  return { items, meta: pageMeta(page, total) };
}
