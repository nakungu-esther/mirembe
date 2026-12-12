import type { Prisma } from '@prisma/client';
import { prisma, type Db } from '../lib/prisma.js';
import { notFound } from '../utils/errors.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';

export interface NotificationInput {
  type: string;
  title: string;
  message: string;
  link?: string;
}

/** Notifies every active user of an organisation (e.g. a CBO when an NGO responds). */
export async function notifyOrganization(db: Db, organizationId: string, n: NotificationInput) {
  const users = await db.user.findMany({ where: { organizationId, isActive: true }, select: { id: true } });
  if (users.length === 0) return;
  await db.notification.createMany({ data: users.map((u) => ({ userId: u.id, ...n })) });
}

/** Notifies every active administrator. */
export async function notifyAdmins(db: Db, n: NotificationInput) {
  const admins = await db.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true } });
  if (admins.length === 0) return;
  await db.notification.createMany({ data: admins.map((u) => ({ userId: u.id, ...n })) });
}

export async function listNotifications(userId: string, q: { page: number; pageSize: number; unreadOnly: boolean }) {
  const where: Prisma.NotificationWhereInput = { userId, ...(q.unreadOnly && { readAt: null }) };
  const [items, total, unread] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { items, meta: { ...pageMeta(q, total), unread } };
}

export async function markRead(userId: string, id: string) {
  // Scoped by userId: a user can never touch someone else's notification.
  const result = await prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
  if (result.count === 0) {
    const exists = await prisma.notification.findFirst({ where: { id, userId }, select: { id: true } });
    if (!exists) throw notFound('Notification');
  }
}

export async function markAllRead(userId: string) {
  const result = await prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  return result.count;
}
