import { assertOwnFiles } from './file.service.js';
// Services offered by an organisation (the `Service` model). Named "offering" to avoid
// confusion with the service layer itself.
import type { Prisma } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { badRequest, notFound } from '../utils/errors.js';
import { audit } from './audit.service.js';
import { capacitySnapshot } from './capacityReporting.service.js';
import { mustHideExactLocation, publicPoint } from '../utils/location.js';
import type { AuthUser, OrgUser } from '../types/auth.js';
import type { createServiceBody, serviceListQuery, updateServiceBody } from '../validators/organization.validators.js';

/**
 * When a newly added or changed service makes the organisation sensitive (shelter, protection and
 * similar), its public map point is moved to a general area so the exact location stops being shown.
 */
async function protectLocation(organizationId: string) {
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { type: true, latitude: true, longitude: true, locationVisibility: true, services: { where: { isActive: true }, select: { category: true } } },
  });
  if (!org || org.latitude === null || org.longitude === null || org.locationVisibility !== 'EXACT') return;
  if (!mustHideExactLocation(org.type, org.services.map((s) => s.category))) return;
  await prisma.organization.update({ where: { id: organizationId }, data: publicPoint(org.latitude, org.longitude, 'APPROXIMATE', true) });
}

/**
 * Counselling services must say what kinds of counselling they offer and how (in person, remote) so
 * the directory can match them; other services carry neither.
 */
function counsellingFields(
  category: string,
  types: Prisma.ServiceCreateInput['counsellingTypes'] | undefined,
  modes: Prisma.ServiceCreateInput['deliveryModes'] | undefined,
) {
  if (category !== 'COUNSELLING') return { counsellingTypes: [], deliveryModes: [] };
  const t = Array.isArray(types) ? types : [];
  const m = Array.isArray(modes) ? modes : [];
  if (t.length === 0) throw badRequest('Choose the kinds of counselling this service offers', { field: 'counsellingTypes' });
  if (m.length === 0) throw badRequest('Say whether counselling is in person, remote or both', { field: 'deliveryModes' });
  return { counsellingTypes: t, deliveryModes: m };
}

export async function createOffering(input: z.infer<typeof createServiceBody>, user: OrgUser, ip?: string) {
  const documentIds = await assertOwnFiles(prisma, user.organizationId, input.documentIds, 'SERVICE');
  const service = await prisma.service.create({
    data: { ...input, documentIds, ...counsellingFields(input.category, input.counsellingTypes, input.deliveryModes), organizationId: user.organizationId },
  });
  await protectLocation(user.organizationId);
  await audit(prisma, { actorId: user.id, action: 'service.created', entityType: 'Service', entityId: service.id, ipAddress: ip });
  return service;
}

/** Without organizationId, members see their own organisation's services; admins see all. */
export async function listOfferings(q: z.infer<typeof serviceListQuery>, user: AuthUser) {
  const ownOrg = q.organizationId === undefined || q.organizationId === user.organizationId;
  const where: Prisma.ServiceWhereInput = {
    category: q.category,
    ...(q.organizationId
      ? { organizationId: q.organizationId }
      : user.organizationId ? { organizationId: user.organizationId } : {}),
    // Other organisations' inactive services, and unverified organisations, stay hidden.
    ...(!(ownOrg && q.includeInactive) && { isActive: true }),
    ...(!ownOrg && user.role !== 'ADMIN' && { organization: { verificationStatus: 'VERIFIED' } }),
  };
  return prisma.service.findMany({ where, orderBy: [{ category: 'asc' }, { name: 'asc' }], include: { organization: { select: { id: true, name: true, type: true } } } });
}

async function ownedOffering(id: string, user: OrgUser) {
  const service = await prisma.service.findFirst({ where: { id, organizationId: user.organizationId } });
  if (!service) throw notFound('Service');
  return service;
}

export async function updateOffering(id: string, input: z.infer<typeof updateServiceBody>, user: OrgUser, ip?: string) {
  const reportsCapacity = input.availableCapacity !== undefined || input.availability !== undefined;
  const service = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Service" WHERE id = ${id} AND "organizationId" = ${user.organizationId} FOR UPDATE`;
    const current = await tx.service.findFirst({ where: { id, organizationId: user.organizationId } });
    if (!current) throw notFound('Service');
    const documentIds = input.documentIds ? await assertOwnFiles(tx, user.organizationId, input.documentIds, 'SERVICE') : undefined;
    const updated = await tx.service.update({ where: { id }, data: {
      ...input, documentIds, ...(reportsCapacity && { capacityReportedAt: new Date() }),
      ...counsellingFields(input.category ?? current.category, input.counsellingTypes ?? current.counsellingTypes, input.deliveryModes ?? current.deliveryModes),
    } });
    if (reportsCapacity) await audit(tx, { actorId: user.id, action: 'capacity.reported', entityType: 'Service', entityId: id, ipAddress: ip,
      metadata: { previous: capacitySnapshot(current), current: capacitySnapshot(updated) } });
    return updated;
  });
  await protectLocation(user.organizationId);
  await audit(prisma, { actorId: user.id, action: 'service.updated', entityType: 'Service', entityId: id, ipAddress: ip });
  return service;
}

export async function deleteOffering(id: string, user: OrgUser, ip?: string) {
  await ownedOffering(id, user);
  await prisma.service.delete({ where: { id } });
  await audit(prisma, { actorId: user.id, action: 'service.deleted', entityType: 'Service', entityId: id, ipAddress: ip });
}
