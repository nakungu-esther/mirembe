import { api, data } from './api';
import type { ApiData, PublicStats, SubmitReportResponse, SupportCategory, TrackedReport } from '@/types/api';

export interface SubmitReportInput {
  category: SupportCategory;
  district: string;
  community: string;
  description: string;
  peopleAffected: number;
  reporterName?: string;
  reporterContact?: string;
  /** Honeypot; must stay empty. */
  website?: string;
}

/** Public endpoints: no account needed. */
export const reportService = {
  submit: async (input: SubmitReportInput) => data(await api.post<ApiData<SubmitReportResponse>>('/reports', input)),
  track: async (referenceNumber: string) =>
    data(await api.get<ApiData<TrackedReport>>(`/reports/track/${encodeURIComponent(referenceNumber.trim().toUpperCase())}`)),
  /** Aggregate platform figures computed by the API. */
  publicStats: async () => data(await api.get<ApiData<PublicStats>>('/stats')),
};
