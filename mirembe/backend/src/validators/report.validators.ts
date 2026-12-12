import { z } from 'zod';
import { ReportStatus } from '@prisma/client';
import { category, csv, district, optionalText, recordId } from './common.js';
import { listQuery } from '../utils/pagination.js';
import { REFERENCE_PATTERN } from '../utils/reference.js';

export const submitReportBody = z.object({
  category,
  district,
  community: z.string().trim().min(2, 'Community or location is required').max(120),
  description: z.string().trim().min(20, 'Please describe the situation in at least 20 characters').max(2000),
  peopleAffected: z.coerce.number().int().min(1, 'At least one person').max(100000),
  reporterName: optionalText(120),
  reporterContact: optionalText(120),
  // Honeypot: real users never see this field, so any value means a bot.
  website: z.string().max(0, 'Invalid submission').optional(),
});

export const trackParams = z.object({
  referenceNumber: z.string().trim().toUpperCase().regex(REFERENCE_PATTERN, 'Reference numbers look like MIR-2026-00001'),
});

export const reportListQuery = listQuery(['createdAt', 'updatedAt', 'status', 'category', 'district', 'peopleAffected'], 'createdAt').extend({
  /** One status, or several as a comma-separated list. */
  status: csv.pipe(z.array(z.enum(ReportStatus)).min(1)).optional(),
  category: category.optional(),
  district: z.string().optional(),
  assignedCboId: recordId().optional(),
  search: z.string().trim().max(100).optional(),
  /** true: verified and ready to become a support request; false: assigned but awaiting administrator verification. */
  ready: z.enum(['true', 'false']).optional().transform((v) => (v === undefined ? undefined : v === 'true')),
});

export const cboReportListQuery = reportListQuery.extend({
  visibility: z.enum(['ACTIVE', 'ARCHIVED']).default('ACTIVE'),
});

export const editAssignedReportBody = submitReportBody.pick({
  category: true, district: true, community: true, description: true, peopleAffected: true,
});

export const cboReportVisibilityBody = z.object({
  visibility: z.enum(['ACTIVE', 'ARCHIVED', 'REMOVED']),
});

export const reviewReportBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('START_REVIEW'), notes: optionalText(2000) }),
  z.object({ action: z.literal('REJECT'), reason: z.string().trim().min(5, 'Give a reason for rejecting this report').max(1000), notes: optionalText(2000) }),
]);

export const assignReportBody = z.object({
  cboId: recordId('Choose a CBO'),
  notes: optionalText(2000),
  /** Verify the report while assigning it: how the need was confirmed. */
  verificationNotes: z.string().trim().min(10, 'Record how the report was verified (at least 10 characters)').max(4000).optional(),
});
