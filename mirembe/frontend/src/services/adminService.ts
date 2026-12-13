import { api, cleanParams, data, paged } from './api';
import type {
  AdminDashboard, Analytics, ApiData, AuditLog, EligibleNgo, ListParams, Organization, OrganizationType, OrganizationVerificationStatus, Paged,
  PlatformSettings, ReportDetail, ServiceCategoryOverview, ReportListItem, ReportStatus, Role, SupportCategory, SupportRequestDetail, SupportRequestListItem,
  SupportRequestStatus, UnresolvedRequest, Urgency, UserAccount, AdminReferral, ReferralStatus, PageMeta,
} from '@/types/api';
import type { CounsellorCredentialItem, CredentialStatus } from '@/types/counselling';

export interface ReportFilters extends ListParams { status?: ReportStatus; category?: SupportCategory; district?: string; assignedCboId?: string }
export interface OrganizationFilters extends ListParams { type?: OrganizationType; status?: OrganizationVerificationStatus; district?: string; category?: SupportCategory; provider?: string }
export interface RequestFilters extends ListParams { status?: SupportRequestStatus[]; category?: SupportCategory; urgency?: Urgency; escalated?: boolean; cboId?: string }
export interface UserFilters extends ListParams { role?: Role; organizationId?: string; isActive?: boolean }
export interface AuditFilters extends ListParams { entityType?: string; entityId?: string; actorId?: string; action?: string }

export interface ReferralFilters extends ListParams { status?: ReferralStatus[]; ngoId?: string; cboId?: string; category?: SupportCategory; overdue?: boolean }
export interface AdminReferralPage { data: AdminReferral[]; meta: PageMeta & { countsByStatus: Partial<Record<ReferralStatus, number>> } }
export interface CounsellorCredentialFilters extends ListParams { credentialStatus?: CredentialStatus }

export type ReviewAction = { action: 'START_REVIEW'; notes?: string } | { action: 'REJECT'; reason: string; notes?: string };

export const adminService = {
  dashboard: async () => data(await api.get<ApiData<AdminDashboard>>('/admin/dashboard')),
  analytics: async () => data(await api.get<ApiData<Analytics>>('/admin/analytics')),

  listReports: async (f?: ReportFilters) => paged(await api.get<Paged<ReportListItem>>('/admin/reports', { params: cleanParams(f) })),
  getReport: async (id: string) => data(await api.get<ApiData<ReportDetail>>(`/admin/reports/${id}`)),
  verifyReport: async (id: string, notes: string) => data(await api.patch<ApiData<ReportDetail>>(`/admin/reports/${id}/verify`, { notes })),
  reviewReport: async (id: string, body: ReviewAction) => data(await api.patch<ApiData<ReportDetail>>(`/admin/reports/${id}/review`, body)),
  assignReport: async (id: string, cboId: string, notes?: string) =>
    data(await api.patch<ApiData<ReportDetail>>(`/admin/reports/${id}/assign`, { cboId, notes })),

  listOrganizations: async (f?: OrganizationFilters) => paged(await api.get<Paged<Organization>>('/admin/organizations', { params: cleanParams(f) })),
  getOrganization: async (id: string) => data(await api.get<ApiData<Organization>>(`/admin/organizations/${id}`)),
  /** UNAVAILABLE needs a note explaining why verification could not be completed. */
  verifyOrganization: async (id: string, status: 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED' | 'UNAVAILABLE' | 'SUSPENDED', note?: string, expiresAt?: string, checks?: { registerChecked: boolean; personChecked: boolean }) =>
    data(await api.patch<ApiData<Organization>>(`/admin/organizations/${id}/verify`, { status, note, expiresAt, ...checks })),
  serviceCategories: async () => data(await api.get<ApiData<ServiceCategoryOverview[]>>('/admin/service-categories')),

  listSupportRequests: async (f?: RequestFilters) =>
    paged(await api.get<Paged<SupportRequestListItem>>('/admin/support-requests', { params: cleanParams({ ...f, escalated: f?.escalated === undefined ? undefined : String(f.escalated) }) })),
  getSupportRequest: async (id: string) => data(await api.get<ApiData<SupportRequestDetail>>(`/admin/support-requests/${id}`)),
  unresolved: async () => data(await api.get<ApiData<UnresolvedRequest[]>>('/admin/unresolved-requests')),
  alternativeNgos: async (id: string) => data(await api.get<ApiData<EligibleNgo[]>>(`/admin/support-requests/${id}/alternative-ngos`)),
  escalate: async (id: string, notes: string, ngoIds?: string[]) =>
    data(await api.patch<ApiData<SupportRequestDetail>>(`/admin/support-requests/${id}/escalate`, { notes, ngoIds: ngoIds?.length ? ngoIds : undefined })),

  /** Referral monitoring across every organisation. */
  listReferrals: async (f?: ReferralFilters) =>
    (await api.get<AdminReferralPage>('/admin/referrals', { params: cleanParams({ ...f, overdue: f?.overdue ? 'true' : undefined }) })).data,

  /** Counsellors' professional registrations awaiting or past review. No case or session data. */
  listCounsellorCredentials: async (f?: CounsellorCredentialFilters) =>
    paged(await api.get<Paged<CounsellorCredentialItem>>('/admin/counsellors', { params: cleanParams(f) })),
  reviewCounsellorCredential: async (id: string, status: 'VERIFIED' | 'REJECTED', note?: string) =>
    data(await api.patch<ApiData<Pick<CounsellorCredentialItem, 'id' | 'credentialStatus' | 'credentialReviewNote' | 'credentialReviewedAt'>>>(`/admin/counsellors/${id}/credential`, { status, note })),

  listUsers: async (f?: UserFilters) => paged(await api.get<Paged<UserAccount>>('/admin/users', { params: cleanParams(f) })),
  createUser: async (body: { email: string; fullName: string; password: string; role: Role; organizationId?: string }) =>
    data(await api.post<ApiData<UserAccount>>('/admin/users', body)),
  updateUser: async (id: string, body: { fullName?: string; isActive?: boolean }) => data(await api.patch<ApiData<UserAccount>>(`/admin/users/${id}`, body)),

  getSettings: async () => data(await api.get<ApiData<PlatformSettings>>('/admin/settings')),
  updateSettings: async (body: PlatformSettings) => data(await api.patch<ApiData<PlatformSettings>>('/admin/settings', body)),
  auditLogs: async (f?: AuditFilters) => paged(await api.get<Paged<AuditLog>>('/admin/audit-logs', { params: cleanParams(f) })),
  intelligence: async () => data(await api.get<ApiData<import('@/services/intelligenceService').AiActivity>>('/admin/intelligence')),
};
