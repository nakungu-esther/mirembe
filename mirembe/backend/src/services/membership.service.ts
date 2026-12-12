// CBO membership applications. Membership records are kept apart from platform accounts: approving
// an application never creates a login. Applicants' personal data is visible only to staff with the
// MEMBERSHIP_VIEW permission, and only within their own organisation.
import type { Prisma } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { invalidState, notFound } from '../utils/errors.js';
import { links } from '../utils/links.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { audit } from './audit.service.js';
import { assertOwnFiles, describeFiles } from './file.service.js';
import type { OrgUser } from '../types/auth.js';
import type { membershipDecisionBody, membershipListQuery, publicMembershipBody, recordMembershipBody } from '../validators/cbo.validators.js';

async function notifyMembershipStaff(db: Prisma.TransactionClient, organizationId: string, n: { type: string; title: string; message: string; link: string }) {
  // Only staff who may see membership records are told about them.
  const users = await db.user.findMany({ where: { organizationId, isActive: true }, select: { id: true, staffRole: true, permissions: true } });
  const recipients = users.filter((u) => !u.staffRole || u.permissions.includes('MEMBERSHIP_VIEW'));
  if (recipients.length) await db.notification.createMany({ data: recipients.map((u) => ({ userId: u.id, ...n })) });
}

/** A member of the public applies to a verified CBO. */
export async function submitPublicApplication(organizationId: string, input: z.infer<typeof publicMembershipBody>, ip?: string) {
  const { website: _honeypot, consent: _consent, language, ...data } = input;
  return prisma.$transaction(async (tx) => {
    const cbo = await tx.organization.findFirst({ where: { id: organizationId, type: 'CBO', verificationStatus: 'VERIFIED' }, select: { id: true } });
    if (!cbo) throw notFound('Organisation');
    const application = await tx.membershipApplication.create({ data: { ...data, organizationId, consentedAt: new Date(), source: 'PUBLIC', submittedLanguage: language ?? 'en' } });
    await notifyMembershipStaff(tx, organizationId, {
      type: 'MEMBERSHIP_APPLICATION', title: 'New membership application',
      message: `${data.fullName} (${data.district}) has applied to become a member.`, link: links.cboMembership(application.id),
    });
    await audit(tx, { actorId: null, action: 'membership.applied', entityType: 'MembershipApplication', entityId: application.id, ipAddress: ip });
    // The applicant gets an acknowledgement only; nothing about the organisation's records.
    return { id: application.id, status: application.status, submittedAt: application.createdAt };
  });
}

/** Staff record an application received on paper or in person. */
export async function recordApplication(input: z.infer<typeof recordMembershipBody>, user: OrgUser, ip?: string) {
  const { consent: _consent, documentIds, language, ...data } = input;
  return prisma.$transaction(async (tx) => {
    const files = await assertOwnFiles(tx, user.organizationId, documentIds, 'MEMBERSHIP');
    const application = await tx.membershipApplication.create({
      data: { ...data, documentIds: files, organizationId: user.organizationId, consentedAt: new Date(), source: 'RECORDED', recordedById: user.id, submittedLanguage: language ?? 'en' },
    });
    await notifyMembershipStaff(tx, user.organizationId, {
      type: 'MEMBERSHIP_APPLICATION', title: 'New membership application',
      message: `${data.fullName} (${data.district}) was recorded by ${user.fullName}.`, link: links.cboMembership(application.id),
    });
    await audit(tx, { actorId: user.id, action: 'membership.recorded', entityType: 'MembershipApplication', entityId: application.id, ipAddress: ip });
    return application;
  });
}

export async function listApplications(q: z.infer<typeof membershipListQuery>, user: OrgUser) {
  const where: Prisma.MembershipApplicationWhereInput = {
    organizationId: user.organizationId,
    ...(q.status && { status: q.status }),
    ...(q.search && {
      OR: [
        { fullName: { contains: q.search, mode: 'insensitive' } },
        { phone: { contains: q.search } },
        { district: { contains: q.search, mode: 'insensitive' } },
      ],
    }),
  };
  const [items, total, byStatus] = await Promise.all([
    prisma.membershipApplication.findMany({
      where, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q),
      select: { id: true, fullName: true, phone: true, district: true, subcounty: true, status: true, source: true, createdAt: true, decidedAt: true },
    }),
    prisma.membershipApplication.count({ where }),
    prisma.membershipApplication.groupBy({ by: ['status'], where: { organizationId: user.organizationId }, _count: { _all: true } }),
  ]);
  return { items, meta: { ...pageMeta(q, total), counts: Object.fromEntries(byStatus.map((b) => [b.status, b._count._all])) } };
}

export async function getApplication(id: string, user: OrgUser) {
  const application = await prisma.membershipApplication.findFirst({
    where: { id, organizationId: user.organizationId },
    include: { decidedBy: { select: { id: true, fullName: true } }, recordedBy: { select: { id: true, fullName: true } } },
  });
  if (!application) throw notFound('Membership application');
  const history = await prisma.auditLog.findMany({
    where: { entityType: 'MembershipApplication', entityId: id },
    orderBy: { createdAt: 'asc' },
    select: { id: true, action: true, createdAt: true, metadata: true, actor: { select: { fullName: true } } },
  });
  return { ...application, files: await describeFiles(prisma, application.documentIds), history };
}

/**
 * Accept, decline (with a reason), ask for more information, or deactivate an approved member (with a
 * reason). Each action is allowed only from the statuses where it makes sense.
 */
export async function decide(id: string, input: z.infer<typeof membershipDecisionBody>, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const application = await tx.membershipApplication.findFirst({ where: { id, organizationId: user.organizationId } });
    if (!application) throw notFound('Membership application');
    const open = application.status === 'PENDING' || application.status === 'MORE_INFORMATION_REQUIRED';
    const now = new Date();
    let data: Prisma.MembershipApplicationUpdateInput;
    switch (input.action) {
      case 'APPROVE':
        if (!open) throw invalidState('Only pending applications can be approved');
        data = { status: 'APPROVED', decisionReason: input.note ?? null, decidedAt: now, decidedBy: { connect: { id: user.id } } };
        break;
      case 'DECLINE':
        if (!open) throw invalidState('Only pending applications can be declined');
        data = { status: 'DECLINED', decisionReason: input.reason, decidedAt: now, decidedBy: { connect: { id: user.id } } };
        break;
      case 'REQUEST_INFORMATION':
        if (!open) throw invalidState('Information can only be requested on a pending application');
        data = { status: 'MORE_INFORMATION_REQUIRED', informationRequest: input.message };
        break;
      case 'DEACTIVATE':
        if (application.status !== 'APPROVED') throw invalidState('Only approved members can be deactivated');
        data = { status: 'DEACTIVATED', deactivatedAt: now, deactivationReason: input.reason };
        break;
    }
    const updated = await tx.membershipApplication.update({ where: { id }, data });
    await audit(tx, {
      actorId: user.id, action: `membership.${input.action.toLowerCase()}`, entityType: 'MembershipApplication', entityId: id, ipAddress: ip,
      metadata: { from: application.status, to: updated.status, ...('reason' in input && { reason: input.reason }) },
    });
    if (input.action === 'APPROVE' || input.action === 'DECLINE') {
      await notifyMembershipStaff(tx, user.organizationId, {
        type: 'MEMBERSHIP_DECISION',
        title: input.action === 'APPROVE' ? 'Membership approved' : 'Membership declined',
        message: `${application.fullName}'s application was ${input.action === 'APPROVE' ? 'approved' : 'declined'} by ${user.fullName}.`,
        link: links.cboMembership(id),
      });
    }
    return updated;
  });
}
