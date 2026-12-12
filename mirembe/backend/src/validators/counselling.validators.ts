import { z } from 'zod';
import { CounsellingSessionStatus, CounsellingType, CredentialStatus, DeliveryMode, ServiceAvailability } from '@prisma/client';
import { booleanQuery, optionalText, recordId } from './common.js';
import { listQuery } from '../utils/pagination.js';

export const counsellingType = z.enum(CounsellingType);
export const deliveryMode = z.enum(DeliveryMode);
const types = z.array(counsellingType).min(1, 'Choose at least one specialisation').max(9).transform((v) => [...new Set(v)]);
const modes = z.array(deliveryMode).min(1, 'Choose in person, remote or both').max(2).transform((v) => [...new Set(v)]);
const phone = z.string().trim().max(30).regex(/^[+\d][\d\s()-]{5,}$/, 'Enter a valid phone number');

const counsellorFields = {
  fullName: z.string().trim().min(3, 'Enter the counsellor’s full name').max(120),
  email: z.email('Enter a valid email address').trim().toLowerCase().optional().or(z.literal('').transform(() => undefined)),
  phone: phone.optional().or(z.literal('').transform(() => undefined)),
  qualifications: z.string().trim().min(3, 'List the counsellor’s qualifications').max(1000),
  specialisations: types,
  deliveryModes: modes,
  availability: z.enum(ServiceAvailability).default('AVAILABLE'),
  availabilityNote: optionalText(200),
  registrationBody: optionalText(160),
  registrationNumber: optionalText(80),
};

/** Registration body and number come as a pair: a number means nothing without the body that issued it. */
const pairedRegistration = (v: { registrationBody?: string | null; registrationNumber?: string | null }) =>
  Boolean(v.registrationBody) === Boolean(v.registrationNumber);
const pairMessage = { message: 'Give both the registration body and the registration number, or neither', path: ['registrationNumber'] };

export const createCounsellorBody = z.object(counsellorFields).refine(pairedRegistration, pairMessage);

export const updateCounsellorBody = z
  .object({
    fullName: counsellorFields.fullName.optional(),
    // null clears an optional field.
    email: counsellorFields.email.nullable(),
    phone: counsellorFields.phone.nullable(),
    qualifications: counsellorFields.qualifications.optional(),
    specialisations: types.optional(),
    deliveryModes: modes.optional(),
    availability: z.enum(ServiceAvailability).optional(),
    availabilityNote: optionalText(200).nullable(),
    registrationBody: optionalText(160).nullable(),
    registrationNumber: optionalText(80).nullable(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update');

export const counsellorListQuery = z.object({
  includeInactive: booleanQuery.optional(),
  specialisation: counsellingType.optional(),
});

/** Administrators confirm or reject a counsellor's professional registration after checking it with the issuing body. */
export const reviewCredentialBody = z
  .object({ status: z.enum(['VERIFIED', 'REJECTED']), note: optionalText(500) })
  .refine((v) => v.status !== 'REJECTED' || (v.note && v.note.length >= 5), { message: 'Say why the credential could not be verified', path: ['note'] });

export const adminCounsellorListQuery = listQuery(['createdAt', 'updatedAt', 'fullName'], 'updatedAt').extend({
  credentialStatus: z.enum(CredentialStatus).optional(),
});

export const counsellingCaseListQuery = listQuery(['createdAt', 'updatedAt'], 'updatedAt').extend({
  /** true: only cases with no counsellor yet. */
  unassigned: booleanQuery.optional(),
  counsellorId: recordId().optional(),
});

export const assignCounsellorBody = z.object({ counsellorId: recordId().nullable() });

const dateTime = z.coerce.date({ error: 'Enter a valid date and time' });

export const createSessionBody = z.object({
  /** Defaults to the case's assigned counsellor. */
  counsellorId: recordId().optional(),
  type: counsellingType,
  deliveryMode: deliveryMode,
  scheduledAt: dateTime,
  durationMinutes: z.coerce.number().int().min(5).max(480).optional(),
  isFollowUp: z.boolean().default(false),
});

export const updateSessionBody = z
  .object({
    status: z.enum(CounsellingSessionStatus).optional(),
    scheduledAt: dateTime.optional(),
    durationMinutes: z.coerce.number().int().min(5).max(480).nullable().optional(),
    deliveryMode: deliveryMode.optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update');

export const createNoteBody = z.object({ body: z.string().trim().min(3, 'Write the note').max(10000) });

/** The centre's session schedule. Defaults to scheduled sessions from now on. */
export const sessionListQuery = z.object({
  status: z.union([z.enum(CounsellingSessionStatus), z.string().transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)).pipe(z.array(z.enum(CounsellingSessionStatus)))])
    .transform((v) => (Array.isArray(v) ? v : [v])).optional(),
  counsellorId: recordId().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  /** true: only follow-up sessions. */
  followUp: booleanQuery.optional(),
  /** true: scheduled sessions whose time has passed with no outcome recorded. */
  overdue: booleanQuery.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
