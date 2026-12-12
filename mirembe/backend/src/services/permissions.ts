import type { NextFunction, Request, Response } from 'express';
import type { CboStaffRole } from '@prisma/client';
import { forbidden, unauthorized } from '../utils/errors.js';

/**
 * What a CBO staff member may do. Reading the organisation's cases is open to every member of the
 * CBO; each permission below unlocks a set of changes (or, for membership, access to personal data).
 * Enforced here on the API; the frontend only hides what the API would refuse.
 */
export const CBO_PERMISSIONS = [
  'CASES_MANAGE', // support requests, dispatch, follow-up, outcomes, escalation notes
  'NEEDS_MANAGE', // local needs assessments
  'SERVICES_MANAGE', // the organisation's services
  'MEMBERSHIP_VIEW', // membership applications (personal data)
  'MEMBERSHIP_MANAGE', // accept, decline, request information, deactivate
  'USERS_MANAGE', // invite colleagues, change roles and permissions, deactivate accounts
  'PROFILE_MANAGE', // organisation profile and documents
  'COMPLIANCE_MANAGE', // activity and financial reports, work plans, annual returns
] as const;
export type CboPermission = (typeof CBO_PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<CboStaffRole, CboPermission[]> = {
  CBO_ADMINISTRATOR: [...CBO_PERMISSIONS],
  CASE_COORDINATOR: ['CASES_MANAGE', 'NEEDS_MANAGE'],
  COMMUNITY_OUTREACH_OFFICER: ['NEEDS_MANAGE', 'MEMBERSHIP_VIEW'],
  MEMBERSHIP_OFFICER: ['MEMBERSHIP_VIEW', 'MEMBERSHIP_MANAGE'],
  REPORTING_OFFICER: ['COMPLIANCE_MANAGE', 'NEEDS_MANAGE'],
};

export const isCboPermission = (p: string): p is CboPermission => (CBO_PERMISSIONS as readonly string[]).includes(p);

/**
 * The permissions a user actually has. A CBO account without a staff role is the organisation's
 * original account (created at registration, before staff roles existed) and keeps full access.
 */
export function effectivePermissions(user: { role: string; staffRole: CboStaffRole | null; permissions: string[] }): CboPermission[] {
  if (user.role !== 'CBO') return [];
  if (!user.staffRole) return [...CBO_PERMISSIONS];
  return user.permissions.filter(isCboPermission);
}

/** Middleware: the signed-in CBO user must hold every listed permission. */
export const requirePermission = (...needed: CboPermission[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.auth) throw unauthorized();
  const held = req.auth.permissions;
  if (!needed.every((p) => held.includes(p))) throw forbidden('Your role in this organisation does not allow this');
  next();
};

/** Like requirePermission, but only CBO users are checked; NGOs and rehabilitation centres have no staff roles. */
export const requireCboPermission = (...needed: CboPermission[]) => (req: Request, res: Response, next: NextFunction) => {
  if (!req.auth) throw unauthorized();
  if (req.auth.role !== 'CBO') return next();
  return requirePermission(...needed)(req, res, next);
};
