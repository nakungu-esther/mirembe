import { z } from 'zod';
import { SupportCategory } from '@prisma/client';

/**
 * A record id: 8-4-4-4-12 hexadecimal. Deliberately not z.uuid(), which in Zod 4 also requires the
 * RFC 9562 version and variant bits: ids created outside Prisma's uuid() (imports, seeds, other tools)
 * are valid primary keys but can fail that check, which turned lookups of real records into 400s.
 * Anything not shaped like an id is still rejected before it reaches the database.
 */
export const recordId = (message = 'Invalid id') => z.guid(message);

export const idParam = z.object({ id: recordId() });

export const category = z.enum(SupportCategory);
export const district = z.string().trim().min(2, 'District is required').max(80);
export const optionalText = (max: number) =>
  z.string().trim().max(max).optional().transform((v) => (v === '' ? undefined : v));

/** Accepts `a,b,c` or repeated query params and returns a string array. */
export const csv = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : v.split(',')).map((s) => s.trim()).filter(Boolean));

export const booleanQuery = z.enum(['true', 'false']).transform((v) => v === 'true');
