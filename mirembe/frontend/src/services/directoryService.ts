import { api, ApiError, cleanParams, data, paged } from './api';
import type { ApiData, Paged } from '@/types/api';
import type {
  DirectoryQuery, MapQuery, MapResult, PublicOrganisationProfile, PublicOrganisationSummary,
} from '@/types/directory';

/**
 * Public organisation directory. No sign-in needed. The endpoints are specified in
 * docs/public-directory-api.md; until the API serves them, every view shows an "unavailable" state.
 */
export const DIRECTORY_ENDPOINTS = {
  list: '/directory/organizations',
  map: '/directory/organizations/map',
  detail: (id: string) => `/directory/organizations/${encodeURIComponent(id)}`,
} as const;

/** The API answered, but it has no such endpoint (not deployed yet), rather than "no such organisation". */
export function isEndpointMissing(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 501 || (err.status === 404 && /^No route for/i.test(err.message)));
}

/** Defence in depth: the directory never shows an organisation that is not verified. */
const verifiedOnly = (items: PublicOrganisationSummary[]) => items.filter((o) => o.verificationStatus === 'VERIFIED');

export const directoryService = {
  async list(query: DirectoryQuery): Promise<Paged<PublicOrganisationSummary>> {
    const res = paged(await api.get<Paged<PublicOrganisationSummary>>(DIRECTORY_ENDPOINTS.list, { params: cleanParams(query) }));
    return { ...res, data: verifiedOnly(res.data) };
  },

  /** Every matching organisation with a public location, for the map (not paged; the server caps it). */
  async map(query: MapQuery): Promise<MapResult> {
    const res = (await api.get<MapResult>(DIRECTORY_ENDPOINTS.map, { params: cleanParams(query) })).data;
    return { ...res, data: verifiedOnly(res.data) };
  },

  async get(id: string): Promise<PublicOrganisationProfile> {
    const org = data(await api.get<ApiData<PublicOrganisationProfile>>(DIRECTORY_ENDPOINTS.detail(id)));
    if (org.verificationStatus !== 'VERIFIED') throw new ApiError('This organisation is not listed in the public directory.', 404, 'NOT_FOUND');
    return org;
  },
};

export const directoryKeys = {
  all: ['directory'] as const,
  list: (q: DirectoryQuery) => ['directory', 'list', q] as const,
  detail: (id: string) => ['directory', 'detail', id] as const,
  map: (q: MapQuery) => ['directory', 'map', q] as const,
};
