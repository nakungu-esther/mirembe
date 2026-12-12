import crypto from 'node:crypto';
import type { LocationVisibility, OrganizationType, SupportCategory } from '@prisma/client';

/** Services whose exact location could put the people they support at risk. */
export const SENSITIVE_CATEGORIES: SupportCategory[] = ['SHELTER', 'REHABILITATION', 'PROTECTION', 'WOMEN_FAMILY'];

/** True when only a general area may ever be published, whatever the organisation chose. */
export function mustHideExactLocation(type: OrganizationType, categories: SupportCategory[]): boolean {
  return type === 'REHABILITATION_CENTRE' || categories.some((c) => SENSITIVE_CATEGORIES.includes(c));
}

/**
 * The point the public map may show. EXACT keeps the registered point; otherwise the point is moved
 * a random 1–2 km in a random direction. The result is stored, so repeated requests cannot be
 * averaged to recover the real location.
 */
export function publicPoint(lat: number, lng: number, visibility: LocationVisibility, hide: boolean): { publicLatitude: number; publicLongitude: number; locationVisibility: LocationVisibility } {
  if (visibility === 'EXACT' && !hide) return { publicLatitude: lat, publicLongitude: lng, locationVisibility: 'EXACT' };
  const distanceKm = 1 + crypto.randomInt(0, 1000) / 1000;
  const bearing = (crypto.randomInt(0, 3600) / 3600) * 2 * Math.PI;
  const dLat = (distanceKm / 111.32) * Math.cos(bearing);
  const dLng = (distanceKm / (111.32 * Math.cos((lat * Math.PI) / 180))) * Math.sin(bearing);
  const round = (n: number) => Math.round(n * 1e5) / 1e5;
  return { publicLatitude: round(lat + dLat), publicLongitude: round(lng + dLng), locationVisibility: 'APPROXIMATE' };
}

/** The expiry date of the permit or licence in a registration, if it has one. */
export function registrationExpiry(details: unknown): Date | null {
  if (!details || typeof details !== 'object') return null;
  const d = details as { permitExpiry?: string; licenceExpiry?: string };
  const value = d.permitExpiry ?? d.licenceExpiry;
  return value ? new Date(`${value}T23:59:59Z`) : null;
}
