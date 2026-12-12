// Types for the CBO operational dashboard: staff, documents, outcomes, escalations, community
// intelligence, membership and compliance. They mirror the API's responses.
import type {
  ISODate, InterventionStatus, PersonRef, ReferralStatus, SupportCategory, SupportRequestStatus, Urgency, UnresolvedReason,
} from './api';

export type CboStaffRole = 'CBO_ADMINISTRATOR' | 'CASE_COORDINATOR' | 'COMMUNITY_OUTREACH_OFFICER' | 'MEMBERSHIP_OFFICER' | 'REPORTING_OFFICER';
export type CboPermission =
  | 'CASES_MANAGE' | 'NEEDS_MANAGE' | 'SERVICES_MANAGE' | 'MEMBERSHIP_VIEW' | 'MEMBERSHIP_MANAGE' | 'USERS_MANAGE' | 'PROFILE_MANAGE' | 'COMPLIANCE_MANAGE';

export type StoredFilePurpose =
  | 'DIRECT_REFERRAL'
  | 'SUPPORT_REQUEST' | 'NEEDS_ASSESSMENT' | 'CASE_OUTCOME' | 'INTERVENTION_EVIDENCE' | 'SERVICE' | 'MEMBERSHIP' | 'ORGANISATION_DOCUMENT' | 'COMPLIANCE';

export interface StoredFile {
  id: string;
  purpose?: StoredFilePurpose;
  label?: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: ISODate;
  uploadedBy?: PersonRef | null;
}

// ---------------- Outcomes and escalations ----------------

export type CaseOutcomeStatus = 'SUCCESSFULLY_SUPPORTED' | 'PARTIALLY_SUPPORTED' | 'UNRESOLVED' | 'REFERRED_TO_ANOTHER_PROVIDER' | 'CLOSED_WITH_EXPLANATION';

export interface CaseOutcome {
  id: string;
  supportRequestId: string;
  interventionId: string | null;
  status: CaseOutcomeStatus;
  assistanceReceived: string;
  peopleSupported: number;
  description: string;
  remainingNeeds: string | null;
  followUpRequired: boolean;
  followUpDate: ISODate | null;
  documentIds: string[];
  createdAt: ISODate;
  confirmedBy?: PersonRef;
  intervention?: { id: string; assistanceProvided: string; status?: InterventionStatus; completionDate?: ISODate | null; ngo: { id?: string; name: string } } | null;
  supportRequest?: { id: string; referenceNumber: string; title: string; status: SupportRequestStatus; category: SupportCategory; district?: string; community?: string };
  files?: StoredFile[];
}

export type EscalationNoteKind = 'FOLLOW_UP' | 'ALTERNATIVE_PROVIDER_REQUEST' | 'ADMIN_ESCALATION';
export interface EscalationNote {
  id: string;
  kind: EscalationNoteKind;
  note: string;
  createdAt: ISODate;
  author: { id: string; fullName: string; role: string } | null;
}

export type EscalationReason = 'ALL_DECLINED' | 'NO_RESPONSE' | 'FAILED_INTERVENTION' | 'OVERDUE' | 'ESCALATED';
export interface EscalationItem {
  id: string;
  referenceNumber: string;
  title: string;
  status: SupportRequestStatus;
  urgency: Urgency;
  unresolvedReason: UnresolvedReason | null;
  unresolvedAt: ISODate | null;
  escalatedAt: ISODate | null;
  escalationNotes: string | null;
  responseDeadline: ISODate | null;
  createdAt: ISODate;
  district: string;
  community: string;
  reasons: EscalationReason[];
  lastNote: { kind: EscalationNoteKind; note: string; createdAt: ISODate } | null;
}

// ---------------- Referral tracking and interventions ----------------

export interface CboReferralListItem {
  id: string;
  status: ReferralStatus;
  createdAt: ISODate;
  updatedAt: ISODate;
  respondedAt: ISODate | null;
  declineReason: string | null;
  informationRequest: string | null;
  cancelledAt: ISODate | null;
  ngo: { id: string; name: string; type: string };
  supportRequest: { id: string; referenceNumber: string; title: string; status: SupportRequestStatus; urgency: Urgency; responseDeadline: ISODate | null };
  intervention: { id: string; status: InterventionStatus; progress: number } | null;
}

export interface CboReferralDetail extends CboReferralListItem {
  informationReply: string | null;
  responseNote: string | null;
  cancellationReason: string | null;
  ngo: { id: string; name: string; type: string; phone: string | null; email: string; district: string };
  respondedBy: PersonRef | null;
  dispatchedBy: PersonRef;
  supportRequest: CboReferralListItem['supportRequest'] & { category: SupportCategory; district: string; community: string };
  intervention: {
    id: string; status: InterventionStatus; progress: number; assistanceProvided: string; startDate: ISODate | null;
    expectedCompletionDate: ISODate | null; completionDate: ISODate | null; updatedAt: ISODate;
  } | null;
  history: { id: string; action: string; createdAt: ISODate }[];
}

export interface CboInterventionDetail {
  id: string;
  status: InterventionStatus;
  progress: number;
  assistanceProvided: string;
  description: string | null;
  startDate: ISODate | null;
  expectedCompletionDate: ISODate | null;
  completionDate: ISODate | null;
  outcome: string | null;
  challenges: string | null;
  evidenceSummary: string | null;
  updateRequestedAt: ISODate | null;
  updateRequestNote: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
  ngo: { id: string; name: string; phone: string | null; email: string };
  updates: { id: string; status: InterventionStatus; progress: number; note: string; createdAt: ISODate; author: PersonRef }[];
  referral: { id: string; status: ReferralStatus; supportRequest: { id: string; referenceNumber: string; title: string; status: SupportRequestStatus; district: string; community: string } };
  outcomes: { id: string; status: CaseOutcomeStatus; createdAt: ISODate }[];
  files: StoredFile[];
}

// ---------------- Community intelligence ----------------

export interface NeedsAssessment {
  id: string;
  title: string;
  district: string;
  subcounty: string;
  parish: string | null;
  village: string | null;
  assessmentDate: ISODate;
  category: SupportCategory;
  description?: string;
  estimatedAffected: number | null;
  ageGroup?: string | null;
  genderBreakdown?: string | null;
  archivedAt?: string | null;
  relatedPublished?: { id: string; title: string; classificationLabel: string; dataPeriod: string; geographicArea: string; source: { organization: string; url: string } }[];
  relatedPublishedNote?: string;
  evidenceSource?: string;
  priority: Urgency;
  existingInterventions?: string | null;
  unmetNeeds?: string;
  recommendedSupport?: string;
  documentIds?: string[];
  createdAt: ISODate;
  createdBy?: PersonRef;
  files?: StoredFile[];
  disclaimer?: string;
}

export interface TrendSeries {
  label: string;
  total: number;
  distinctMonths: number;
  enoughForTrend: boolean;
  points: { month: string; count: number }[];
}
export interface CommunityTrends {
  generatedAt: ISODate;
  months: string[];
  series: Record<'assignedReports' | 'supportRequests' | 'needsAssessments' | 'caseOutcomes', TrendSeries>;
  breakdowns: {
    reportsByCategory: { key: SupportCategory; count: number }[];
    requestsByCategory: { key: SupportCategory; count: number }[];
    assessmentsByCategory: { key: SupportCategory; count: number }[];
    assessmentsByPriority: { key: Urgency; count: number }[];
    assessmentsBySubcounty: { key: string; count: number }[];
    outcomesByStatus: { key: CaseOutcomeStatus; count: number }[];
  };
  source: string;
}

// ---------------- Membership ----------------

export type MembershipStatus = 'PENDING' | 'MORE_INFORMATION_REQUIRED' | 'APPROVED' | 'DECLINED' | 'DEACTIVATED';
export interface MembershipListItem {
  id: string;
  fullName: string;
  phone: string;
  district: string;
  subcounty: string | null;
  status: MembershipStatus;
  source: 'PUBLIC' | 'RECORDED';
  createdAt: ISODate;
  decidedAt: ISODate | null;
}
export interface MembershipDetail extends MembershipListItem {
  email: string | null;
  reason: string;
  experience: string | null;
  consentedAt: ISODate;
  decisionReason: string | null;
  informationRequest: string | null;
  deactivatedAt: ISODate | null;
  deactivationReason: string | null;
  decidedBy: PersonRef | null;
  recordedBy: PersonRef | null;
  files: StoredFile[];
  history: { id: string; action: string; createdAt: ISODate; actor: { fullName: string } | null }[];
}

// ---------------- Organisation users ----------------

export interface StaffMember {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  staffRole: CboStaffRole | null;
  permissions: CboPermission[];
  isActive: boolean;
  deactivationReason: string | null;
  lastLoginAt: ISODate | null;
  createdAt: ISODate;
  activity?: { id: string; action: string; createdAt: ISODate }[];
}
export interface StaffInvitation {
  id: string;
  email: string;
  fullName: string;
  staffRole: CboStaffRole;
  permissions: CboPermission[];
  expiresAt: ISODate;
  createdAt?: ISODate;
  invitedBy?: { fullName: string };
  /** Returned once, when the invitation is created. */
  token?: string;
}
export interface InvitationInfo {
  organization: { name: string; type: string };
  email: string;
  fullName: string;
  staffRole: CboStaffRole;
  expiresAt: ISODate;
}

// ---------------- Compliance ----------------

export type ComplianceReportType = 'ACTIVITY_REPORT' | 'FINANCIAL_REPORT' | 'WORK_PLAN_BUDGET' | 'ANNUAL_RETURN';
export type ComplianceReportStatus = 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'ACCEPTED' | 'CHANGES_REQUESTED';
export interface ComplianceReport {
  id: string;
  type: ComplianceReportType;
  title: string;
  periodStart: ISODate;
  periodEnd: ISODate;
  status: ComplianceReportStatus;
  submittedAt: ISODate | null;
  reviewedAt: ISODate | null;
  createdAt: ISODate;
  updatedAt: ISODate;
  organization: { id: string; name: string };
  summary?: string | null;
  totalIncome?: string | null;
  totalExpenditure?: string | null;
  budgetAmount?: string | null;
  documentIds?: string[];
  reviewNote?: string | null;
  createdBy?: PersonRef;
  reviewedBy?: PersonRef | null;
  files?: StoredFile[];
  history?: { id: string; action: string; createdAt: ISODate; actor: { fullName: string } | null }[];
  notice?: string;
}
export interface ComplianceReminder { type: ComplianceReportType; label: string; lastPeriodEnd: ISODate | null }
