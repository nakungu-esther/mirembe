import { z } from 'zod';
import { EnquiryStatus } from '@prisma/client';
import { optionalText } from './common.js';

export const enquiryListQuery = z.object({
  status: z.enum(EnquiryStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** The organisation records whether it has contacted the person, with an optional private note. */
export const enquiryUpdateBody = z.object({
  status: z.enum(EnquiryStatus),
  note: optionalText(500).nullable().optional(),
});
