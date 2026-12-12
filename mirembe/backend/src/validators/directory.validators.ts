import { z } from 'zod';
import { recordId } from './common.js';

const text = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

export const directoryMapQuery = z.object({
  search: text(120),
  category: z.enum(['FOOD', 'SHELTER', 'HEALTH', 'EDUCATION', 'PROTECTION', 'LIVELIHOOD', 'WATER_SANITATION', 'DISABILITY', 'COMMUNITY_DEVELOPMENT', 'WOMEN_FAMILY', 'REHABILITATION', 'COUNSELLING', 'EMERGENCY', 'OTHER']).optional(),
  district: text(80),
  type: z.enum(['NGO', 'CBO', 'REHABILITATION_CENTRE']).optional(),
  availability: z.enum(['AVAILABLE', 'LIMITED', 'WAITLIST', 'UNAVAILABLE', 'FULL', 'TEMPORARILY_UNAVAILABLE', 'CLOSED']).optional(),
  // Counselling: the kind of counselling, and in person or remote. Either implies category COUNSELLING.
  counsellingType: z.enum(['INDIVIDUAL', 'GROUP', 'FAMILY', 'ADDICTION', 'MENTAL_HEALTH', 'TRAUMA', 'CRISIS', 'RELAPSE_PREVENTION', 'AFTERCARE']).optional(),
  delivery: z.enum(['IN_PERSON', 'REMOTE']).optional(),
});

export const directoryListQuery = directoryMapQuery.extend({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});

export const directoryIdParams = z.object({ id: recordId() });
