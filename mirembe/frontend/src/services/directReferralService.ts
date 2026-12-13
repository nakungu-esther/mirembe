import { api, data, paged } from './api';
import type { ApiData, Paged, Referral, ReferralStatus, SupportCategory, Urgency } from '@/types/api';
import type { StoredFile } from '@/types/cbo';

export interface DirectReferral extends Referral {
  caseReference: string; category: SupportCategory; service: { id: string; name: string };
  ngo: { id: string; name: string }; reason: string; needDescription: string;
  district: string; subcounty: string; community: string; urgency: Urgency;
  preferredDate: string; peopleAffected: number; consentedAt: string; message: string | null;
  alternativeForId: string | null; _count?: { followUps: number };
}
export interface DirectDetail extends DirectReferral {
  files: StoredFile[];
  followUps: { id: string; message: string; createdAt: string; author: { fullName: string } }[];
  alternatives: { id: string; status: ReferralStatus; ngo: { id: string; name: string } }[];
  history: { id: string; action: string; createdAt: string }[];
}
export interface DirectInput {
  caseReference: string; category: SupportCategory; ngoId: string; serviceId: string;
  reason: string; needDescription: string; district: string; subcounty: string; community: string;
  urgency: Urgency; peopleAffected: number; preferredDate: string; consent: boolean;
  documentIds: string[]; message: string; alternativeForId?: string;
}

export const directReferralService = {
  list: async (params: { page: number; search?: string; status?: ReferralStatus; followedUp?: 'true' }) =>
    paged(await api.get<Paged<DirectReferral>>('/cbo/direct-referrals', { params })),
  get: async (id: string) => data(await api.get<ApiData<DirectDetail>>('/cbo/direct-referrals/' + id)),
  providers: async (category: SupportCategory) => data(await api.get<ApiData<{
    id: string; name: string; type: 'NGO' | 'REHABILITATION_CENTRE'; district: string; services: { id: string; name: string }[];
  }[]>>('/cbo/direct-referrals/providers', { params: { category } })),
  create: async (input: DirectInput) => data(await api.post<ApiData<DirectReferral>>('/cbo/direct-referrals', input)),
  followUp: async (id: string, message: string) => data(await api.post<ApiData<unknown>>('/cbo/direct-referrals/' + id + '/follow-ups', { message })),
};
