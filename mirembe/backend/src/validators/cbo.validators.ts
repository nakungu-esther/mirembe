import { z } from 'zod';
import {
  CaseOutcomeStatus, CboStaffRole, ComplianceReportStatus, ComplianceReportType, MembershipStatus, StoredFilePurpose, Urgency,
} from '@prisma/client';
import { category, district, optionalText, recordId } from './common.js';
import { listQuery } from '../utils/pagination.js';
import { CBO_PERMISSIONS } from '../services/permissions.js';
import { password } from './organization.validators.js';

const documentIds = z.array(recordId('Invalid document id')).max(10, 'Attach at most 10 documents').optional();
const reason = (what: string) => z.string().trim().min(5, `Give a reason for ${what} (at least 5 characters)`).max(1000);
const notInFuture = (msg: string) => z.coerce.date().refine((d) => d.getTime() <= Date.now() + 60_000, msg);
const search = z.string().trim().max(100).optional();
const email = z.email('Enter a valid email address').trim().toLowerCase().max(160);
const phone = z.string().trim().min(7, 'Enter a phone number').max(40).regex(/^[+\d][\d\s()-]{5,}$/, 'Enter a valid phone number');

// ---------------- Files ----------------

export const uploadQuery = z.object({
  purpose: z.enum(StoredFilePurpose),
  name: z.string().trim().min(1, 'The file needs a name').max(200),
  label: optionalText(120),
});
export const fileListQuery = z.object({ purpose: z.enum(StoredFilePurpose).optional() });

// ---------------- Support requests (CBO) ----------------

export const supportRequestFields = {
  title: z.string().trim().min(5, 'Give the request a short title').max(150),
  description: z.string().trim().min(20, 'Describe the problem in at least 20 characters').max(4000),
  urgency: z.enum(Urgency),
  requiredServices: z.array(z.string().trim().min(2).max(80)).min(1, 'List the support required').max(20),
  category: category.optional(),
  district: district.optional(),
  subcounty: optionalText(80),
  community: z.string().trim().min(2).max(120).optional(),
  peopleAffected: z.coerce.number().int().min(1).max(100000).optional(),
  expectedAssistanceDate: z.coerce.date().optional(),
  additionalInformation: optionalText(4000),
  responseWindowHours: z.coerce.number().int().min(1).max(720).optional(),
  documentIds,
};

export const cancelReferralBody = z.object({ reason: reason('cancelling this referral') });
export const requestUpdateBody = z.object({ message: z.string().trim().min(5, 'Say what update you need').max(1000) });

export const caseOutcomeBody = z
  .object({
    status: z.enum(CaseOutcomeStatus),
    interventionId: recordId().optional(),
    assistanceReceived: z.string().trim().min(3, 'Describe the assistance received').max(2000),
    peopleSupported: z.coerce.number().int().min(0).max(100000),
    description: z.string().trim().min(10, 'Describe the outcome in at least 10 characters').max(4000),
    remainingNeeds: optionalText(2000),
    followUpRequired: z.boolean().default(false),
    followUpDate: z.coerce.date().optional(),
    documentIds,
    // The CBO's explicit confirmation that it checked the outcome with the people supported.
    confirmed: z.literal(true, 'Confirm that you have checked this outcome'),
  })
  .refine((v) => !v.followUpRequired || v.followUpDate, { message: 'Choose a follow-up date', path: ['followUpDate'] })
  .refine((v) => v.status === 'SUCCESSFULLY_SUPPORTED' || (v.remainingNeeds && v.remainingNeeds.length >= 5) || v.status === 'CLOSED_WITH_EXPLANATION', {
    message: 'Describe the needs that remain', path: ['remainingNeeds'],
  });

export const escalationNoteBody = z.object({
  kind: z.enum(['FOLLOW_UP', 'ALTERNATIVE_PROVIDER_REQUEST']),
  note: z.string().trim().min(10, 'Write at least 10 characters').max(4000),
});

export const escalationListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  reason: z.enum(['ALL_DECLINED', 'NO_RESPONSE', 'FAILED_INTERVENTION', 'OVERDUE', 'ESCALATED']).optional(),
});

// ---------------- Needs assessments ----------------

export const needsAssessmentBody = z.object({
  title: z.string().trim().min(5, 'Give the assessment a title').max(150),
  district,
  subcounty: z.string().trim().min(2, 'Subcounty is required').max(80),
  parish: optionalText(80),
  village: optionalText(80),
  assessmentDate: notInFuture('The assessment date cannot be in the future'),
  category,
  description: z.string().trim().min(20, 'Describe the challenge in at least 20 characters').max(4000),
  estimatedAffected: z.coerce.number().int().min(0).max(10_000_000).optional(),
  ageGroup: optionalText(80),
  genderBreakdown: optionalText(200),
  evidenceSource: z.string().trim().min(5, 'Say how you know (e.g. household visits, local leaders)').max(1000),
  priority: z.enum(Urgency),
  existingInterventions: optionalText(2000),
  unmetNeeds: z.string().trim().min(5, 'Describe the unmet needs').max(2000),
  recommendedSupport: z.string().trim().min(5, 'Recommend the support needed').max(2000),
  documentIds,
});
export const needsAssessmentUpdateBody = needsAssessmentBody.partial().refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update');

export const needsListQuery = listQuery(['assessmentDate', 'createdAt', 'priority'], 'assessmentDate').extend({
  category: category.optional(),
  priority: z.enum(Urgency).optional(),
  district: z.string().trim().max(80).optional(),
  search,
});

// ---------------- Membership ----------------

const membershipFields = {
  fullName: z.string().trim().min(2, 'Enter the full name').max(120),
  phone,
  email: email.optional().or(z.literal('').transform(() => undefined)),
  district,
  subcounty: optionalText(80),
  reason: z.string().trim().min(10, 'Explain why in at least 10 characters').max(2000),
  experience: optionalText(2000),
  consent: z.literal(true, 'Consent is required to process the application'),
  language: z.enum(['en', 'lg', 'nyn', 'teo', 'ach', 'sw']).optional(),
};
/** From the public: no documents (uploads need an account). */
export const publicMembershipBody = z.object({ ...membershipFields, website: z.string().max(0).optional() });
/** Recorded by CBO staff from a paper form, with optional scanned documents. */
export const recordMembershipBody = z.object({ ...membershipFields, documentIds });

export const membershipListQuery = listQuery(['createdAt', 'updatedAt', 'fullName'], 'createdAt').extend({
  status: z.enum(MembershipStatus).optional(),
  search,
});

export const membershipDecisionBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('APPROVE'), note: optionalText(1000) }),
  z.object({ action: z.literal('DECLINE'), reason: reason('declining') }),
  z.object({ action: z.literal('REQUEST_INFORMATION'), message: z.string().trim().min(10, 'Say what information is needed').max(1000) }),
  z.object({ action: z.literal('DEACTIVATE'), reason: reason('deactivating this membership') }),
]);

// ---------------- Organisation users ----------------

const permissions = z.array(z.enum(CBO_PERMISSIONS)).max(CBO_PERMISSIONS.length).transform((v) => [...new Set(v)]);

export const inviteBody = z.object({
  email,
  fullName: z.string().trim().min(2, 'Enter their name').max(120),
  staffRole: z.enum(CboStaffRole),
  // Defaults to the role's permissions when omitted.
  permissions: permissions.optional(),
});

export const staffUpdateBody = z
  .object({
    staffRole: z.enum(CboStaffRole).optional(),
    permissions: permissions.optional(),
    isActive: z.boolean().optional(),
    reason: optionalText(1000),
  })
  .refine((v) => v.staffRole !== undefined || v.permissions !== undefined || v.isActive !== undefined, 'Nothing to update')
  .refine((v) => v.isActive !== false || (v.reason && v.reason.length >= 5), { message: 'Give a reason for deactivating this account', path: ['reason'] });

export const invitationTokenParam = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/, 'This invitation link is not valid') });
export const acceptInvitationBody = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(120),
  phone: optionalText(40),
  password,
});

// ---------------- Organisation profile ----------------

export const profileSectionsBody = z
  .object({
    subcounty: optionalText(80),
    parish: optionalText(80),
    governanceStructure: optionalText(4000),
    leadership: z
      .array(z.object({
        name: z.string().trim().min(2, 'Enter the name').max(120),
        position: z.string().trim().min(2, 'Enter the position').max(120),
        phone: optionalText(40),
        email: email.optional().or(z.literal('').transform(() => undefined)),
      }))
      .max(30)
      .optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update');

// ---------------- Compliance ----------------

const money = z.coerce.number().min(0).max(1e13).optional();
const complianceFields = {
  type: z.enum(ComplianceReportType),
  title: z.string().trim().min(5, 'Give the report a title').max(150),
  periodStart: z.coerce.date(),
  periodEnd: z.coerce.date(),
  summary: optionalText(6000),
  totalIncome: money,
  totalExpenditure: money,
  budgetAmount: money,
  documentIds,
};
export const complianceBody = z
  .object({ ...complianceFields, submit: z.boolean().default(false) })
  .refine((v) => v.periodEnd >= v.periodStart, { message: 'The period must end after it starts', path: ['periodEnd'] });
export const complianceUpdateBody = z
  .object({ ...complianceFields, submit: z.boolean().default(false) })
  .partial()
  .refine((v) => !v.periodStart || !v.periodEnd || v.periodEnd >= v.periodStart, { message: 'The period must end after it starts', path: ['periodEnd'] });
export const complianceListQuery = listQuery(['periodEnd', 'createdAt', 'updatedAt'], 'periodEnd').extend({
  type: z.enum(ComplianceReportType).optional(),
  status: z.enum(ComplianceReportStatus).optional(),
  organizationId: recordId().optional(),
});
export const complianceReviewBody = z
  .object({ status: z.enum(['UNDER_REVIEW', 'ACCEPTED', 'CHANGES_REQUESTED']), note: optionalText(2000) })
  .refine((v) => v.status !== 'CHANGES_REQUESTED' || (v.note && v.note.length >= 5), { message: 'Say what needs to change', path: ['note'] });

// ---------------- Admin report verification ----------------

export const adminVerifyReportBody = z.object({
  notes: z.string().trim().min(10, 'Record how the report was verified (at least 10 characters)').max(4000),
});
