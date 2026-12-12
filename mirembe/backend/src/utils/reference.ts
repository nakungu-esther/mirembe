import type { Db } from '../lib/prisma.js';

/**
 * Returns the next human-readable reference for a prefix and year, e.g. MIR-2026-00001.
 * The counter is incremented with a single atomic upsert, so concurrent submissions
 * never receive the same number.
 */
export async function nextReference(db: Db, prefix: 'MIR' | 'REQ' | 'FRD', date = new Date()): Promise<string> {
  const scope = `${prefix}-${date.getUTCFullYear()}`;
  const rows = await db.$queryRaw<{ value: number }[]>`
    INSERT INTO "ReferenceCounter" ("scope", "value") VALUES (${scope}, 1)
    ON CONFLICT ("scope") DO UPDATE SET "value" = "ReferenceCounter"."value" + 1
    RETURNING "value"`;
  const value = rows[0]?.value;
  if (value === undefined) throw new Error('Reference counter did not return a value');
  return formatReference(scope, value);
}

export const formatReference = (scope: string, value: number) => `${scope}-${String(value).padStart(5, '0')}`;

export const REFERENCE_PATTERN = /^MIR-\d{4}-\d{5,}$/;
