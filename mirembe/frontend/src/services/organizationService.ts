import { api, cleanParams, data, paged } from './api';
import type { ApiData, DirectoryOrganization, LocationVisibility, ServiceAvailability, ListParams, Organization, OrganizationType, Paged, SupportCategory, VerificationDocument, VerificationDocumentType, VerificationInfo } from '@/types/api';
import type { PageMeta } from '@/types/api';
import type { EnquiryStatus, OrganisationEnquiry } from '@/types/directory';

export type UpdateOrganizationInput = Partial<
  Pick<Organization, 'email' | 'district' | 'districtsServed' | 'availableCapacity'> & {
    description: string; phone: string; address: string; eligibilityCriteria: string; contactPerson: string;
    website: string; communitiesServed: string; operatingHours: string; howToRequestSupport: string;
    availability: ServiceAvailability; acceptsPublicEnquiries: boolean; requiresReferral: boolean;
    latitude: number; longitude: number; locationVisibility: LocationVisibility;
  }
>;

export interface EnquiryPage { data: OrganisationEnquiry[]; meta: PageMeta & { countsByStatus: Partial<Record<EnquiryStatus, number>> } }

export interface DocumentInput { type: VerificationDocumentType; title: string; reference: string; note?: string; checkKind?: string; fileId?: string }

export interface CapacityReport { id: string; createdAt: string; actor: { fullName: string } | null;
  metadata: { previous: { availableCapacity: number | null; availability: string }; current: { availableCapacity: number | null; availability: string } }; }

export const organizationService = {
  capacityHistory: async (page: number) => paged(await api.get<Paged<CapacityReport>>('/organizations/me/capacity-history', { params: { page, pageSize: 10 } })),
  mine: async () => data(await api.get<ApiData<Organization>>('/organizations/me')),
  updateMine: async (input: UpdateOrganizationInput) => data(await api.patch<ApiData<Organization>>('/organizations/me', input)),
  directory: async (f?: ListParams & { type?: OrganizationType; district?: string; category?: SupportCategory }) =>
    paged(await api.get<Paged<DirectoryOrganization>>('/organizations', { params: cleanParams(f) })),
  verification: async () => data(await api.get<ApiData<VerificationInfo>>('/organizations/me/verification')),
  addDocument: async (input: DocumentInput) => data(await api.post<ApiData<VerificationDocument>>('/organizations/me/verification/documents', input)),
  removeDocument: async (id: string) => {
    await api.delete(`/organizations/me/verification/documents/${id}`);
  },
  resubmit: async () => data(await api.post<ApiData<Pick<Organization, 'id' | 'verificationStatus'>>>('/organizations/me/verification/resubmit')),
  get: async (id: string) => data(await api.get<ApiData<Organization>>(`/organizations/${id}`)),
  /** Find Support enquiries addressed to the caller's organisation. */
  enquiries: async (f?: { status?: EnquiryStatus; page?: number; pageSize?: number }) =>
    (await api.get<EnquiryPage>('/organizations/me/enquiries', { params: cleanParams(f) })).data,
  updateEnquiry: async (id: string, body: { status: EnquiryStatus; note?: string | null }) =>
    data(await api.patch<ApiData<OrganisationEnquiry>>(`/organizations/me/enquiries/${id}`, body)),
};
