import type { SupportCategory } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { notFound } from '../utils/errors.js';
import type { OrgUser } from '../types/auth.js';

const OPEN = new Set(['AVAILABLE', 'LIMITED']);

function serves(districts: string[], district: string) {
  const target = district.toLowerCase();
  return districts.some((item) => item.toLowerCase() === target);
}

/** Compares this CBO’s requests with verified provider coverage in its district. */
export async function serviceGaps(user: OrgUser) {
  const org = await prisma.organization.findUnique({ where: { id: user.organizationId }, select: { district: true } });
  if (!org) throw notFound('Organisation');
  const requests = await prisma.supportRequest.findMany({
    where: { cboId: user.organizationId },
    select: { category: true, status: true, referrals: { select: { status: true } } },
  });
  if (requests.length === 0) {
    return { district: org.district, items: [], limitation: 'This organisation has no support requests yet, so service gaps cannot be calculated.' };
  }
  const categories = [...new Set(requests.map((request) => request.category))];
  const services = await prisma.service.findMany({
    where: {
      isActive: true,
      category: { in: categories },
      organization: { type: { in: ['NGO', 'REHABILITATION_CENTRE'] }, verificationStatus: 'VERIFIED' },
    },
    select: {
      category: true, availability: true, availableCapacity: true, districtsServed: true, organizationId: true,
      organization: { select: { district: true, districtsServed: true, verificationExpiresAt: true } },
    },
  });
  const now = new Date();
  const covered = services.filter((service) => {
    if (service.organization.verificationExpiresAt && service.organization.verificationExpiresAt <= now) return false;
    const districts = service.districtsServed.length ? service.districtsServed : [service.organization.district, ...service.organization.districtsServed];
    return serves(districts, org.district);
  });
  const items = categories.map((category) => {
    const mine = requests.filter((request) => request.category === category);
    const declined = mine.reduce((total, request) => total + request.referrals.filter((referral) => referral.status === 'DECLINED').length, 0);
    const unresolved = mine.filter((request) => request.status === 'UNRESOLVED' || request.status === 'ESCALATED').length;
    const matching = covered.filter((service) => service.category === category);
    const providers = new Set(matching.map((service) => service.organizationId));
    const openProviders = new Set(matching.filter((service) => OPEN.has(service.availability) && service.availableCapacity !== 0).map((service) => service.organizationId));
    const recommendation = mine.length > 0 && providers.size === 0
      ? 'No listed verified service was found for this district. That is not confirmation that no service exists; the directory may be incomplete.'
      : null;
    return {
      category,
      requests: mine.length,
      declinedReferrals: declined,
      unresolvedRequests: unresolved,
      verifiedProviders: providers.size,
      providersReportingOpenCapacity: openProviders.size,
      recommendation,
    };
  });
  return {
    district: org.district,
    source: 'This organisation’s support requests, compared with verified provider services that list this district.',
    items,
    limitation: null as string | null,
  };
}

function monthKey(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Forecasts next month’s request count from this organisation’s own history.
 * Fewer than three months with requests is not enough; nothing is filled in.
 */
export async function demandForecast(user: OrgUser) {
  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - 11, 1);
  since.setUTCHours(0, 0, 0, 0);
  const rows = await prisma.supportRequest.findMany({
    where: { cboId: user.organizationId, createdAt: { gte: since } },
    select: { category: true, createdAt: true },
  });
  const byCategory = new Map<SupportCategory, Map<string, number>>();
  for (const row of rows) {
    const months = byCategory.get(row.category) ?? new Map<string, number>();
    const key = monthKey(row.createdAt);
    months.set(key, (months.get(key) ?? 0) + 1);
    byCategory.set(row.category, months);
  }
  const next = new Date();
  next.setUTCMonth(next.getUTCMonth() + 1, 1);
  const forecastPeriod = monthKey(next);
  const items = [...byCategory.entries()].flatMap(([category, months]) => {
    if (months.size < 3) return [];
    const keys = [...months.keys()].sort();
    const recent = keys.slice(-3);
    const value = Math.round((recent.reduce((total, key) => total + (months.get(key) ?? 0), 0) / recent.length) * 10) / 10;
    return [{
      category,
      forecastPeriod,
      sourcePeriod: `${keys[0]} to ${keys[keys.length - 1]}`,
      methodology: 'Average of the three most recent months in which this organisation created a support request in this category.',
      forecastRequests: value,
      confidence: 'LOW' as const,
      monthsWithRequests: months.size,
    }];
  });
  return {
    notice: 'These figures are forecasts from this organisation’s support requests. They are not published statistics.',
    items,
    limitation: items.length === 0 ? 'Fewer than three months of support requests are recorded for any category, so no forecast is shown.' : null,
  };
}
