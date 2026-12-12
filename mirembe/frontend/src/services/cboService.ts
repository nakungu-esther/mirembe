import type { CboReportVisibility } from '@/types/api';
import { api, cleanParams, data, paged } from './api';
import type {
  Analytics, ApiData, CaseVerification, CboInterventionListItem, InterventionStatus, CaseVerificationStatus, CboDashboard, EligibleNgo, ListParams, NgoSummary, Paged, Referral, ReportDetail,
  ReportListItem, ReportStatus, SupportCategory, SupportRequest, SupportRequestDetail, SupportRequestListItem, SupportRequestStatus, Urgency,
} from '@/types/api';

export interface VerifyCaseInput {
  status: CaseVerificationStatus;
  findings: string;
  verificationDate: string;
  followUpNotes?: string;
}

export interface CreateSupportRequestInput {
  reportId: string;
  title: string;
  description: string;
  urgency: Urgency;
  requiredServices: string[];
  category?: SupportCategory;
  district?: string;
  community?: string;
  peopleAffected?: number;
  responseWindowHours?: number;
}

export interface NgoSearch extends ListParams { category?: SupportCategory; district?: string; availableOnly?: boolean }
export interface EligibleSearch { supportRequestId?: string; category?: SupportCategory; district?: string; service?: string; availableOnly?: boolean }

export const cboService = {
  dashboard: async () => data(await api.get<ApiData<CboDashboard>>('/cbo/dashboard')),
  analytics: async () => data(await api.get<ApiData<Analytics>>('/cbo/analytics')),
  interventions: async (f?: ListParams & { status?: InterventionStatus[] }) =>
    paged(await api.get<Paged<CboInterventionListItem>>('/cbo/interventions', { params: cleanParams(f) })),

  listReports: async (f?: ListParams & { status?: ReportStatus | ReportStatus[]; visibility?: 'ACTIVE' | 'ARCHIVED' }) => paged(await api.get<Paged<ReportListItem>>('/cbo/reports', { params: cleanParams(f) })),
  getReport: async (id: string) => data(await api.get<ApiData<ReportDetail>>(`/cbo/reports/${id}`)),
  editReport: async (id: string, input: Pick<ReportDetail, 'category' | 'district' | 'community' | 'description' | 'peopleAffected'>) =>
    data(await api.patch<ApiData<{ id: string }>>(`/cbo/reports/${id}`, input)),
  setReportVisibility: async (id: string, visibility: CboReportVisibility) =>
    data(await api.patch<ApiData<{ id: string }>>(`/cbo/reports/${id}/visibility`, { visibility })),
  verifyCase: async (id: string, input: VerifyCaseInput) => data(await api.post<ApiData<CaseVerification>>(`/cbo/reports/${id}/verify`, input)),

  createSupportRequest: async (input: CreateSupportRequestInput) => data(await api.post<ApiData<SupportRequest>>('/cbo/support-requests', input)),
  listSupportRequests: async (f?: ListParams & { status?: SupportRequestStatus[] }) =>
    paged(await api.get<Paged<SupportRequestListItem>>('/cbo/support-requests', { params: cleanParams(f) })),
  getSupportRequest: async (id: string) => data(await api.get<ApiData<SupportRequestDetail>>(`/cbo/support-requests/${id}`)),
  confirmOutcome: async (id: string, needAddressed: boolean, summary: string) =>
    data(await api.patch<ApiData<SupportRequest>>(`/cbo/support-requests/${id}/outcome`, { needAddressed, summary })),

  ngoDirectory: async (f?: NgoSearch) => paged(await api.get<Paged<NgoSummary>>('/cbo/ngos', { params: cleanParams({ ...f, availableOnly: f?.availableOnly ? 'true' : undefined }) })),
  eligibleNgos: async (f: EligibleSearch) =>
    data(await api.get<ApiData<EligibleNgo[]>>('/cbo/ngos/eligible', { params: cleanParams({ ...f, availableOnly: f.availableOnly === false ? 'false' : 'true' }) })),
};

/** Referral operations from the CBO side (dispatch, tracking, answering NGO questions). */
export const cboReferralService = {
  dispatch: async (supportRequestId: string, ngoIds: string[]) =>
    data(await api.post<ApiData<{ dispatched: number; referrals: Referral[] }>>(`/cbo/support-requests/${supportRequestId}/referrals`, { ngoIds })),
  listForRequest: async (supportRequestId: string) => data(await api.get<ApiData<Referral[]>>(`/cbo/support-requests/${supportRequestId}/referrals`)),
  replyToInformationRequest: async (referralId: string, message: string) =>
    data(await api.patch<ApiData<Referral>>(`/cbo/referrals/${referralId}/information-reply`, { message })),
};
