import type { NextFunction, Request, Response } from 'express';
import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { verifyAccessToken } from '../utils/tokens.js';
import { AppError, forbidden, unauthorized } from '../utils/errors.js';
import type { AuthUser, OrgUser } from '../types/auth.js';
import '../types/auth.js';
import { effectivePermissions } from '../services/permissions.js';

/** Uses the bearer token when one is sent. A missing token stays anonymous. */
export async function optionalAuthenticate(req: Request, res: Response, next: NextFunction) {
  if (!req.headers.authorization) return next();
  return authenticate(req, res, next);
}

/** Verifies the Bearer access token and loads the current user (and organisation) from the database. */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized();
  const userId = verifyAccessToken(header.slice(7));

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { organization: { select: { type: true, verificationStatus: true, verificationExpiresAt: true } } },
  });
  if (!user || !user.isActive) throw unauthorized('Account is not active');

  req.auth = {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    organizationId: user.organizationId,
    organizationType: user.organization?.type ?? null,
    organizationStatus: user.organization?.verificationStatus === 'VERIFIED' && user.organization.verificationExpiresAt && user.organization.verificationExpiresAt < new Date()
      ? 'EXPIRED' : user.organization?.verificationStatus ?? null,
    staffRole: user.staffRole,
    permissions: effectivePermissions(user),
  };
  next();
}

export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.auth) throw unauthorized();
  if (!roles.includes(req.auth.role)) throw forbidden();
  next();
};

/** CBO and NGO users may only act once an administrator has verified their organisation. */
export function requireVerifiedOrg(req: Request, _res: Response, next: NextFunction) {
  const auth = req.auth;
  if (!auth) throw unauthorized();
  if (auth.role === 'ADMIN') return next();
  if (!auth.organizationId) throw forbidden('Your account is not linked to an organisation');
  if (auth.organizationStatus !== 'VERIFIED') {
    throw new AppError(403, 'ORGANIZATION_NOT_VERIFIED', 'Your organisation is awaiting verification by an administrator');
  }
  next();
}

/** Narrowing helpers for controllers that run behind the middleware above. */
export function currentUser(req: Request): AuthUser {
  if (!req.auth) throw unauthorized();
  return req.auth;
}

export function currentOrgUser(req: Request): OrgUser {
  const auth = currentUser(req);
  if (!auth.organizationId) throw forbidden('Your account is not linked to an organisation');
  return { ...auth, organizationId: auth.organizationId };
}
