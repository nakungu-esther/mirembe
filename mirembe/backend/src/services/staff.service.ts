// A CBO's own platform users: invite colleagues with a single-use link, assign staff roles and
// permissions, deactivate accounts. Scoped to the caller's organisation; enforced by USERS_MANAGE.
import crypto from 'node:crypto';
import type { CboStaffRole, Prisma } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { badRequest, conflict, invalidState, notFound } from '../utils/errors.js';
import { hashToken } from '../utils/tokens.js';
import { audit } from './audit.service.js';
import { hashPassword, revokeAllForUser } from './auth.service.js';
import { effectivePermissions, ROLE_PERMISSIONS, type CboPermission } from './permissions.js';
import type { OrgUser } from '../types/auth.js';
import type { acceptInvitationBody, inviteBody, staffUpdateBody } from '../validators/cbo.validators.js';

export const INVITATION_DAYS = 7;

const staffSelect = {
  id: true, email: true, fullName: true, phone: true, staffRole: true, permissions: true, role: true, isActive: true, deactivationReason: true,
  lastLoginAt: true, createdAt: true,
} satisfies Prisma.UserSelect;

const withEffective = <T extends { role: string; staffRole: CboStaffRole | null; permissions: string[] }>(u: T) => ({ ...u, permissions: effectivePermissions(u) });

export async function listStaff(user: OrgUser) {
  const [users, invitations] = await Promise.all([
    prisma.user.findMany({ where: { organizationId: user.organizationId }, orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }], select: staffSelect }),
    prisma.organizationInvitation.findMany({
      where: { organizationId: user.organizationId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, email: true, fullName: true, staffRole: true, permissions: true, expiresAt: true, createdAt: true, invitedBy: { select: { fullName: true } } },
    }),
  ]);
  return { users: users.map(withEffective), invitations };
}

export async function getStaffMember(id: string, user: OrgUser) {
  const member = await prisma.user.findFirst({ where: { id, organizationId: user.organizationId }, select: staffSelect });
  if (!member) throw notFound('User');
  const activity = await prisma.auditLog.findMany({
    where: { OR: [{ entityType: 'User', entityId: id }, { actorId: id }] },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: { id: true, action: true, createdAt: true },
  });
  return { ...withEffective(member), activity };
}

/** Creates a single-use invitation. The raw token is returned once, for the administrator to share; only its hash is stored. */
export async function invite(input: z.infer<typeof inviteBody>, user: OrgUser, ip?: string) {
  if (await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } })) throw conflict('An account with this email already exists');
  const token = crypto.randomBytes(32).toString('base64url');
  const permissions = input.permissions ?? ROLE_PERMISSIONS[input.staffRole];
  return prisma.$transaction(async (tx) => {
    // A new invitation replaces any open one for the same email in this organisation.
    await tx.organizationInvitation.updateMany({
      where: { organizationId: user.organizationId, email: input.email, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const invitation = await tx.organizationInvitation.create({
      data: {
        organizationId: user.organizationId, email: input.email, fullName: input.fullName, staffRole: input.staffRole, permissions,
        tokenHash: hashToken(token), expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000), invitedById: user.id,
      },
      select: { id: true, email: true, fullName: true, staffRole: true, permissions: true, expiresAt: true },
    });
    await audit(tx, { actorId: user.id, action: 'staff.invited', entityType: 'OrganizationInvitation', entityId: invitation.id, ipAddress: ip, metadata: { staffRole: input.staffRole } });
    return { ...invitation, token };
  });
}

export async function revokeInvitation(id: string, user: OrgUser, ip?: string) {
  const result = await prisma.organizationInvitation.updateMany({
    where: { id, organizationId: user.organizationId, acceptedAt: null, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (result.count === 0) throw notFound('Invitation');
  await audit(prisma, { actorId: user.id, action: 'staff.invitation_revoked', entityType: 'OrganizationInvitation', entityId: id, ipAddress: ip });
}

async function openInvitation(token: string) {
  const invitation = await prisma.organizationInvitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { organization: { select: { id: true, name: true, type: true, verificationStatus: true } } },
  });
  if (!invitation || invitation.revokedAt) throw notFound('Invitation');
  if (invitation.acceptedAt) throw invalidState('This invitation has already been used. Sign in instead.');
  if (invitation.expiresAt < new Date()) throw invalidState('This invitation has expired. Ask your organisation for a new link.');
  return invitation;
}

/** What the invitee sees before accepting: the organisation, their name, email and role. */
export async function describeInvitation(token: string) {
  const inv = await openInvitation(token);
  return { organization: { name: inv.organization.name, type: inv.organization.type }, email: inv.email, fullName: inv.fullName, staffRole: inv.staffRole, expiresAt: inv.expiresAt };
}

/** The invitee sets their own password; the account joins the inviting organisation with the invited role. */
export async function acceptInvitation(token: string, input: z.infer<typeof acceptInvitationBody>, ip?: string) {
  const inv = await openInvitation(token);
  if (await prisma.user.findUnique({ where: { email: inv.email }, select: { id: true } })) throw conflict('An account with this email already exists. Sign in instead.');
  const passwordHash = await hashPassword(input.password);
  return prisma.$transaction(async (tx) => {
    // Conditional update: a link used twice at the same moment creates only one account.
    const claimed = await tx.organizationInvitation.updateMany({ where: { id: inv.id, acceptedAt: null, revokedAt: null }, data: { acceptedAt: new Date() } });
    if (claimed.count === 0) throw invalidState('This invitation has already been used. Sign in instead.');
    const user = await tx.user.create({
      data: {
        email: inv.email, fullName: input.fullName, phone: input.phone, passwordHash, role: inv.organization.type,
        organizationId: inv.organizationId, staffRole: inv.staffRole, permissions: inv.permissions,
      },
      select: { id: true, email: true },
    });
    await tx.organizationInvitation.update({ where: { id: inv.id }, data: { acceptedUserId: user.id } });
    await audit(tx, { actorId: user.id, action: 'staff.invitation_accepted', entityType: 'User', entityId: user.id, ipAddress: ip, metadata: { invitationId: inv.id } });
    return { email: user.email, organization: inv.organization.name };
  });
}

/**
 * Change a colleague's role or permissions, or deactivate/reactivate their account (with a reason).
 * Nobody can change their own access, and the organisation always keeps at least one active user
 * who can manage users.
 */
export async function updateStaff(id: string, input: z.infer<typeof staffUpdateBody>, user: OrgUser, ip?: string) {
  if (id === user.id) throw badRequest('You cannot change your own role, permissions or account status');
  return prisma.$transaction(async (tx) => {
    const member = await tx.user.findFirst({ where: { id, organizationId: user.organizationId }, select: staffSelect });
    if (!member) throw notFound('User');

    const staffRole = input.staffRole ?? member.staffRole;
    // Choosing a new role without listing permissions applies that role's defaults.
    let permissions: CboPermission[] | undefined = input.permissions ?? (input.staffRole ? ROLE_PERMISSIONS[input.staffRole] : undefined);
    if (permissions && !staffRole) throw badRequest('Choose a staff role for this user first');
    if (!member.staffRole && !input.staffRole && input.permissions) permissions = undefined;

    const updated = await tx.user.update({
      where: { id },
      data: {
        ...(staffRole !== member.staffRole && { staffRole }),
        ...(permissions && { permissions }),
        ...(input.isActive !== undefined && { isActive: input.isActive, deactivationReason: input.isActive ? null : input.reason }),
      },
      select: staffSelect,
    });

    const managers = await tx.user.findMany({ where: { organizationId: user.organizationId, isActive: true }, select: { role: true, staffRole: true, permissions: true } });
    if (!managers.some((m) => effectivePermissions(m).includes('USERS_MANAGE'))) {
      throw invalidState('The organisation must keep at least one active user who can manage users');
    }
    if (input.isActive === false) await revokeAllForUser(id);
    await audit(tx, {
      actorId: user.id, action: input.isActive === false ? 'staff.deactivated' : input.isActive ? 'staff.reactivated' : 'staff.access_changed',
      entityType: 'User', entityId: id, ipAddress: ip,
      metadata: { staffRole: updated.staffRole, permissions: updated.permissions, ...(input.reason && { reason: input.reason }) },
    });
    return withEffective(updated);
  });
}
