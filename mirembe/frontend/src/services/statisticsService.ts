import { api, cleanParams, data } from './api';
import type { ApiData, ListParams, PageMeta, Paged } from '@/types/api';
import type {
  AdminStatistic, AdminStatisticDetail, AdminStatisticSource, GeographicLevel, PlatformImpact, PublicStatistic, PublicStatisticHighlight,
  StatisticCategory, StatisticInput, StatisticReview, StatisticVerificationStatus, StatisticsOverview,
} from '@/types/statistics';

export interface PublicStatisticFilters extends ListParams { category?: StatisticCategory; geographicLevel?: GeographicLevel; search?: string }
export interface AdminStatisticFilters extends ListParams {
  status?: StatisticVerificationStatus; category?: StatisticCategory; geographicLevel?: GeographicLevel; sourceId?: string; outdated?: boolean; search?: string;
}
export interface AdminStatisticPage { data: AdminStatistic[]; meta: PageMeta & { countsByStatus: Partial<Record<StatisticVerificationStatus, number>> } }

export const statisticsKeys = {
  all: ['statistics'] as const,
  overview: () => [...statisticsKeys.all, 'overview'] as const,
  impact: () => [...statisticsKeys.all, 'impact'] as const,
  highlights: () => [...statisticsKeys.all, 'highlights'] as const,
  admin: () => [...statisticsKeys.all, 'admin'] as const,
};

export const statisticsService = {
  // A few verified national figures for the public first page: anyone.
  highlights: async () => data(await api.get<ApiData<PublicStatisticHighlight[]>>('/public/statistics/highlights')),
  // Verified national statistics: signed-in CBOs only.
  overview: async () => data(await api.get<ApiData<StatisticsOverview>>('/cbo/statistics/overview')),
  list: async (f?: PublicStatisticFilters) => (await api.get<Paged<PublicStatistic>>('/cbo/statistics', { params: cleanParams(f) })).data,
  // Mirembe platform activity, a separate dataset.
  impact: async () => data(await api.get<ApiData<PlatformImpact>>('/cbo/statistics/impact')),

  // Administrators.
  adminList: async (f?: AdminStatisticFilters) => (await api.get<AdminStatisticPage>('/admin/statistics', { params: cleanParams(f) })).data,
  adminGet: async (id: string) => data(await api.get<ApiData<AdminStatisticDetail>>(`/admin/statistics/${id}`)),
  sources: async () => data(await api.get<ApiData<AdminStatisticSource[]>>('/admin/statistics/sources')),
  create: async (body: StatisticInput & { candidateId?: string }) => data(await api.post<ApiData<AdminStatistic>>('/admin/statistics', body)),
  update: async (id: string, body: Partial<StatisticInput>) => data(await api.patch<ApiData<AdminStatistic & { returnedToReview: boolean }>>(`/admin/statistics/${id}`, body)),
  review: async (id: string, body: StatisticReview) => data(await api.patch<ApiData<AdminStatistic>>(`/admin/statistics/${id}/review`, body)),
  archive: async (id: string, reason: string) => data(await api.post<ApiData<AdminStatistic>>(`/admin/statistics/${id}/archive`, { reason })),
};
