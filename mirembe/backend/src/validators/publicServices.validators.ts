import { z } from 'zod';
import { recordId } from './common.js';
import { OrganizationType, ServiceAvailability, SupportCategory } from '@prisma/client';

/** Optional trimmed text; empty strings count as "not given". */
const text = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

/** Case-insensitive enum: `education`, `EDUCATION` and `women-family` are all accepted. */
const looseEnum = <const T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toUpperCase().replace(/[\s-]+/g, '_') || undefined : v),
    z.enum(values).optional(),
  );

/** Who the visitor is looking for help for. Matched against the structured target beneficiaries. */
export const BENEFICIARY_GROUPS = ['MYSELF', 'CHILD', 'FAMILY', 'DISABILITY', 'COMMUNITY', 'SOMEONE_ELSE'] as const;
export type BeneficiaryGroup = (typeof BENEFICIARY_GROUPS)[number];

/** A search preference only. It orders results; it never creates a report or request. */
export const SEARCH_URGENCY = ['URGENT', 'SOON', 'NOT_SURE'] as const;
export type SearchUrgency = (typeof SEARCH_URGENCY)[number];

const beneficiaryAliases: Record<string, BeneficiaryGroup> = {
  SELF: 'MYSELF', ME: 'MYSELF', CHILDREN: 'CHILD', FAMILIES: 'FAMILY',
  PERSON_WITH_DISABILITY: 'DISABILITY', PERSON_WITH_A_DISABILITY: 'DISABILITY', OTHER: 'SOMEONE_ELSE',
};
const urgencyAliases: Record<string, SearchUrgency> = { NEEDED_SOON: 'SOON' };

const aliased = <const T extends readonly [string, ...string[]]>(values: T, aliases: Record<string, T[number]>) =>
  z.preprocess((v) => {
    if (typeof v !== 'string') return v;
    const key = v.trim().toUpperCase().replace(/[\s-]+/g, '_');
    return key ? (aliases[key] ?? key) : undefined;
  }, z.enum(values).optional());

/** The Find Support filters, shared by search and by enquiries sent with a search. */
export const searchCriteria = z.object({
  category: looseEnum(Object.values(SupportCategory) as [SupportCategory, ...SupportCategory[]]),
  district: text(80),
  subCounty: text(80),
  keyword: text(120),
  beneficiary: aliased(BENEFICIARY_GROUPS, beneficiaryAliases),
  urgency: aliased(SEARCH_URGENCY, urgencyAliases),
  // Filters the existing Find Support sidebar also offers.
  type: looseEnum(Object.values(OrganizationType) as [OrganizationType, ...OrganizationType[]]),
  availability: looseEnum(Object.values(ServiceAvailability) as [ServiceAvailability, ...ServiceAvailability[]]),
});

export const publicServiceSearchQuery = searchCriteria
  .extend({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(50).optional(),
    // Alias of limit, matching the rest of the API.
    pageSize: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict()
  .transform(({ limit, pageSize, ...q }) => ({ ...q, pageSize: limit ?? pageSize ?? 10 }));

const phone = z.string().trim().max(30).regex(/^[+\d][\d\s()-]{5,}$/, 'Enter a valid phone number');

/**
 * POST /api/public/enquiries: contact details left on Find Support for the matching organisations.
 * A phone number or an email is required, and so is consent to share them.
 */
export const enquiryBody = z
  .object({
    name: text(120),
    phone: phone.optional().or(z.literal('').transform(() => undefined)),
    email: z.email('Enter a valid email address').trim().toLowerCase().max(200).optional().or(z.literal('').transform(() => undefined)),
    message: text(500),
    consent: z.literal(true, { error: 'Tick the box to let the organisations contact you' }),
    search: searchCriteria.strict().optional().transform((v) => v ?? {}),
  })
  .strict()
  .refine((v) => v.phone || v.email, { message: 'Give a phone number or an email address', path: ['phone'] });

export type PublicServiceSearch = z.infer<typeof publicServiceSearchQuery>;

export const publicIdParams = z.object({ id: recordId('Invalid id') });
