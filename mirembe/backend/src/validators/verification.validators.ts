import { VerificationCheckKind } from '@prisma/client';
import { z } from 'zod';
import { optionalText, recordId } from './common.js';

export const lookupBody = z.object({ registrationNumber: z.string().trim().min(2).max(80), name: z.string().trim().min(3).max(160) });
export const uploadVerificationQuery = z.object({ name: z.string().trim().min(1).max(200) });
export const authorityDecisionBody = z.object({
  kind: z.enum(VerificationCheckKind),
  decision: z.enum(['RECORD_FOUND', 'RECORD_NOT_FOUND', 'REGISTRY_UNAVAILABLE', 'NOT_APPLICABLE', 'DOCUMENTS_REQUESTED']),
  authority: optionalText(160),
  reference: optionalText(160),
  reason: z.string().trim().min(5).max(1000),
  registeredName: optionalText(160),
  documentNumber: optionalText(80),
  registrationNumber: optionalText(80),
  district: optionalText(80),
  entityType: optionalText(100),
  registrationStatus: optionalText(80),
  issueDate: z.iso.date().optional(),
  expiryDate: z.iso.date().optional(),
  documentId: recordId().optional(),
});
