// Services offered by an organisation (the `Service` model). Named "offering" to avoid
// confusion with the service layer itself.
import type { Prisma } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { notFound } from '../utils/errors.js';
import { audit } from './audit.service.js';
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

export async function createOffering(input: z.infer<typeof createServiceBody>, user: OrgUser, ip?: string) {
  const service = await prisma.service.create({ data: { ...input, organizationId: user.organizationId } });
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
  await ownedOffering(id, user);
  const service = await prisma.service.update({ where: { id }, data: input });
  await protectLocation(user.organizationId);
  await audit(prisma, { actorId: user.id, action: 'service.updated', entityType: 'Service', entityId: id, ipAddress: ip });
  return service;
}

export async function deleteOffering(id: string, user: OrgUser, ip?: string) {
  await ownedOffering(id, user);
  await prisma.service.delete({ where: { id } });
  await audit(prisma, { actorId: user.id, action: 'service.deleted', entityType: 'Service', entityId: id, ipAddress: ip });
}
