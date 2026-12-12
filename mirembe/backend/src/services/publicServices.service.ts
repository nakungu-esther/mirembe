// Public Find Support: search across the services that verified organisations have listed publicly.
//
// Read-only. Nothing here creates a report, support request, referral or any other record, and nothing
// about users, beneficiaries, cases, referrals, verification documents, registration numbers or the
// registered coordinates is selected.
import { Prisma, type SupportCategory } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { notFound } from '../utils/errors.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import type { BeneficiaryGroup, PublicServiceSearch } from '../validators/publicServices.validators.js';

/** Categories the public directory offers, in display order, with the label people search by. */
export const PUBLIC_CATEGORIES: { value: SupportCategory; label: string }[] = [
  { value: 'EDUCATION', label: 'Education / School Fees' },
  { value: 'FOOD', label: 'Food and Nutrition' },
  { value: 'HEALTH', label: 'Healthcare / Medical' },
  { value: 'PROTECTION', label: 'Child Protection' },
  { value: 'SHELTER', label: 'Shelter / Accommodation' },
  { value: 'DISABILITY', label: 'Disability Support' },
  { value: 'LIVELIHOOD', label: 'Livelihoods / Skills Training' },
  { value: 'WOMEN_FAMILY', label: 'Women and Family Support' },
  { value: 'REHABILITATION', label: 'Rehabilitation / Recovery' },
  { value: 'COUNSELLING', label: 'Counselling / Psychosocial Support' },
  { value: 'EMERGENCY', label: 'Emergency Assistance' },
  { value: 'OTHER', label: 'Other' },
];

/**
 * Which stored target beneficiaries (the fixed list organisations choose from when they register a
 * service) serve each group a visitor can pick. null: no restriction ("myself", "someone else").
 * A service open to "Anyone in need" matches every group. Services with no beneficiaries recorded
 * are not claimed to serve a specific group.
 */
const BENEFICIARY_MATCH: Record<BeneficiaryGroup, { beneficiaries: string[]; categories?: SupportCategory[] } | null> = {
  MYSELF: null,
  SOMEONE_ELSE: null,
  CHILD: { beneficiaries: ['Children'] },
  FAMILY: { beneficiaries: ['Families'] },
  DISABILITY: { beneficiaries: ['People with disabilities'], categories: ['DISABILITY'] },
  COMMUNITY: { beneficiaries: [], categories: ['COMMUNITY_DEVELOPMENT', 'WATER_SANITATION'] },
};
const EVERYONE = 'Anyone in need';

/** "kampala" and "KAMPALA" -> "Kampala"; districts are stored in title case. */
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());

/**
 * An organisation whose services may be shown: verified, and the verification has not lapsed
 * (the expiry job may not have run yet). Pending, rejected, expired and unavailable organisations
 * are excluded.
 */
export function publicOrganisationWhere(now = new Date()): Prisma.OrganizationWhereInput {
  return { verificationStatus: 'VERIFIED', OR: [{ verificationExpiresAt: null }, { verificationExpiresAt: { gt: now } }] };
}

/** A service that may be shown: active (not withdrawn) and approved for public listing. Deleted services no longer exist. */
export const PUBLIC_SERVICE: Prisma.ServiceWhereInput = { isActive: true, isPubliclyListed: true };

const serviceSelect = {
  id: true, name: true, category: true, description: true, assistanceType: true, eligibility: true,
  districtsServed: true, targetBeneficiaries: true, availability: true, availableCapacity: true,
  referralRequirements: true, applicationInstructions: true, counsellingTypes: true, deliveryModes: true, updatedAt: true,
  organization: {
    select: {
      id: true, name: true, type: true, verificationStatus: true, verifiedAt: true, district: true, districtsServed: true,
      email: true, phone: true, website: true, operatingHours: true,
      acceptsPublicEnquiries: true, requiresReferral: true, howToRequestSupport: true,
    },
  },
} satisfies Prisma.ServiceSelect;

type Row = Prisma.ServiceGetPayload<{ select: typeof serviceSelect }>;

function toPublic(s: Row) {
  const o = s.organization;
  return {
    id: s.id,
    name: s.name,
    category: s.category,
    description: s.description,
    assistanceType: s.assistanceType,
    eligibility: s.eligibility,
    targetBeneficiaries: s.targetBeneficiaries,
    // A service with no districts of its own is offered where its organisation works.
    districtsServed: s.districtsServed.length ? s.districtsServed : [...new Set([o.district, ...o.districtsServed])],
    // As reported by the organisation. Capacity is a confirmed number of places only when given.
    availability: s.availability,
    availableCapacity: s.availableCapacity,
    availabilityUpdatedAt: s.updatedAt,
    referralRequirements: s.referralRequirements,
    requiresReferral: o.requiresReferral,
    applicationInstructions: s.applicationInstructions,
    howToAccess: s.applicationInstructions ?? o.howToRequestSupport,
    counsellingTypes: s.counsellingTypes,
    deliveryModes: s.deliveryModes,
    organization: {
      id: o.id,
      name: o.name,
      type: o.type,
      verificationStatus: o.verificationStatus,
      verifiedAt: o.verifiedAt,
      district: o.district,
      acceptsPublicEnquiries: o.acceptsPublicEnquiries,
      operatingHours: o.operatingHours,
      contact: { email: o.email, phone: o.phone, website: o.website },
    },
  };
}

export type PublicServiceResult = ReturnType<typeof toPublic>;

export function searchWhere(q: Partial<Omit<PublicServiceSearch, "page" | "pageSize">>): Prisma.ServiceWhereInput {
  const orgAnd: Prisma.OrganizationWhereInput[] = [publicOrganisationWhere()];
  const and: Prisma.ServiceWhereInput[] = [PUBLIC_SERVICE];

  if (q.category) and.push({ category: q.category });
  if (q.availability) and.push({ availability: q.availability });
  if (q.type) orgAnd.push({ type: q.type });

  if (q.district) {
    const names = [...new Set([q.district, titleCase(q.district)])];
    and.push({
      OR: [
        { districtsServed: { hasSome: names } },
        // No districts of its own: the organisation's head office and the districts it serves.
        {
          districtsServed: { isEmpty: true },
          organization: { OR: [{ district: { equals: q.district, mode: 'insensitive' } }, { districtsServed: { hasSome: names } }] },
        },
      ],
    });
  }

  // Sub-counties are not stored as structured data; the organisation's own list of the communities
  // it serves is the only public source.
  if (q.subCounty) orgAnd.push({ communitiesServed: { contains: q.subCounty, mode: 'insensitive' } });

  if (q.keyword) {
    const s = { contains: q.keyword, mode: 'insensitive' as const };
    const k = q.keyword.toLowerCase();
    const categories = PUBLIC_CATEGORIES.filter((c) => c.label.toLowerCase().includes(k)).map((c) => c.value);
    and.push({
      OR: [
        { name: s }, { description: s }, { assistanceType: s }, { eligibility: s },
        { organization: { name: s } },
        ...(categories.length ? [{ category: { in: categories } }] : []),
      ],
    });
  }

  const group = q.beneficiary ? BENEFICIARY_MATCH[q.beneficiary] : null;
  if (group) {
    and.push({
      OR: [
        { targetBeneficiaries: { hasSome: [...group.beneficiaries, EVERYONE] } },
        ...(group.categories ? [{ category: { in: group.categories } }] : []),
      ],
    });
  }

  return { AND: [...and, { organization: { AND: orgAnd } }] };
}

/**
 * Open services first (enum order: available, limited, waiting list, unavailable). When the need is
 * urgent, services with a stated number of open places come next. Urgency never adds or invents
 * availability; it only changes the order.
 */
export function searchOrder(q: Partial<Pick<PublicServiceSearch, "urgency">>): Prisma.ServiceOrderByWithRelationInput[] {
  const order: Prisma.ServiceOrderByWithRelationInput[] = [{ availability: 'asc' }];
  if (q.urgency === 'URGENT') order.push({ availableCapacity: { sort: 'desc', nulls: 'last' } });
  order.push({ organization: { name: 'asc' } }, { name: 'asc' }, { id: 'asc' });
  return order;
}

export async function searchServices(q: PublicServiceSearch) {
  const where = searchWhere(q);
  const [total, rows] = await Promise.all([
    prisma.service.count({ where }),
    prisma.service.findMany({ where, select: serviceSelect, orderBy: searchOrder(q), ...pageArgs(q) }),
  ]);
  return { items: rows.map(toPublic), meta: pageMeta(q, total) };
}

/** 404 for an unknown service and for one that is not public (inactive, unlisted, or its organisation not verified). */
export async function getPublicService(id: string) {
  const row = await prisma.service.findFirst({ where: { id, ...PUBLIC_SERVICE, organization: publicOrganisationWhere() }, select: serviceSelect });
  if (!row) throw notFound('Service');
  return toPublic(row);
}

/** The directory's categories, each with how many public services it has now. */
export async function publicCategories() {
  const counts = await prisma.service.groupBy({
    by: ['category'],
    where: { ...PUBLIC_SERVICE, organization: publicOrganisationWhere() },
    _count: { _all: true },
  });
  const byCategory = new Map(counts.map((c) => [c.category, c._count._all]));
  return PUBLIC_CATEGORIES.map((c) => ({ ...c, serviceCount: byCategory.get(c.value) ?? 0 }));
}

/** Districts where at least one public service is offered, with how many. */
export async function publicDistricts() {
  const rows = await prisma.$queryRaw<{ district: string; serviceCount: number }[]>(Prisma.sql`
    SELECT d AS district, COUNT(DISTINCT s.id)::int AS "serviceCount"
    FROM "Service" s
    JOIN "Organization" o ON o.id = s."organizationId"
    CROSS JOIN LATERAL unnest(
      CASE WHEN cardinality(s."districtsServed") > 0 THEN s."districtsServed"
           ELSE array_append(o."districtsServed", o.district) END
    ) AS d
    WHERE s."isActive" AND s."isPubliclyListed"
      AND o."verificationStatus" = 'VERIFIED'
      AND (o."verificationExpiresAt" IS NULL OR o."verificationExpiresAt" > now())
      AND d <> ''
    GROUP BY d
    ORDER BY d`);
  return rows;
}
