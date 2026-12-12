// Counselling at rehabilitation centres. The server admits verified rehabilitation centre users only
// and scopes every call to the caller's own centre. Note bodies come only from notes(); every read of
// them is written to the audit log on the server.
import { api, cleanParams, data, paged } from './api';
import type { ApiData, Paged, ListParams } from '@/types/api';
import type {
  CounsellingCaseDetail, CounsellingCaseListItem, CounsellingNote, CounsellingSession, Counsellor, CounsellorInput, CounsellorUpdate,
  CounsellingType, PagedSessions, SessionFilters, SessionInput, CounsellingSessionStatus, DeliveryMode,
} from '@/types/counselling';

const BASE = '/rehabilitation';

export interface CaseFilters extends ListParams { unassigned?: boolean; counsellorId?: string }

const flag = (v?: boolean) => (v ? 'true' : undefined);

export const counsellingService = {
  counsellors: {
    list: async (f?: { includeInactive?: boolean; specialisation?: CounsellingType }) =>
      data(await api.get<ApiData<Counsellor[]>>(`${BASE}/counsellors`, { params: cleanParams({ ...f, includeInactive: flag(f?.includeInactive) }) })),
    get: async (id: string) => data(await api.get<ApiData<Counsellor>>(`${BASE}/counsellors/${id}`)),
    create: async (body: CounsellorInput) => data(await api.post<ApiData<Counsellor>>(`${BASE}/counsellors`, body)),
    update: async (id: string, body: CounsellorUpdate) => data(await api.patch<ApiData<Counsellor>>(`${BASE}/counsellors/${id}`, body)),
  },
  cases: {
    list: async (f?: CaseFilters) =>
      paged(await api.get<Paged<CounsellingCaseListItem>>(`${BASE}/counselling/cases`, { params: cleanParams({ ...f, unassigned: flag(f?.unassigned) }) })),
    get: async (id: string) => data(await api.get<ApiData<CounsellingCaseDetail>>(`${BASE}/counselling/cases/${id}`)),
    assign: async (id: string, counsellorId: string | null) =>
      data(await api.patch<ApiData<CounsellingCaseDetail>>(`${BASE}/counselling/cases/${id}/counsellor`, { counsellorId })),
    schedule: async (id: string, body: SessionInput) => data(await api.post<ApiData<CounsellingSession>>(`${BASE}/counselling/cases/${id}/sessions`, body)),
  },
  sessions: {
    list: async (f?: SessionFilters) =>
      (await api.get<PagedSessions>(`${BASE}/counselling/sessions`, { params: cleanParams({ ...f, followUp: flag(f?.followUp), overdue: flag(f?.overdue) }) })).data,
    update: async (id: string, body: { status?: CounsellingSessionStatus; scheduledAt?: string; durationMinutes?: number | null; deliveryMode?: DeliveryMode }) =>
      data(await api.patch<ApiData<CounsellingSession>>(`${BASE}/counselling/sessions/${id}`, body)),
    notes: async (id: string) => data(await api.get<ApiData<CounsellingNote[]>>(`${BASE}/counselling/sessions/${id}/notes`)),
    addNote: async (id: string, body: string) => data(await api.post<ApiData<CounsellingNote>>(`${BASE}/counselling/sessions/${id}/notes`, { body })),
  },
};

export const counsellingKeys = {
  all: ['counselling'] as const,
  counsellors: (includeInactive = false) => ['counselling', 'counsellors', { includeInactive }] as const,
  cases: (f: object) => ['counselling', 'cases', f] as const,
  case: (id: string) => ['counselling', 'case', id] as const,
  sessions: (f: object) => ['counselling', 'sessions', f] as const,
  notes: (id: string) => ['counselling', 'notes', id] as const,
};
