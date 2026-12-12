import type { CboStaffRole, OrganizationType, OrganizationVerificationStatus, Role } from '@prisma/client';
import type { CboPermission } from '../services/permissions.js';

/** The authenticated caller, always loaded from the database, never taken from the request body. */
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  organizationId: string | null;
  organizationType: OrganizationType | null;
  organizationStatus: OrganizationVerificationStatus | null;
  /** CBO staff: their job in the organisation (null = the original organisation account). */
  staffRole: CboStaffRole | null;
  /** CBO staff: what they may do. Empty for every other role. */
  permissions: CboPermission[];
}

/** An authenticated user who belongs to an organisation (CBO or NGO). */
export interface OrgUser extends AuthUser {
  organizationId: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthUser;
    }
  }
}
