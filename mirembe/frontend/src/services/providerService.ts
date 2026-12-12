// NGOs and rehabilitation centres share one API under their own prefix (/ngo or /rehabilitation).
// The server admits only the matching role and scopes every call to the caller's organisation.
import { api, cleanParams, data, paged } from './api';
import type {
  Analytics, ApiData, Intervention, InterventionDetail, InterventionStatus, ListParams, NgoDashboard, NgoInterventionListItem, NgoReferral, Paged,
  ProviderRole, Referral, ReferralStatus,
} from '@/types/api';

export interface CreateInterventionInput {
  assistanceProvided: string;
  description?: string;
  status?: InterventionStatus;
  progress?: number;
  startDate?: string;
  expectedCompletionDate?: string;
}

export interface UpdateInterventionInput {
  note: string;
  status?: InterventionStatus;
  progress?: number;
  assistanceProvided?: string;
  description?: string;
  startDate?: string;
  completionDate?: string;
  outcome?: string;
  expectedCompletionDate?: string;
  challenges?: string;
  evidenceSummary?: string;
  /** Added to the evidence already attached. */
  evidenceFileIds?: string[];
}

export const PROVIDER_API_BASE: Record<ProviderRole, string> = { NGO: '/ngo', REHABILITATION_CENTRE: '/rehabilitation' };

export function providerService(role: ProviderRole) {
  const base = PROVIDER_API_BASE[role];
  return {
    dashboard: async () => data(await api.get<ApiData<NgoDashboard>>(`${base}/dashboard`)),
    analytics: async () => data(await api.get<ApiData<Analytics>>(`${base}/analytics`)),
    referrals: {
      list: async (f?: ListParams & { status?: ReferralStatus[] }) => paged(await api.get<Paged<NgoReferral>>(`${base}/referrals`, { params: cleanParams(f) })),
      get: async (id: string) => data(await api.get<ApiData<NgoReferral>>(`${base}/referrals/${id}`)),
      accept: async (id: string, note?: string) => data(await api.patch<ApiData<Referral>>(`${base}/referrals/${id}/accept`, { note })),
      decline: async (id: string, reason: string) => data(await api.patch<ApiData<Referral>>(`${base}/referrals/${id}/decline`, { reason })),
      requestInformation: async (id: string, message: string) => data(await api.patch<ApiData<Referral>>(`${base}/referrals/${id}/request-information`, { message })),
    },
    interventions: {
      create: async (referralId: string, input: CreateInterventionInput) => data(await api.post<ApiData<Intervention>>(`${base}/referrals/${referralId}/interventions`, input)),
      list: async (f?: ListParams & { status?: InterventionStatus[] }) => paged(await api.get<Paged<NgoInterventionListItem>>(`${base}/interventions`, { params: cleanParams(f) })),
      get: async (id: string) => data(await api.get<ApiData<InterventionDetail>>(`${base}/interventions/${id}`)),
      update: async (id: string, input: UpdateInterventionInput) => data(await api.patch<ApiData<Intervention>>(`${base}/interventions/${id}`, input)),
    },
  };
}
export type ProviderService = ReturnType<typeof providerService>;
