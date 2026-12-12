/**
 * Counselling at rehabilitation centres. Mirrors the /api/rehabilitation/counsellors and
 * /api/rehabilitation/counselling/* responses. Note bodies only ever arrive from the notes endpoint.
 */
import type { ISODate, PageMeta, PersonRef, Ref, ServiceAvailability, SupportCategory, Urgency, InterventionStatus } from './api';

export type CounsellingType =
  | 'INDIVIDUAL' | 'GROUP' | 'FAMILY' | 'ADDICTION' | 'MENTAL_HEALTH' | 'TRAUMA' | 'CRISIS' | 'RELAPSE_PREVENTION' | 'AFTERCARE';
export type DeliveryMode = 'IN_PERSON' | 'REMOTE';
/** VERIFIED only after an administrator has checked the registration with the issuing body. */
export type CredentialStatus = 'NOT_PROVIDED' | 'UNVERIFIED' | 'VERIFIED' | 'REJECTED';
export type CounsellingSessionStatus = 'SCHEDULED' | 'COMPLETED' | 'MISSED' | 'CANCELLED';

export interface Counsellor {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  qualifications: string;
  specialisations: CounsellingType[];
  deliveryModes: DeliveryMode[];
  availability: ServiceAvailability;
  availabilityNote: string | null;
  registrationBody: string | null;
  registrationNumber: string | null;
  credentialStatus: CredentialStatus;
  credentialReviewNote: string | null;
  credentialReviewedAt: ISODate | null;
  isActive: boolean;
  createdAt: ISODate;
  updatedAt: ISODate;
  /** Open cases assigned to this counsellor (list only). */
  activeCases?: number;
}

export interface CounsellorInput {
  fullName: string;
  email?: string;
  phone?: string;
  qualifications: string;
  specialisations: CounsellingType[];
  deliveryModes: DeliveryMode[];
  availability?: ServiceAvailability;
  availabilityNote?: string;
  registrationBody?: string;
  registrationNumber?: string;
}

export type CounsellorUpdate = Partial<Omit<CounsellorInput, 'email' | 'phone' | 'availabilityNote' | 'registrationBody' | 'registrationNumber'>> & {
  email?: string | null; phone?: string | null; availabilityNote?: string | null; registrationBody?: string | null; registrationNumber?: string | null;
  isActive?: boolean;
};

/** Counts and dates: what a referring organisation may also see. */
export interface CounsellingSummary {
  counsellorAssigned: boolean;
  sessionsCompleted: number;
  sessionsScheduled: number;
  sessionsMissed: number;
  followUpsScheduled: number;
  lastSessionAt: ISODate | null;
  nextSessionAt: ISODate | null;
}

interface CaseRequest {
  id: string; referenceNumber: string; title: string; category: SupportCategory; urgency: Urgency; district: string; community: string; cbo: Ref;
}

export interface CounsellingCaseListItem {
  id: string;
  status: InterventionStatus;
  progress: number;
  assistanceProvided: string;
  startDate: ISODate | null;
  updatedAt: ISODate;
  counsellor: { id: string; fullName: string; isActive: boolean } | null;
  referral: { id: string; supportRequest: CaseRequest };
  counselling: CounsellingSummary;
}

export interface CounsellingSession {
  id: string;
  type: CounsellingType;
  deliveryMode: DeliveryMode;
  scheduledAt: ISODate;
  durationMinutes: number | null;
  isFollowUp: boolean;
  status: CounsellingSessionStatus;
  completedAt: ISODate | null;
  createdAt: ISODate;
  counsellor: PersonRef;
  createdBy: PersonRef;
  noteCount: number;
}

/** A session in the centre-wide schedule, with the case it belongs to. */
export interface ScheduledSession extends CounsellingSession {
  intervention: { id: string; status: InterventionStatus; referral: { supportRequest: { referenceNumber: string; title: string } } };
}

export interface CounsellingCaseDetail extends Omit<CounsellingCaseListItem, 'counsellor' | 'referral'> {
  description: string | null;
  completionDate: ISODate | null;
  outcome: string | null;
  counsellor: { id: string; fullName: string; isActive: boolean; specialisations: CounsellingType[]; deliveryModes: DeliveryMode[] } | null;
  referral: { id: string; createdAt: ISODate; respondedAt: ISODate | null; supportRequest: CaseRequest & { description: string; peopleAffected: number; requiredServices: string[] } };
  sessions: CounsellingSession[];
}

export interface SessionInput {
  counsellorId?: string;
  type: CounsellingType;
  deliveryMode: DeliveryMode;
  scheduledAt: string;
  durationMinutes?: number;
  isFollowUp?: boolean;
}

export interface CounsellingNote { id: string; createdAt: ISODate; author: PersonRef; body: string | null }

/** Administrator credential queue: what is needed to check a registration; no case data. */
export interface CounsellorCredentialItem {
  id: string;
  fullName: string;
  qualifications: string;
  specialisations: CounsellingType[];
  registrationBody: string | null;
  registrationNumber: string | null;
  credentialStatus: CredentialStatus;
  credentialReviewNote: string | null;
  credentialReviewedAt: ISODate | null;
  isActive: boolean;
  updatedAt: ISODate;
  organization: { id: string; name: string; district: string };
  credentialReviewedBy: PersonRef | null;
}

export interface SessionFilters {
  status?: CounsellingSessionStatus[];
  counsellorId?: string;
  from?: string;
  to?: string;
  followUp?: boolean;
  overdue?: boolean;
  page?: number;
  pageSize?: number;
}

export interface PagedSessions { data: ScheduledSession[]; meta: PageMeta }
