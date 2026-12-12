import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/prisma.js';
import { env } from '../config/env.js';
import { generateRefreshToken, hashToken, signAccessToken } from '../utils/tokens.js';
import { AppError, notFound, unauthorized } from '../utils/errors.js';
import { audit } from './audit.service.js';
import { logger } from '../lib/logger.js';
import { effectivePermissions } from './permissions.js';

export const hashPassword = (password: string) => bcrypt.hash(password, env.BCRYPT_ROUNDS);

// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 4);

export interface Session {
  userId: string;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

async function issueRefreshToken(userId: string, familyId: string) {
  const token = generateRefreshToken();
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  const record = await prisma.refreshToken.create({ data: { userId, familyId, tokenHash: hashToken(token), expiresAt } });
  return { token, expiresAt, id: record.id };
}

export async function login(email: string, password: string, ip?: string): Promise<Session> {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) {
    // Failed attempts on real accounts are audited; unknown emails are not, so the log is not an email oracle.
    if (user) await audit(prisma, { actorId: null, action: 'auth.login_failed', entityType: 'User', entityId: user.id, ipAddress: ip });
    throw unauthorized('Email or password is incorrect');
  }
  // Only revealed after a correct password, so it does not disclose which emails exist.
  if (!user.isActive) throw new AppError(403, 'ACCOUNT_DEACTIVATED', 'This account has been deactivated. Contact the Mirembe administrator.');

  const refresh = await issueRefreshToken(user.id, crypto.randomUUID());
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit(prisma, { actorId: user.id, action: 'auth.login', entityType: 'User', entityId: user.id, ipAddress: ip });
  return { userId: user.id, accessToken: signAccessToken(user.id), refreshToken: refresh.token, refreshExpiresAt: refresh.expiresAt };
}

/**
 * Rotates a refresh token: the presented token is revoked and a new one is issued in the same family.
 * If an already-revoked token is presented, it has probably been stolen and replayed, so the
 * whole family is revoked and the user must sign in again.
 */
export async function refresh(presented: string): Promise<Session> {
  const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(presented) }, include: { user: true } });
  if (!record) throw unauthorized('Session expired. Please sign in again.');

  if (record.revokedAt) {
    await prisma.refreshToken.updateMany({ where: { familyId: record.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    logger.warn({ userId: record.userId, familyId: record.familyId }, 'Refresh token reuse detected; family revoked');
    await audit(prisma, { actorId: null, action: 'auth.refresh_token_reuse', entityType: 'User', entityId: record.userId, metadata: { familyId: record.familyId } });
    throw unauthorized('Session expired. Please sign in again.');
  }
  if (record.expiresAt < new Date() || !record.user.isActive) throw unauthorized('Session expired. Please sign in again.');

  const next = await issueRefreshToken(record.userId, record.familyId);
  // Conditional update: if two refreshes race with the same token, only one wins.
  const revoked = await prisma.refreshToken.updateMany({
    where: { id: record.id, revokedAt: null },
    data: { revokedAt: new Date(), replacedBy: next.id },
  });
  if (revoked.count === 0) {
    await prisma.refreshToken.update({ where: { id: next.id }, data: { revokedAt: new Date() } });
    throw unauthorized('Session expired. Please sign in again.');
  }
  return { userId: record.userId, accessToken: signAccessToken(record.userId), refreshToken: next.token, refreshExpiresAt: next.expiresAt };
}

export async function logout(presented: string | undefined, actorId?: string) {
  if (!presented) return;
  const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(presented) } });
  if (!record) return;
  await prisma.refreshToken.updateMany({ where: { familyId: record.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(prisma, { actorId: actorId ?? record.userId, action: 'auth.logout', entityType: 'User', entityId: record.userId });
}

export async function revokeAllForUser(userId: string) {
  const { count } = await prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  return count;
}

/** Signs the user out on every device by revoking all of their refresh sessions. */
export async function logoutAll(userId: string, ip?: string) {
  const sessions = await revokeAllForUser(userId);
  await audit(prisma, { actorId: userId, action: 'auth.logout_all', entityType: 'User', entityId: userId, ipAddress: ip, metadata: { sessions } });
  return sessions;
}

export async function getProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true, email: true, fullName: true, phone: true, role: true, lastLoginAt: true, createdAt: true, staffRole: true, permissions: true,
      organization: { select: { id: true, name: true, type: true, verificationStatus: true, verificationExpiresAt: true, district: true } },
    },
  });
  if (!user) throw notFound('User');
  // Effective permissions, so the app can hide actions the API would refuse.
  const organization = user.organization;
  const expired = organization?.verificationStatus === 'VERIFIED' && organization.verificationExpiresAt && organization.verificationExpiresAt < new Date();
  return { ...user, organization: organization && { ...organization, verificationStatus: expired ? 'EXPIRED' as const : organization.verificationStatus }, permissions: effectivePermissions(user) };
}

/** The signed-in user's own name and phone. Email and role cannot be changed here. */
export async function updateProfile(userId: string, input: { fullName?: string; phone?: string | null }, ip?: string) {
  await prisma.user.update({ where: { id: userId }, data: input });
  await audit(prisma, { actorId: userId, action: 'user.profile_updated', entityType: 'User', entityId: userId, ipAddress: ip, metadata: { fields: Object.keys(input) } });
  return getProfile(userId);
}

/**
 * Changes the password after checking the current one. Every existing session is revoked
 * (other devices are signed out) and this device receives a fresh session.
 */
export async function changePassword(userId: string, currentPassword: string, newPassword: string, ip?: string): Promise<Session> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound('User');
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    await audit(prisma, { actorId: userId, action: 'auth.password_change_failed', entityType: 'User', entityId: userId, ipAddress: ip });
    throw new AppError(400, 'VALIDATION_ERROR', 'Your current password is incorrect', [{ path: 'currentPassword', message: 'Your current password is incorrect' }]);
  }
  if (await bcrypt.compare(newPassword, user.passwordHash)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose a password you have not used here before', [{ path: 'newPassword', message: 'Choose a different password' }]);
  }
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(newPassword) } });
  const revoked = await revokeAllForUser(userId);
  await audit(prisma, { actorId: userId, action: 'auth.password_changed', entityType: 'User', entityId: userId, ipAddress: ip, metadata: { revokedSessions: revoked } });
  const refresh = await issueRefreshToken(userId, crypto.randomUUID());
  return { userId, accessToken: signAccessToken(userId), refreshToken: refresh.token, refreshExpiresAt: refresh.expiresAt };
}
