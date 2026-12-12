// Public support directory: what anyone may see about verified organisations and their services.
// Nothing about beneficiaries, reports, cases, referrals, users, documents, registration numbers
// or internal notes is selected here, and the registered coordinates are never read.
import type { OrganizationType, Prisma, ServiceAvailability, SupportCategory } from '@prisma/client';
import type { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { notFound } from '../utils/errors.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';
import { mustHideExactLocation } from '../utils/location.js';
import { PUBLIC_SERVICE, publicOrganisationWhere } from './publicServices.service.js';
import { applyHumanTranslations } from './contentTranslation.service.js';
import type { directoryListQuery, directoryMapQuery } from '../validators/directory.validators.js';

export const MAP_CAP = 500;

type Filters = z.infer<typeof directoryMapQuery>;

const summarySelect = {
  id: true, name: true, type: true, verificationStatus: true, verifiedAt: true, district: true, districtsServed: true,
  description: true, eligibilityCriteria: true, availability: true, acceptsPublicEnquiries: true,
  locationVisibility: true, publicLatitude: true, publicLongitude: true,
  verificationChecks: { where: { status: 'VERIFIED', result: { not: 'NOT_APPLICABLE' } }, select: { kind: true } },
  services: {
    where: PUBLIC_SERVICE,
    orderBy: [{ category: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, category: true, availability: true, counsellingTypes: true, deliveryModes: true },
  },
} satisfies Prisma.OrganizationSelect;

function where(q: Filters): Prisma.OrganizationWhereInput {
  const and: Prisma.OrganizationWhereInput[] = [publicOrganisationWhere()];
  if (q.type) and.push({ type: q.type });
  if (q.search) {
    const s = { contains: q.search, mode: 'insensitive' as const };
    and.push({ OR: [{ name: s }, { services: { some: { ...PUBLIC_SERVICE, OR: [{ name: s }, { description: s }] } } }] });
  }
  if (q.district) {
    and.push({
      OR: [
        { district: { equals: q.district, mode: 'insensitive' } },
        { districtsServed: { has: q.district } },
        { services: { some: { ...PUBLIC_SERVICE, districtsServed: { has: q.district } } } },
      ],
    });
  }
  // A counselling type or delivery mode implies a counselling service.
  const category = q.counsellingType || q.delivery ? 'COUNSELLING' : q.category;
  if (category) {
    // Availability, counselling type and delivery then apply to one and the same service.
    and.push({
      services: {
        some: {
          ...PUBLIC_SERVICE,
          category,
          ...(q.availability && { availability: q.availability }),
          ...(q.counsellingType && { counsellingTypes: { has: q.counsellingType } }),
          ...(q.delivery && { deliveryModes: { has: q.delivery } }),
        },
      },
    });
  } else if (q.availability) {
    and.push({ OR: [{ availability: q.availability }, { services: { some: { ...PUBLIC_SERVICE, availability: q.availability } } }] });
  }
  return { AND: and };
}

type Row = Prisma.OrganizationGetPayload<{ select: typeof summarySelect }>;

/**
 * The published point. An organisation whose stored point is still EXACT but which now must be
 * hidden (it added a sensitive service) is shown without a location rather than at its real address.
 */
function location(o: { type: OrganizationType; locationVisibility: 'EXACT' | 'APPROXIMATE'; publicLatitude: number | null; publicLongitude: number | null }, categories: SupportCategory[]) {
  if (o.publicLatitude === null || o.publicLongitude === null) return null;
  if (o.locationVisibility === 'EXACT' && mustHideExactLocation(o.type, categories)) return null;
  return { latitude: o.publicLatitude, longitude: o.publicLongitude, precision: o.locationVisibility };
}

function summary(o: Row) {
  return {
    id: o.id,
    name: o.name,
    type: o.type,
    verificationStatus: o.verificationStatus,
    verifiedAt: o.verifiedAt,
    confirmedChecks: o.verificationChecks.map((check) => check.kind),
    district: o.district,
    districtsServed: o.districtsServed,
    description: o.description,
    eligibilitySummary: o.eligibilityCriteria,
    availability: o.availability,
    acceptsPublicEnquiries: o.acceptsPublicEnquiries,
    services: o.services,
    location: location(o, o.services.map((s) => s.category)),
  };
}

const RANK: Record<ServiceAvailability, number> = { AVAILABLE: 0, LIMITED: 1, WAITLIST: 2, UNAVAILABLE: 3, FULL: 4, TEMPORARILY_UNAVAILABLE: 5, CLOSED: 6 };

export async function listDirectory(q: z.infer<typeof directoryListQuery>, language?: string) {
  const w = where(q);
  // Available organisations first, then by name.
  const [total, rows] = await Promise.all([
    prisma.organization.count({ where: w }),
    prisma.organization.findMany({ where: w, select: summarySelect, orderBy: [{ availability: 'asc' }, { name: 'asc' }], ...pageArgs(q) }),
  ]);
  return { items: await applyHumanTranslations(rows.map(summary), language), meta: pageMeta(q, total) };
}

export async function mapDirectory(q: Filters) {
  const w = where(q);
  const [total, rows] = await Promise.all([
    prisma.organization.count({ where: w }),
    prisma.organization.findMany({ where: w, select: summarySelect, orderBy: { name: 'asc' }, take: MAP_CAP }),
  ]);
  const data = rows.map(summary).sort((a, b) => RANK[a.availability] - RANK[b.availability] || a.name.localeCompare(b.name));
  return { data, meta: { total, withoutLocation: data.filter((d) => d.location === null).length, truncated: total > rows.length } };
}

/** 404 for unknown, unverified and lapsed organisations alike. Only publicly listed services are included. */
export async function getDirectoryOrganisation(id: string, language?: string) {
  const o = await prisma.organization.findFirst({
    where: { id, ...publicOrganisationWhere() },
    select: {
      ...summarySelect,
      email: true, phone: true, website: true, address: true, communitiesServed: true, operatingHours: true,
      availableCapacity: true, requiresReferral: true, howToRequestSupport: true,
      services: {
        where: PUBLIC_SERVICE,
        orderBy: [{ category: 'asc' }, { name: 'asc' }],
        select: {
          id: true, name: true, category: true, availability: true, description: true, assistanceType: true, eligibility: true,
          districtsServed: true, targetBeneficiaries: true, availableCapacity: true, referralRequirements: true, applicationInstructions: true,
          counsellingTypes: true, deliveryModes: true,
        },
      },
    },
  });
  if (!o) throw notFound('Organisation');
  const loc = location(o, o.services.map((s) => s.category));
  const { services, eligibilityCriteria, verificationChecks, locationVisibility: _v, publicLatitude: _a, publicLongitude: _b, ...rest } = o;
  const result = {
    ...rest,
    eligibilitySummary: eligibilityCriteria,
    confirmedChecks: verificationChecks.map((check) => check.kind),
    location: loc,
    // The street address would reveal what an approximate area is meant to hide.
    address: loc?.precision === 'EXACT' ? o.address : null,
    services,
  };
  const [translated] = await applyHumanTranslations([result], language);
  return translated ?? result;
}
