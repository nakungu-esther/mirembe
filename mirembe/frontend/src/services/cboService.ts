import { api, cleanParams, data, paged } from './api';
import type {
  Analytics, ApiData, CboInterventionListItem, InterventionStatus, CboDashboard, EligibleNgo, ListParams, NgoSummary, Organization, PageMeta, Paged, Referral,
  ReferralStatus, ReportDetail, ReportListItem, ReportStatus, Service, SupportCategory, SupportRequest, SupportRequestDetail, SupportRequestListItem,
  SupportRequestStatus, Urgency,
} from '@/types/api';
import type {
  CaseOutcome, CaseOutcomeStatus, CboInterventionDetail, CboReferralDetail, CboReferralListItem, CboPermission, CboStaffRole, CommunityTrends, ComplianceReminder,
  ComplianceReport, ComplianceReportStatus, ComplianceReportType, EscalationItem, EscalationNote, EscalationReason, InvitationInfo, MembershipDetail,
  MembershipListItem, MembershipStatus, NeedsAssessment, StaffInvitation, StaffMember, StoredFile, StoredFilePurpose,
} from '@/types/cbo';

export interface CreateSupportRequestInput {
  reportId: string;
  title: string;
  description: string;
  urgency: Urgency;
  requiredServices: string[];
  category?: SupportCategory;
  district?: string;
  subcounty?: string;
  community?: string;
  peopleAffected?: number;
  expectedAssistanceDate?: string;
  additionalInformation?: string;
  documentIds?: string[];
  responseWindowHours?: number;
  /** Dispatch to these NGOs in the same transaction. */
  ngoIds?: string[];
}

export interface OutcomeInput {
  status: CaseOutcomeStatus;
  interventionId?: string;
  assistanceReceived: string;
  peopleSupported: number;
  description: string;
  remainingNeeds?: string;
  followUpRequired: boolean;
  followUpDate?: string;
  documentIds?: string[];
  confirmed: true;
}

export interface NeedsAssessmentInput {
  title: string; district: string; subcounty: string; parish?: string; village?: string; assessmentDate: string; category: SupportCategory;
  description: string; estimatedAffected?: number; ageGroup?: string; genderBreakdown?: string; evidenceSource: string; priority: Urgency; existingInterventions?: string;
  unmetNeeds: string; recommendedSupport: string; documentIds?: string[];
}

export interface MembershipInput {
  fullName: string; phone: string; email?: string; district: string; subcounty?: string; reason: string; experience?: string; consent: true; documentIds?: string[];
}
export type MembershipDecision =
  | { action: 'APPROVE'; note?: string }
  | { action: 'DECLINE'; reason: string }
  | { action: 'REQUEST_INFORMATION'; message: string }
  | { action: 'DEACTIVATE'; reason: string };

export interface ComplianceInput {
  type: ComplianceReportType; title: string; periodStart: string; periodEnd: string; summary?: string;
  totalIncome?: number; totalExpenditure?: number; budgetAmount?: number; documentIds?: string[]; submit?: boolean;
}

export interface ProfileSectionsInput {
  subcounty?: string; parish?: string; governanceStructure?: string;
  leadership?: { name: string; position: string; phone?: string; email?: string }[];
}

export interface NgoSearch extends ListParams { category?: SupportCategory; district?: string; eligibility?: string; availableOnly?: boolean }
export interface EligibleSearch { supportRequestId?: string; category?: SupportCategory; allCategories?: boolean; district?: string; service?: string; eligibility?: string; availableOnly?: boolean }
export type NgoProfile = Omit<NgoSummary, 'services'> & Pick<Organization, 'website' | 'address' | 'operatingHours' | 'communitiesServed' | 'verifiedAt'> & {
  verificationStatus: Organization['verificationStatus'];
  services: (Pick<Service, 'id' | 'name' | 'category' | 'description' | 'eligibility' | 'referralRequirements' | 'availability' | 'availableCapacity' | 'districtsServed'
    | 'assistanceType' | 'targetBeneficiaries' | 'applicationInstructions' | 'contactPerson' | 'contactPhone' | 'contactEmail'> & { subcounties: string[] })[];
};

export const cboService = {
  dashboard: async () => data(await api.get<ApiData<CboDashboard>>('/cbo/dashboard')),
  analytics: async () => data(await api.get<ApiData<Analytics>>('/cbo/analytics')),
  interventions: async (f?: ListParams & { status?: InterventionStatus[] }) =>
    paged(await api.get<Paged<CboInterventionListItem>>('/cbo/interventions', { params: cleanParams(f) })),

  listReports: async (f?: ListParams & { status?: ReportStatus | ReportStatus[]; ready?: boolean; sendable?: boolean }) =>
    paged(await api.get<Paged<ReportListItem>>('/cbo/reports', { params: cleanParams({ ...f, ready: f?.ready === undefined ? undefined : String(f.ready), sendable: f?.sendable ? 'true' : undefined }) })),
  getReport: async (id: string) => data(await api.get<ApiData<ReportDetail>>(`/cbo/reports/${id}`)),
  acceptReport: async (id: string) => data(await api.post<ApiData<ReportDetail>>(`/cbo/reports/${id}/accept`)),

  createSupportRequest: async (input: CreateSupportRequestInput) => data(await api.post<ApiData<SupportRequest>>('/cbo/support-requests', input)),
  listSupportRequests: async (f?: ListParams & { status?: SupportRequestStatus[] }) =>
    paged(await api.get<Paged<SupportRequestListItem>>('/cbo/support-requests', { params: cleanParams(f) })),
  getSupportRequest: async (id: string) => data(await api.get<ApiData<SupportRequestDetail>>(`/cbo/support-requests/${id}`)),
  recordOutcome: async (id: string, input: OutcomeInput) => data(await api.post<ApiData<CaseOutcome>>(`/cbo/support-requests/${id}/outcomes`, input)),
  listOutcomes: async (f?: ListParams & { status?: CaseOutcomeStatus }) => paged(await api.get<Paged<CaseOutcome>>('/cbo/outcomes', { params: cleanParams(f) })),
  getOutcome: async (id: string) => data(await api.get<ApiData<CaseOutcome>>(`/cbo/outcomes/${id}`)),
  escalations: async (f?: { page?: number; pageSize?: number; reason?: EscalationReason }) =>
    (await api.get<{ data: EscalationItem[]; meta: PageMeta & { counts: Record<EscalationReason, number> } }>('/cbo/escalations', { params: cleanParams(f) })).data,
  addEscalationNote: async (id: string, kind: 'FOLLOW_UP' | 'ALTERNATIVE_PROVIDER_REQUEST', note: string) =>
    data(await api.post<ApiData<EscalationNote>>(`/cbo/support-requests/${id}/escalation-notes`, { kind, note })),
  getIntervention: async (id: string) => data(await api.get<ApiData<CboInterventionDetail>>(`/cbo/interventions/${id}`)),
  requestInterventionUpdate: async (id: string, message: string) => data(await api.post<ApiData<unknown>>(`/cbo/interventions/${id}/update-requests`, { message })),
  getNgo: async (id: string) => data(await api.get<ApiData<NgoProfile>>(`/cbo/ngos/${id}`)),

  ngoDirectory: async (f?: NgoSearch) => paged(await api.get<Paged<NgoSummary>>('/cbo/ngos', { params: cleanParams({ ...f, availableOnly: f?.availableOnly ? 'true' : undefined }) })),
  eligibleNgos: async (f: EligibleSearch) =>
    data(await api.get<ApiData<EligibleNgo[]>>('/cbo/ngos/eligible', { params: cleanParams({ ...f, allCategories: f.allCategories ? 'true' : undefined, availableOnly: f.availableOnly === false ? 'false' : 'true' }) })),
};

/** Referral operations from the CBO side (dispatch, tracking, answering NGO questions). */
export const cboReferralService = {
  list: async (f?: ListParams & { status?: ReferralStatus[]; category?: SupportCategory }) => paged(await api.get<Paged<CboReferralListItem>>('/cbo/referrals', { params: cleanParams(f) })),
  get: async (id: string) => data(await api.get<ApiData<CboReferralDetail>>(`/cbo/referrals/${id}`)),
  cancel: async (id: string, reason: string) => data(await api.patch<ApiData<Referral>>(`/cbo/referrals/${id}/cancel`, { reason })),
  dispatch: async (supportRequestId: string, ngoIds: string[]) =>
    data(await api.post<ApiData<{ dispatched: number; referrals: Referral[] }>>(`/cbo/support-requests/${supportRequestId}/referrals`, { ngoIds })),
  listForRequest: async (supportRequestId: string) => data(await api.get<ApiData<Referral[]>>(`/cbo/support-requests/${supportRequestId}/referrals`)),
  replyToInformationRequest: async (referralId: string, message: string) =>
    data(await api.patch<ApiData<Referral>>(`/cbo/referrals/${referralId}/information-reply`, { message })),
};

/** Community intelligence: local needs assessments and trends from the CBO's own records. */
export const needsService = {
  list: async (f?: ListParams & { category?: SupportCategory; priority?: Urgency; district?: string }) =>
    (await api.get<Paged<NeedsAssessment> & { disclaimer: string }>('/cbo/needs-assessments', { params: cleanParams(f) })).data,
  get: async (id: string) => data(await api.get<ApiData<NeedsAssessment>>(`/cbo/needs-assessments/${id}`)),
  create: async (input: NeedsAssessmentInput) => data(await api.post<ApiData<NeedsAssessment>>('/cbo/needs-assessments', input)),
  update: async (id: string, input: Partial<NeedsAssessmentInput>) => data(await api.patch<ApiData<NeedsAssessment>>(`/cbo/needs-assessments/${id}`, input)),
  archive: async (id: string) => data(await api.post<ApiData<NeedsAssessment>>(`/cbo/needs-assessments/${id}/archive`)),
  trends: async () => data(await api.get<ApiData<CommunityTrends>>('/cbo/community-trends')),
};

export const membershipService = {
  list: async (f?: ListParams & { status?: MembershipStatus }) =>
    (await api.get<{ data: MembershipListItem[]; meta: PageMeta & { counts: Partial<Record<MembershipStatus, number>> } }>('/cbo/membership', { params: cleanParams(f) })).data,
  get: async (id: string) => data(await api.get<ApiData<MembershipDetail>>(`/cbo/membership/${id}`)),
  record: async (input: MembershipInput) => data(await api.post<ApiData<MembershipDetail>>('/cbo/membership', input)),
  decide: async (id: string, decision: MembershipDecision) => data(await api.patch<ApiData<MembershipDetail>>(`/cbo/membership/${id}`, decision)),
};

export const staffService = {
  list: async () => data(await api.get<ApiData<{ users: StaffMember[]; invitations: StaffInvitation[] }>>('/cbo/staff')),
  get: async (id: string) => data(await api.get<ApiData<StaffMember>>(`/cbo/staff/${id}`)),
  invite: async (input: { email: string; fullName: string; staffRole: CboStaffRole; permissions?: CboPermission[] }) =>
    data(await api.post<ApiData<StaffInvitation>>('/cbo/staff/invitations', input)),
  revoke: async (id: string) => { await api.delete(`/cbo/staff/invitations/${id}`); },
  update: async (id: string, input: { staffRole?: CboStaffRole; permissions?: CboPermission[]; isActive?: boolean; reason?: string }) =>
    data(await api.patch<ApiData<StaffMember>>(`/cbo/staff/${id}`, input)),
  // Public (no account yet).
  describeInvitation: async (token: string) => data(await api.get<ApiData<InvitationInfo>>(`/auth/invitations/${token}`)),
  acceptInvitation: async (token: string, input: { fullName: string; phone?: string; password: string }) =>
    data(await api.post<ApiData<{ email: string; organization: string }>>(`/auth/invitations/${token}/accept`, input)),
};

export const complianceService = {
  list: async (f?: ListParams & { type?: ComplianceReportType; status?: ComplianceReportStatus }) =>
    (await api.get<Paged<ComplianceReport> & { notice: string }>('/cbo/compliance', { params: cleanParams(f) })).data,
  get: async (id: string) => data(await api.get<ApiData<ComplianceReport>>(`/cbo/compliance/${id}`)),
  create: async (input: ComplianceInput) => data(await api.post<ApiData<ComplianceReport>>('/cbo/compliance', input)),
  update: async (id: string, input: Partial<ComplianceInput>) => data(await api.patch<ApiData<ComplianceReport>>(`/cbo/compliance/${id}`, input)),
  reminders: async () => data(await api.get<ApiData<ComplianceReminder[]>>('/cbo/compliance/reminders')),
};

export const cboProfileService = {
  update: async (input: ProfileSectionsInput) => data(await api.patch<ApiData<Organization>>('/cbo/profile', input)),
};

/** Private documents: uploaded as the raw request body; downloaded through the API with the user's token. */
export const fileService = {
  upload: async (file: File, purpose: StoredFilePurpose, label?: string) =>
    data(await api.post<ApiData<StoredFile>>('/files', file, {
      params: cleanParams({ purpose, name: file.name, label }),
      headers: { 'Content-Type': 'application/octet-stream' },
      timeout: 120_000,
    })),
  list: async (purpose?: StoredFilePurpose) => data(await api.get<ApiData<StoredFile[]>>('/files', { params: cleanParams({ purpose }) })),
  remove: async (id: string) => { await api.delete(`/files/${id}`); },
  download: async (file: Pick<StoredFile, 'id' | 'originalName'>) => {
    const res = await api.get<Blob>(`/files/${file.id}`, { responseType: 'blob', timeout: 120_000 });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.originalName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};
