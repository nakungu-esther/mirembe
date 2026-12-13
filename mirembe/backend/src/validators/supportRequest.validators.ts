import { z } from 'zod';
import { InterventionStatus, ReferralStatus, SupportRequestStatus, Urgency } from '@prisma/client';
import { category, csv, district, optionalText, recordId } from './common.js';
import { listQuery } from '../utils/pagination.js';
import { supportRequestFields } from './cbo.validators.js';

const ngoIds = z
  .array(recordId('Invalid NGO id'))
  .min(1, 'Select at least one NGO')
  .max(20, 'Select at most 20 NGOs at once');

export const createSupportRequestBody = z.object({
  reportId: recordId('Choose a verified report'),
  ...supportRequestFields,
  // Optional: dispatch to these NGOs in the same transaction as the request is created.
  ngoIds: z.array(recordId('Invalid NGO id')).max(20, 'Select at most 20 NGOs at once').optional(),
});

export const supportRequestListQuery = listQuery(['createdAt', 'updatedAt', 'urgency', 'status'], 'createdAt').extend({
  status: z
    .union([z.enum(SupportRequestStatus), csv.pipe(z.array(z.enum(SupportRequestStatus)))])
    .transform((v) => (Array.isArray(v) ? v : [v]))
    .optional(),
  category: category.optional(),
  urgency: z.enum(Urgency).optional(),
  search: z.string().trim().max(100).optional(),
  cboId: recordId().optional(),
  // Requests that were escalated at any point, including ones help was later found for.
  escalated: z.enum(['true', 'false']).optional().transform((v) => (v === undefined ? undefined : v === 'true')),
});

export const dispatchReferralsBody = z.object({ ngoIds });

export const informationReplyBody = z.object({
  message: z.string().trim().min(5, 'Write a reply').max(4000),
});

export const escalateBody = z.object({
  notes: z.string().trim().min(10, 'Explain the escalation in at least 10 characters').max(4000),
  ngoIds: ngoIds.optional(),
});

export const eligibleNgoQuery = z.object({
  supportRequestId: recordId().optional(),
  category: category.optional(),
  /** When true, every support category is eligible. Location is never a filter. */
  allCategories: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
  district: z.string().trim().max(80).optional(),
  service: z.string().trim().max(80).optional(),
  eligibility: z.string().trim().max(100).optional(),
  availableOnly: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
});

export const ngoDirectoryQuery = listQuery(['name', 'availableCapacity', 'createdAt'], 'name').extend({
  category: category.optional(),
  district: z.string().trim().max(80).optional(),
  search: z.string().trim().max(100).optional(),
  eligibility: z.string().trim().max(100).optional(),
  availableOnly: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
});

// ---- NGO side ----

export const referralListQuery = listQuery(['createdAt', 'updatedAt', 'status'], 'createdAt').extend({
  /** Only referrals whose support request is in this category, e.g. COUNSELLING. */
  category: category.optional(),
  status: z
    .union([z.enum(ReferralStatus), csv.pipe(z.array(z.enum(ReferralStatus)))])
    .transform((v) => (Array.isArray(v) ? v : [v]))
    .optional(),
});

export const acceptReferralBody = z.object({ note: optionalText(2000) });
export const declineReferralBody = z.object({ reason: z.string().trim().min(5, 'Give a reason for declining').max(2000) });
export const requestInformationBody = z.object({ message: z.string().trim().min(10, 'Say what information you need').max(2000) });

const progress = z.coerce.number().int().min(0).max(100);

export const createInterventionBody = z.object({
  assistanceProvided: z.string().trim().min(3, 'Describe the assistance').max(500),
  description: optionalText(4000),
  status: z.enum(InterventionStatus).default('NOT_STARTED'),
  progress: progress.default(0),
  startDate: z.coerce.date().optional(),
  expectedCompletionDate: z.coerce.date().optional(),
});

export const updateInterventionBody = z.object({
  note: z.string().trim().min(3, 'Write a short progress note').max(4000),
  status: z.enum(InterventionStatus).optional(),
  progress: progress.optional(),
  assistanceProvided: z.string().trim().min(3).max(500).optional(),
  description: optionalText(4000),
  startDate: z.coerce.date().optional(),
  completionDate: z.coerce.date().optional(),
  expectedCompletionDate: z.coerce.date().optional(),
  outcome: optionalText(4000),
  challenges: optionalText(4000),
  evidenceSummary: optionalText(4000),
  // Files (purpose INTERVENTION_EVIDENCE) to add to the evidence already recorded.
  evidenceFileIds: z.array(recordId('Invalid document id')).max(10).optional(),
});

export const interventionListQuery = listQuery(['createdAt', 'updatedAt', 'status', 'progress'], 'updatedAt').extend({
  status: z
    .union([z.enum(InterventionStatus), csv.pipe(z.array(z.enum(InterventionStatus)))])
    .transform((v) => (Array.isArray(v) ? v : [v]))
    .optional(),
});

/** Administrator referral monitoring across all organisations. */
export const adminReferralListQuery = referralListQuery.extend({
  ngoId: recordId().optional(),
  cboId: recordId().optional(),
  /** true: still awaiting a response after the support request's response deadline. */
  overdue: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  search: z.string().trim().max(120).optional().transform((v) => v || undefined),
});
