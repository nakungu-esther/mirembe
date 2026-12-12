import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DIRECTORY_PAGE_SIZE, isAvailability, isOrganisationType, isServiceCategory } from '@/constants/directory';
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
  return p.size ? `?${p}` : '';
}

/** Parses directory filters from a query string. Unknown values are ignored. */
export function parseDirectoryQuery(params: URLSearchParams): DirectoryQuery {
  const category = params.get('category');
  const type = params.get('type');
  const availability = params.get('availability');
  const district = params.get('district');
  const page = Number(params.get('page'));
  return {
    search: params.get('q')?.trim().slice(0, 100) || undefined,
    category: isServiceCategory(category) ? category : undefined,
    district: district && DISTRICTS.includes(district) ? district : undefined,
    type: isOrganisationType(type) ? type : undefined,
    availability: isAvailability(availability) ? availability : undefined,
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

  const update = (patch: Partial<DirectoryQuery>) => {
    const live = new URLSearchParams(window.location.search);
    const next = { ...parseDirectoryQuery(live), page: 1, ...patch };
    const p = new URLSearchParams(directorySearch(next));
    const view = live.get('view');
    if (view) p.set('view', view);
    if (next.page && next.page > 1) p.set('page', String(next.page));
    setParams(p);
  };
  return { query, update };
}
