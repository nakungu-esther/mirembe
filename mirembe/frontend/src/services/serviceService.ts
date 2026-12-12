// The services an organisation offers (the API's /services resource).
import { api, cleanParams, data } from './api';
import type { CapacityReport } from './organizationService';
import type { ApiData, Paged, Service, ServiceAvailability, SupportCategory } from '@/types/api';

export interface ServiceInput {
  name: string;
  category: SupportCategory;
  description?: string;
  eligibility?: string;
  assistanceType?: string;
  districtsServed?: string[];
  targetBeneficiaries?: string[];
  availability?: ServiceAvailability;
  availableCapacity?: number | null;
  referralRequirements?: string;
  applicationInstructions?: string;
  subcounties?: string[];
  contactPerson?: string;
  contactPhone?: string;
  contactEmail?: string;
  documentIds?: string[];
  isActive?: boolean;
  isPubliclyListed?: boolean;
}

export const serviceService = {
  capacityHistory: async (id: string, page: number) => (await api.get<Paged<CapacityReport>>(`/services/${id}/capacity-history`, { params: { page, pageSize: 10 } })).data,
  list: async (f?: { organizationId?: string; category?: SupportCategory; includeInactive?: boolean }) =>
    data(await api.get<ApiData<Service[]>>('/services', { params: cleanParams({ ...f, includeInactive: f?.includeInactive ? 'true' : undefined }) })),
  create: async (input: ServiceInput) => data(await api.post<ApiData<Service>>('/services', input)),
  update: async (id: string, input: Partial<ServiceInput>) => data(await api.patch<ApiData<Service>>(`/services/${id}`, input)),
  remove: async (id: string) => {
    await api.delete(`/services/${id}`);
  },
};
