import { z } from 'zod';
import { SupportCategory } from '@prisma/client';

export const idParam = z.object({ id: z.uuid('Invalid id') });

export const category = z.enum(SupportCategory);
export const district = z.string().trim().min(2, 'District is required').max(80);
export const optionalText = (max: number) =>
  z.string().trim().max(max).optional().transform((v) => (v === '' ? undefined : v));

/** Accepts `a,b,c` or repeated query params and returns a string array. */
export const csv = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : v.split(',')).map((s) => s.trim()).filter(Boolean));

export const booleanQuery = z.enum(['true', 'false']).transform((v) => v === 'true');
