import type { Prisma } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { audit } from './audit.service.js';
import { hashPassword, revokeAllForUser } from './auth.service.js';
import type { AuthUser } from '../types/auth.js';
import type { createUserBody, updateUserBody, userListQuery } from '../validators/organization.validators.js';

const userSelect = {
  id: true, email: true, fullName: true, role: true, isActive: true, lastLoginAt: true, createdAt: true,
  organization: { select: { id: true, name: true, type: true, verificationStatus: true } },
} satisfies Prisma.UserSelect;

export async function listUsers(q: z.infer<typeof userListQuery>) {
  const where: Prisma.UserWhereInput = {
    role: q.role,
    organizationId: q.organizationId,
    isActive: q.isActive,
    ...(q.search && { OR: [{ fullName: { contains: q.search, mode: 'insensitive' } }, { email: { contains: q.search, mode: 'insensitive' } }] }),
  };
  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q), select: userSelect }),
    prisma.user.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total) };
}

export async function createUser(input: z.infer<typeof createUserBody>, actor: AuthUser, ip?: string) {
  if (await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } })) throw conflict('An account with this email already exists');
  if (input.organizationId) {
    const org = await prisma.organization.findUnique({ where: { id: input.organizationId }, select: { type: true } });
    if (!org) throw badRequest('Organisation not found');
    if (org.type !== input.role) throw badRequest(`A ${input.role} user must belong to a ${input.role} organisation`);
  }
  const { password, ...rest } = input;
  const user = await prisma.user.create({ data: { ...rest, passwordHash: await hashPassword(password) }, select: userSelect });
  await audit(prisma, { actorId: actor.id, action: 'user.created', entityType: 'User', entityId: user.id, ipAddress: ip, metadata: { role: user.role } });
  return user;
}

export async function updateUser(id: string, input: z.infer<typeof updateUserBody>, actor: AuthUser, ip?: string) {
  if (id === actor.id && input.isActive === false) throw badRequest('You cannot deactivate your own account');
  const existing = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw notFound('User');
  const user = await prisma.user.update({ where: { id }, data: input, select: userSelect });
  // Deactivation also ends every session the user has open.
  if (input.isActive === false) await revokeAllForUser(id);
  await audit(prisma, { actorId: actor.id, action: input.isActive === false ? 'user.deactivated' : 'user.updated', entityType: 'User', entityId: id, ipAddress: ip, metadata: { ...input } });
  return user;
}
