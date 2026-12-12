import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DIRECTORY_PAGE_SIZE, isAvailability, isBeneficiaryGroup, isOrganisationType, isSearchUrgency, isServiceCategory } from '@/constants/directory';
import { DISTRICTS } from '@/constants/districts';
import type { DirectoryQuery } from '@/types/directory';

/** Turns directory filters into a query string (for links between the list and the map). */
export function directorySearch(q: Partial<DirectoryQuery>): string {
  const p = new URLSearchParams();
  if (q.search) p.set('q', q.search);
  if (q.category) p.set('category', q.category);
  if (q.district) p.set('district', q.district);
  if (q.type) p.set('type', q.type);
  if (q.availability) p.set('availability', q.availability);
  if (q.beneficiary) p.set('for', q.beneficiary.toLowerCase());
  if (q.urgency) p.set('urgency', q.urgency.toLowerCase());
  return p.size ? `?${p}` : '';
}

/** Parses directory filters from a query string. Unknown values are ignored. */
export function parseDirectoryQuery(params: URLSearchParams): DirectoryQuery {
  const category = params.get('category');
  const type = params.get('type');
  const availability = params.get('availability');
  const district = params.get('district');
  const beneficiary = params.get('for')?.toUpperCase();
  const urgency = params.get('urgency')?.toUpperCase();
  const page = Number(params.get('page'));
  return {
    search: params.get('q')?.trim().slice(0, 100) || undefined,
    category: isServiceCategory(category) ? category : undefined,
    district: district && DISTRICTS.includes(district) ? district : undefined,
    type: isOrganisationType(type) ? type : undefined,
    availability: isAvailability(availability) ? availability : undefined,
    beneficiary: isBeneficiaryGroup(beneficiary) ? beneficiary : undefined,
    urgency: isSearchUrgency(urgency) ? urgency : undefined,
    page: Number.isInteger(page) && page > 1 ? page : 1,
    pageSize: DIRECTORY_PAGE_SIZE,
  };
}

/**
 * Directory filters kept in the URL, so a search can be bookmarked or shared.
 * Updates start from the live URL, not this render's copy, so quick successive changes
 * (a filter, then the map/list toggle) never overwrite each other.
 */
export function useDirectoryQuery() {
  const [params, setParams] = useSearchParams();
  const query = useMemo(() => parseDirectoryQuery(params), [params]);
  // Find Support asks the server only once the visitor has searched (or arrived with filters).
  const searched = params.get(SEARCHED) === '1' || hasFilters(query);

  const update = (patch: Partial<DirectoryQuery>) => {
    const live = new URLSearchParams(window.location.search);
    const next = { ...parseDirectoryQuery(live), page: 1, ...patch };
    const p = new URLSearchParams(directorySearch(next));
    const view = live.get('view');
    if (view) p.set('view', view);
    if (next.page && next.page > 1) p.set('page', String(next.page));
    // Every update is a visitor's action (a search, a filter, a page), so results should show.
    p.set(SEARCHED, '1');
    setParams(p);
  };
  return { query, update, searched };
}

/** URL flag: the visitor has run a search, even one without filters. */
export const SEARCHED = 'searched';

export function hasFilters(q: Partial<DirectoryQuery>): boolean {
  return !!(q.search || q.category || q.district || q.type || q.availability || q.beneficiary || q.urgency);
}
