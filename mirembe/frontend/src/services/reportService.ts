import { api, data } from './api';
import type { ApiData, PublicStats, SubmitReportResponse, SupportCategory, TrackedReport } from '@/types/api';

export interface SubmitReportInput {
  category?: SupportCategory;
  categories?: SupportCategory[];
  district: string;
  community: string;
  description: string;
  peopleAffected: number;
  urgency?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  subcounty?: string;
  consent: true;
  language?: string;
  reporterName?: string;
  reporterContact?: string;
  /** Verified CBOs in this district. Up to five. */
  cboIds?: string[];
  /** Honeypot; must stay empty. */
  website?: string;
}

/** Public endpoints: no account needed. */
export const reportService = {
  submit: async (input: SubmitReportInput, signal?: AbortSignal) =>
    data(await api.post<ApiData<SubmitReportResponse>>('/reports', input, { signal, timeout: 8_000 })),
  track: async (referenceNumber: string, code?: string) =>
    data(await api.get<ApiData<TrackedReport>>(`/reports/track/${encodeURIComponent(referenceNumber.trim().toUpperCase())}`, { params: code ? { code } : undefined })),
  /** Aggregate platform figures computed by the API. */
  publicStats: async () => data(await api.get<ApiData<PublicStats>>('/stats')),
};
