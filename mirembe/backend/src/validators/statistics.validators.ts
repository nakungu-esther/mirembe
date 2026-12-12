import { z } from 'zod';
import { GeographicLevel, StatisticCategory, StatisticClassification, StatisticUnit, StatisticValueQualifier, StatisticVerificationStatus } from '@prisma/client';
import { booleanQuery, recordId } from './common.js';
import { listQuery } from '../utils/pagination.js';

const thisYear = () => new Date().getFullYear();
const year = (label: string) => z.coerce.number().int(`${label} must be a whole year`).min(1950, `${label} is too early`).refine((y) => y <= thisYear(), `${label} cannot be in the future`);
const text = (min: number, max: number, label: string) => z.string().trim().min(min, `${label} must be at least ${min} characters`).max(max, `${label} must be at most ${max} characters`);
const optional = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

/** Only https links to the document itself: the public page opens them directly. */
const sourceUrl = z
  .string()
  .trim()
  .max(500)
  .url('Enter the full address of the source document')
  .refine((u) => u.startsWith('https://'), 'The source link must start with https://');

export const sourceBody = z.object({
  organization: text(2, 200, 'Source organisation'),
  title: text(5, 300, 'Source title'),
  url: sourceUrl,
  publicationYear: year('Publication year'),
}).strict();

const fields = {
  title: text(5, 200, 'Indicator name'),
  description: text(10, 1000, 'Description'),
  category: z.enum(StatisticCategory),
  indicatorCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{3,80}$/, 'Indicator code: 3–80 capital letters, digits or underscores'),
  value: z.coerce.number().finite().min(0, 'Value cannot be negative'),
  valueQualifier: z.enum(StatisticValueQualifier),
  unit: z.enum(StatisticUnit),
  country: text(2, 80, 'Country'),
  geographicLevel: z.enum(GeographicLevel),
  geographicArea: text(2, 150, 'Geographic area'),
  populationGroup: text(2, 300, 'Population group'),
  ageRange: optional(60),
  breakdownDimension: optional(60),
  breakdownValue: optional(80),
  dataPeriod: text(4, 40, 'Data period'),
  dataYear: year('Data year'),
  publicationYear: year('Publication year'),
  source: sourceBody,
  sourceLocation: optional(300),
  methodology: text(10, 2000, 'Methodology'),
  caveats: optional(1000),
  isHeadline: z.boolean(),
};

export const createStatisticBody = z
  .object({
    ...fields,
    valueQualifier: fields.valueQualifier.default('EXACT'),
    country: fields.country.default('Uganda'),
    isHeadline: fields.isHeadline.default(false),
    // The verified statistic this one replaces (for example a newer survey round).
    supersedesId: recordId('Invalid statistic id').optional(),
    classification: z.enum(StatisticClassification).optional(),
  })
  .strict();

export const updateStatisticBody = z.object(fields).partial().strict().refine((b) => Object.keys(b).length > 0, 'Nothing to update');

export const reviewStatisticBody = z.discriminatedUnion('decision', [
  z.object({
    decision: z.literal('VERIFY'),
    // The reviewer confirms they opened the source and found the figure there.
    sourceChecked: z.literal(true, 'Open the source and confirm the figure appears in it before verifying'),
    note: optional(1000),
  }).strict(),
  z.object({
    decision: z.literal('REJECT'),
    note: text(5, 1000, 'Reason'),
  }).strict(),
]);

export const archiveStatisticBody = z.object({ reason: text(5, 500, 'Reason') }).strict();

export const adminStatisticListQuery = listQuery(['updatedAt', 'createdAt', 'dataYear', 'lastVerifiedAt', 'title'], 'updatedAt').extend({
  status: z.enum(StatisticVerificationStatus).optional(),
  category: z.enum(StatisticCategory).optional(),
  geographicLevel: z.enum(GeographicLevel).optional(),
  sourceId: recordId('Invalid source id').optional(),
  outdated: booleanQuery.optional(),
  search: z.string().trim().max(120).optional(),
}).strict();

export const publicStatisticListQuery = listQuery(['dataYear', 'title', 'category'], 'dataYear').extend({
  category: z.enum(StatisticCategory).optional(),
  geographicLevel: z.enum(GeographicLevel).optional(),
  classification: z.enum(StatisticClassification).optional(),
  search: z.string().trim().max(120).optional(),
}).strict();

export type CreateStatisticInput = z.infer<typeof createStatisticBody>;
export type UpdateStatisticInput = z.infer<typeof updateStatisticBody>;
export type ReviewStatisticInput = z.infer<typeof reviewStatisticBody>;
export type AdminStatisticListQuery = z.infer<typeof adminStatisticListQuery>;
export type PublicStatisticListQuery = z.infer<typeof publicStatisticListQuery>;
