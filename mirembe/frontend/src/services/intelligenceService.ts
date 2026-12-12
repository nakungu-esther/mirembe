import { api, data, paged } from './api';
import type { ApiData, PageMeta, Paged, SupportCategory } from '@/types/api';

export type CaseQuestion = 'OUTSTANDING' | 'PENDING_RESPONSES' | 'INCOMPLETE_INTERVENTIONS' | 'ALTERNATIVES' | 'FOLLOW_UPS';

export interface CaseFacts {
  supportRequestId: string;
  referenceNumber: string;
  status: string;
  requiredServices: string[];
  sourceIds: string[];
}

export interface AssistantResponse {
  questions: { id: CaseQuestion; prompt: string }[];
  facts: CaseFacts;
  answer: { question: CaseQuestion; text: string; sourceIds: string[] } | null;
  advisory: string;
}

export interface StoredRecommendation {
  id: string;
  score: number;
  explanation: string;
  rejectionReasons: string[];
  selected: boolean;
  feedback: 'HELPFUL' | 'NOT_HELPFUL' | 'OVERRIDDEN' | null;
  source: string;
  provider: { id: string; name: string; district: string };
}

export interface RequestImpact {
  definitions: {
    requestedPeople: string;
    referrals: string;
    accepted: string;
    interventionsStarted: string;
    interventionsCompleted: string;
    peopleSupported: string;
  };
  requestedPeople: number;
  referrals: number;
  accepted: number;
  interventionsStarted: number;
  interventionsCompleted: number;
  peopleSupported: number | null;
  latestOutcome: { status: string; peopleSupported: number; remainingNeeds: string | null } | null;
}

export interface ServiceGapReport {
  district: string;
  source?: string;
  items: {
    category: SupportCategory;
    requests: number;
    declinedReferrals: number;
    unresolvedRequests: number;
    verifiedProviders: number;
    providersReportingOpenCapacity: number;
    recommendation: string | null;
  }[];
  limitation: string | null;
}

export interface DemandForecast {
  notice: string;
  items: {
    category: SupportCategory;
    forecastPeriod: string;
    sourcePeriod: string;
    methodology: string;
    forecastRequests: number;
    confidence: 'LOW';
    monthsWithRequests: number;
  }[];
  limitation: string | null;
}

export interface AiActivity {
  providerConfigured: boolean;
  model: string | null;
  note: string;
  counts: { status: string; count: number }[];
  recent: { id: string; purpose: string; status: string; model: string | null; durationMs: number | null; createdAt: string; organization: { name: string } | null }[];
}

const root = (id: string) => `/cbo/support-requests/${id}`;

export const intelligenceService = {
  assistant: async (id: string, question?: CaseQuestion) =>
    data(await api.get<ApiData<AssistantResponse>>(`${root(id)}/assistant`, { params: question ? { question } : undefined })),
  summarise: async (id: string) => data(await api.post<ApiData<{ id: string; summary: string | null; status: string; generatedBy: string; facts: CaseFacts }>>(`${root(id)}/summary`)),
  correctSummary: async (id: string, correctedText: string) =>
    data(await api.patch<ApiData<{ id: string; correctedText: string | null }>>(`/cbo/case-summaries/${id}`, { correctedText })),
  recommend: async (id: string) => data(await api.post<ApiData<{ items: StoredRecommendation[]; note: string }>>(`${root(id)}/recommendations`)),
  reviewRecommendation: async (id: string, body: { selected?: boolean; feedback?: 'HELPFUL' | 'NOT_HELPFUL' | 'OVERRIDDEN' }) =>
    data(await api.patch<ApiData<{ id: string; selected: boolean; feedback: string | null }>>(`/cbo/recommendations/${id}`, body)),
  impact: async (id: string) => data(await api.get<ApiData<RequestImpact>>(`${root(id)}/impact`)),
  gaps: async () => data(await api.get<ApiData<ServiceGapReport>>('/cbo/service-gaps')),
  forecast: async () => data(await api.get<ApiData<DemandForecast>>('/cbo/demand-forecast')),
  tasks: async () => paged(await api.get<Paged<{ id: string; kind: string; status: string; dueAt: string | null; supportRequestId: string | null }>>('/cbo/automation-tasks')),
  updateTask: async (id: string, status: 'DONE' | 'CANCELLED') =>
    data(await api.patch<ApiData<{ id: string; status: string }>>(`/cbo/automation-tasks/${id}`, { status })),
};

export type TaskPage = { data: { id: string; kind: string; status: string; dueAt: string | null }[]; meta: PageMeta };
