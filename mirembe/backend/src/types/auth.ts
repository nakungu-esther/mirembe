import type { OrganizationType, OrganizationVerificationStatus, Role } from '@prisma/client';

/** The authenticated caller, always loaded from the database, never taken from the request body. */
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  organizationId: string | null;
  organizationType: OrganizationType | null;
  organizationStatus: OrganizationVerificationStatus | null;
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
