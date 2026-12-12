// Reports and returns a CBO keeps on Mirembe: activity reports, financial reports, work plans and
// budgets, annual returns. Mirembe stores and tracks them, and administrators can review them. They are
// never sent to any government authority: no such integration exists.
import { Prisma } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { invalidState, notFound } from '../utils/errors.js';
import { links } from '../utils/links.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { audit } from './audit.service.js';
import { notifyAdmins, notifyOrganization } from './notification.service.js';
import { assertOwnFiles, describeFiles } from './file.service.js';
import type { AuthUser, OrgUser } from '../types/auth.js';
import type { complianceBody, complianceListQuery, complianceReviewBody, complianceUpdateBody } from '../validators/cbo.validators.js';

export const COMPLIANCE_NOTICE =
  'Mirembe stores and tracks these documents. It does not submit them to any government authority; file them with the relevant authority yourself.';

const EDITABLE = ['DRAFT', 'CHANGES_REQUESTED'] as const;
const dec = (v: number | undefined) => (v === undefined ? undefined : new Prisma.Decimal(v));

export async function createReport(input: z.infer<typeof complianceBody>, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const documentIds = await assertOwnFiles(tx, user.organizationId, input.documentIds, 'COMPLIANCE');
    const { submit, totalIncome, totalExpenditure, budgetAmount, ...rest } = input;
    const report = await tx.complianceReport.create({
      data: {
        ...rest, documentIds, organizationId: user.organizationId, createdById: user.id,
        totalIncome: dec(totalIncome), totalExpenditure: dec(totalExpenditure), budgetAmount: dec(budgetAmount),
        status: submit ? 'SUBMITTED' : 'DRAFT', submittedAt: submit ? new Date() : null,
      },
    });
    await audit(tx, { actorId: user.id, action: submit ? 'compliance.submitted' : 'compliance.drafted', entityType: 'ComplianceReport', entityId: report.id, ipAddress: ip, metadata: { type: report.type } });
    if (submit) await notifyAdmins(tx, { type: 'COMPLIANCE_SUBMITTED', title: 'Compliance document submitted', message: `${user.fullName}: ${report.title}`, link: links.adminCompliance(report.id) });
    return report;
  });
}

export async function updateReport(id: string, input: z.infer<typeof complianceUpdateBody>, user: OrgUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.complianceReport.findFirst({ where: { id, organizationId: user.organizationId } });
    if (!existing) throw notFound('Report');
    if (!(EDITABLE as readonly string[]).includes(existing.status)) throw invalidState('Submitted reports cannot be edited unless the administrator asks for changes');
    const { submit, totalIncome, totalExpenditure, budgetAmount, documentIds, ...rest } = input;
    const start = rest.periodStart ?? existing.periodStart;
    const end = rest.periodEnd ?? existing.periodEnd;
    if (end < start) throw invalidState('The period must end after it starts');
    const files = documentIds ? await assertOwnFiles(tx, user.organizationId, documentIds, 'COMPLIANCE') : undefined;
    const updated = await tx.complianceReport.update({
      where: { id },
      data: {
        ...rest, documentIds: files,
        totalIncome: dec(totalIncome), totalExpenditure: dec(totalExpenditure), budgetAmount: dec(budgetAmount),
        ...(submit && { status: 'SUBMITTED', submittedAt: new Date() }),
      },
    });
    await audit(tx, { actorId: user.id, action: submit ? 'compliance.submitted' : 'compliance.updated', entityType: 'ComplianceReport', entityId: id, ipAddress: ip });
    if (submit) await notifyAdmins(tx, { type: 'COMPLIANCE_SUBMITTED', title: 'Compliance document submitted', message: `${user.fullName}: ${updated.title}`, link: links.adminCompliance(id) });
    return updated;
  });
}

const listSelect = {
  id: true, type: true, title: true, periodStart: true, periodEnd: true, status: true, submittedAt: true, reviewedAt: true, createdAt: true, updatedAt: true,
  organization: { select: { id: true, name: true } },
} satisfies Prisma.ComplianceReportSelect;

export async function listReports(q: z.infer<typeof complianceListQuery>, scope: { organizationId?: string }) {
  const where: Prisma.ComplianceReportWhereInput = {
    type: q.type, status: q.status,
    organizationId: scope.organizationId ?? q.organizationId,
    // Administrators review submitted documents, not drafts.
    ...(!scope.organizationId && { status: q.status ?? { not: 'DRAFT' } }),
  };
  const [items, total] = await Promise.all([
    prisma.complianceReport.findMany({ where, orderBy: { [q.sortBy]: q.sortOrder }, ...pageArgs(q), select: listSelect }),
    prisma.complianceReport.count({ where }),
  ]);
  return { items, meta: pageMeta(q, total), notice: COMPLIANCE_NOTICE };
}

export async function getReport(id: string, scope: { organizationId?: string }) {
  const report = await prisma.complianceReport.findFirst({
    where: { id, ...(scope.organizationId ? { organizationId: scope.organizationId } : { status: { not: 'DRAFT' } }) },
    include: { createdBy: { select: { id: true, fullName: true } }, reviewedBy: { select: { id: true, fullName: true } }, organization: { select: { id: true, name: true } } },
  });
  if (!report) throw notFound('Report');
  const history = await prisma.auditLog.findMany({
    where: { entityType: 'ComplianceReport', entityId: id },
    orderBy: { createdAt: 'asc' },
    select: { id: true, action: true, createdAt: true, actor: { select: { fullName: true } } },
  });
  return { ...report, files: await describeFiles(prisma, report.documentIds), history, notice: COMPLIANCE_NOTICE };
}

/** Administrator review on Mirembe. Not a government filing. */
export async function reviewReport(id: string, input: z.infer<typeof complianceReviewBody>, actor: AuthUser, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const report = await tx.complianceReport.findUnique({ where: { id } });
    if (!report || report.status === 'DRAFT') throw notFound('Report');
    if (report.status === 'ACCEPTED') throw invalidState('This report has already been accepted');
    if (report.status === 'CHANGES_REQUESTED') throw invalidState('Waiting for the organisation to resubmit');
    const updated = await tx.complianceReport.update({ where: { id }, data: { status: input.status, reviewNote: input.note ?? null, reviewedAt: new Date(), reviewedById: actor.id } });
    await audit(tx, { actorId: actor.id, action: `compliance.${input.status.toLowerCase()}`, entityType: 'ComplianceReport', entityId: id, ipAddress: ip });
    await notifyOrganization(tx, report.organizationId, {
      type: 'COMPLIANCE_REVIEWED',
      title: input.status === 'ACCEPTED' ? 'Report accepted' : input.status === 'CHANGES_REQUESTED' ? 'Changes requested on a report' : 'Report under review',
      message: `${report.title}${input.note ? `: ${input.note}` : ''}`,
      link: links.cboCompliance(id),
    });
    return updated;
  });
}

/**
 * Compliance reminders: a CBO is reminded once per type per calendar year when it has no activity
 * report in the last 6 months, no financial report, work plan or annual return covering the past year.
 */
export async function complianceReminders(user: OrgUser, now = new Date()) {
  const latest = await prisma.complianceReport.groupBy({
    by: ['type'], where: { organizationId: user.organizationId, status: { not: 'DRAFT' } }, _max: { periodEnd: true },
  });
  const lastEnd = (t: string) => latest.find((l) => l.type === t)?._max.periodEnd ?? null;
  const monthsAgo = (n: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - n, now.getUTCDate()));
  const due = [
    { type: 'ACTIVITY_REPORT', label: 'Activity report', since: monthsAgo(6) },
    { type: 'FINANCIAL_REPORT', label: 'Financial report', since: monthsAgo(12) },
    { type: 'WORK_PLAN_BUDGET', label: 'Work plan and budget', since: monthsAgo(12) },
    { type: 'ANNUAL_RETURN', label: 'Annual return', since: monthsAgo(12) },
  ].filter((d) => { const e = lastEnd(d.type); return !e || e < d.since; })
    .map((d) => ({ type: d.type, label: d.label, lastPeriodEnd: lastEnd(d.type) }));

  // One reminder notification per type per year, so repeated dashboard loads do not repeat it.
  const year = now.getUTCFullYear();
  for (const d of due) {
    const key = `compliance.reminder.${d.type}.${year}`;
    const sent = await prisma.auditLog.findFirst({ where: { action: key, entityType: 'Organization', entityId: user.organizationId }, select: { id: true } });
    if (sent) continue;
    await prisma.$transaction(async (tx) => {
      await notifyOrganization(tx, user.organizationId, {
        type: 'COMPLIANCE_REMINDER', title: `${d.label} due`,
        message: d.lastPeriodEnd ? `Your last ${d.label.toLowerCase()} covered a period ending ${d.lastPeriodEnd.toISOString().slice(0, 10)}.` : `No ${d.label.toLowerCase()} has been recorded yet.`,
        link: '/cbo/compliance',
      });
      await audit(tx, { actorId: null, action: key, entityType: 'Organization', entityId: user.organizationId });
    });
  }
  return due;
}
