import { z } from 'zod';
import { FraudAlertKind, FraudAlertStatus, FraudComplaintCategory, FraudComplaintStatus, OperationalCheckKind } from '@prisma/client';
import { optionalText, recordId } from './common.js';
import { paginationQuery } from '../utils/pagination.js';

export const alertListQuery = z.object({
  ...paginationQuery,
  status: z.enum(FraudAlertStatus).optional(),
  kind: z.enum(FraudAlertKind).optional(),
});

export const alertDecisionBody = z.object({
  status: z.enum(['UNDER_INVESTIGATION', 'DISMISSED', 'CONFIRMED']),
  findings: z.string().trim().min(5, 'Record what you found').max(2000),
});

export const complaintBody = z.object({
  organizationId: recordId().optional(),
  organisationName: z.string().trim().min(3, 'Name the organisation').max(160),
  category: z.enum(FraudComplaintCategory),
  description: z.string().trim().min(20, 'Describe what happened').max(4000),
  confidential: z.boolean().default(true),
  reporterName: optionalText(120),
  reporterContact: optionalText(160),
});

export const complaintListQuery = z.object({
  ...paginationQuery,
  status: z.enum(FraudComplaintStatus).optional(),
});

export const complaintDecisionBody = z.object({
  status: z.enum(FraudComplaintStatus),
  investigationNotes: optionalText(4000),
  resolution: optionalText(2000),
  suspend: z.boolean().optional(),
  suspensionReason: optionalText(1000),
});

export const operationalBody = z.object({
  kind: z.enum(OperationalCheckKind),
  observedAt: z.iso.datetime(),
  notes: z.string().trim().min(10, 'Record what was checked').max(2000),
  locationNote: optionalText(300),
  evidenceDocumentId: recordId().optional(),
});

export const representativeBody = z.object({
  fullName: z.string().trim().min(2).max(120),
  position: z.string().trim().min(2).max(120),
  email: z.email().trim().toLowerCase().max(160),
  phone: optionalText(40),
  relationship: z.string().trim().min(2, 'Describe how this person represents the organisation').max(200),
  authorisationDocumentId: recordId().optional(),
  note: z.string().trim().min(5, 'Record what you checked').max(2000),
});
