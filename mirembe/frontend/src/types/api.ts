// Types mirroring the Mirembe API (backend/prisma/schema.prisma and the services' response shapes).
// Dates arrive as ISO strings.

export type ISODate = string;

// ---------- Enums ----------
export type Role = 'ADMIN' | 'CBO' | 'NGO' | 'REHABILITATION_CENTRE';
export type OrganizationType = 'CBO' | 'NGO' | 'REHABILITATION_CENTRE';
/** Roles that work for an organisation. */
export type OrgRole = Exclude<Role, 'ADMIN'>;
/** Organisations that receive referrals and deliver support. */
export type ProviderRole = 'NGO' | 'REHABILITATION_CENTRE';
/**
 * EXPIRED: the permit or licence the verification relied on has lapsed.
 * UNAVAILABLE: verification could not be completed (for example a registry could not be reached).
 */
export type OrganizationVerificationStatus = 'PENDING' | 'UNDER_REVIEW' | 'VERIFIED' | 'REJECTED' | 'EXPIRED' | 'UNAVAILABLE' | 'SUSPENDED';
export type ServiceAvailability = 'AVAILABLE' | 'LIMITED' | 'WAITLIST' | 'UNAVAILABLE' | 'FULL' | 'TEMPORARILY_UNAVAILABLE' | 'CLOSED';
export type LocationVisibility = 'EXACT' | 'APPROXIMATE';
export type VerificationDocumentType = 'REGISTRATION_CERTIFICATE' | 'OPERATING_PERMIT' | 'CONSTITUTION' | 'TAX_CLEARANCE' | 'REFERENCE_LETTER' | 'OTHER';
export type SupportCategory =
  | 'EDUCATION' | 'FOOD' | 'HEALTH' | 'SHELTER' | 'PROTECTION' | 'LIVELIHOOD'
  | 'WATER_SANITATION' | 'DISABILITY' | 'COMMUNITY_DEVELOPMENT' | 'OTHER'
  | 'WOMEN_FAMILY' | 'REHABILITATION' | 'COUNSELLING' | 'EMERGENCY';
export type ReportStatus = 'SUBMITTED' | 'UNDER_REVIEW' | 'ASSIGNED' | 'REJECTED' | 'VERIFIED' | 'CONVERTED_TO_SUPPORT_REQUEST';
export type CaseVerificationStatus = 'PENDING_VERIFICATION' | 'VERIFIED' | 'NOT_VERIFIED' | 'MORE_INFORMATION_REQUIRED';
export type Urgency = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type SupportRequestStatus =
  | 'DRAFT' | 'OPEN' | 'DISPATCHED' | 'PARTIALLY_ACCEPTED' | 'ACCEPTED' | 'IN_PROGRESS'
  | 'UNRESOLVED' | 'ESCALATED' | 'RESOLVED' | 'CLOSED';
export type UnresolvedReason = 'ALL_DECLINED' | 'NO_RESPONSE' | 'INTERVENTIONS_UNSUCCESSFUL';
export type ReferralStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'MORE_INFORMATION_REQUIRED' | 'CANCELLED';
export type InterventionStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'PARTIALLY_COMPLETED' | 'COMPLETED' | 'UNSUCCESSFUL';

// ---------- Envelopes ----------
export interface ApiData<T> { data: T }
export interface PageMeta { page: number; pageSize: number; total: number; totalPages: number }
export interface Paged<T> { data: T[]; meta: PageMeta }
export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
export interface FieldIssue { path: string; message: string }

export interface ListParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  search?: string;
}

// ---------- Shared shapes ----------
export interface Ref { id: string; name: string }
export interface PersonRef { id: string; fullName: string }

// ---------- Auth ----------
export interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  lastLoginAt: ISODate | null;
  createdAt: ISODate;
  organization: { id: string; name: string; type: OrganizationType; verificationStatus: OrganizationVerificationStatus; district: string } | null;
  /** CBO staff: job within the organisation (null: the organisation's original account, full access). */
  staffRole?: import('./cbo').CboStaffRole | null;
  /** CBO staff: what the API allows them to do. Empty for other roles. */
  permissions?: import('./cbo').CboPermission[];
}
export interface LoginResponse { accessToken: string; expiresIn: number; user: CurrentUser }
export interface RefreshResponse { accessToken: string; expiresIn: number }

// ---------- Organisations and services ----------
export interface Service {
  id: string;
  organizationId: string;
  name: string;
  category: SupportCategory;
  description: string | null;
  eligibility: string | null;
  assistanceType: string | null;
  districtsServed: string[];
  targetBeneficiaries: string[];
  availability: ServiceAvailability;
  availableCapacity: number | null;
  referralRequirements: string | null;
  applicationInstructions: string | null;
  subcounties?: string[];
  contactPerson?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  documentIds?: string[];
  isPubliclyListed?: boolean;
  isActive: boolean;
  createdAt: ISODate;
  updatedAt: ISODate;
  organization?: { id: string; name: string; type: OrganizationType };
}

export interface Organization {
  id: string;
  name: string;
  type: OrganizationType;
  registrationNumber: string | null;
  description: string | null;
  email: string;
  phone: string | null;
  address: string | null;
  district: string;
  districtsServed: string[];
  eligibilityCriteria: string | null;
  availableCapacity: number;
  website?: string | null;
  communitiesServed?: string | null;
  operatingHours?: string | null;
  availability?: ServiceAvailability;
  acceptsPublicEnquiries?: boolean;
  requiresReferral?: boolean;
  howToRequestSupport?: string | null;
  registrationDetails?: Record<string, unknown> | null;
  latitude?: number | null;
  longitude?: number | null;
  locationVisibility?: LocationVisibility;
  publicLatitude?: number | null;
  publicLongitude?: number | null;
  verificationExpiresAt?: ISODate | null;
  verificationMethod?: string | null;
  contactPerson?: string | null;
  subcounty?: string | null;
  parish?: string | null;
  governanceStructure?: string | null;
  leadership?: { name: string; position: string; phone?: string; email?: string }[] | null;
  verificationStatus: OrganizationVerificationStatus;
  verificationNote?: string | null;
  rejectionReason?: string | null;
  reviewStartedAt?: ISODate | null;
  verifiedAt: ISODate | null;
  verificationDocuments?: VerificationDocument[];
  createdAt: ISODate;
  updatedAt: ISODate;
  services?: Service[];
  _count?: { users: number; assignedReports: number; referrals: number; supportRequests: number };
  users?: { id: string; fullName: string; email: string; isActive: boolean; lastLoginAt: ISODate | null; identityKind?: 'NATIONAL_ID' | 'PASSPORT' | 'REFUGEE_ID' | null; identityNumber?: string | null }[];
  verifiedBy?: PersonRef | null;
  workflow?: import('@/components/verification/VerificationWorkflow').Workflow;
}

export interface VerificationDocument {
  id: string;
  fileId?: string | null;
  type: VerificationDocumentType;
  title: string;
  reference: string;
  note: string | null;
  createdAt: ISODate;
  submittedBy: PersonRef | null;
}

/** An organisation's own view of its verification (GET /organizations/me/verification). */
export interface VerificationInfo {
  workflow: import('@/components/verification/VerificationWorkflow').Workflow;
  id: string;
  name: string;
  type: OrganizationType;
  registrationNumber: string | null;
  email: string;
  phone: string | null;
  address: string | null;
  district: string;
  description: string | null;
  contactPerson: string | null;
  verificationStatus: OrganizationVerificationStatus;
  rejectionReason: string | null;
  reviewStartedAt: ISODate | null;
  verifiedAt: ISODate | null;
  verificationExpiresAt: ISODate | null;
  verificationMethod: string | null;
  registrationDetails: Record<string, unknown> | null;
  /** The administrator's explanation, present only while the status is UNAVAILABLE. */
  unavailableReason: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
  verificationDocuments: VerificationDocument[];
  checklist: { key: string; label: string; done: boolean }[];
}

/** Organisation as listed in the public directory (verified only). */
export interface DirectoryOrganization {
  id: string;
  name: string;
  type: OrganizationType;
  district: string;
  districtsServed: string[];
  description: string | null;
  availableCapacity: number;
  eligibilityCriteria: string | null;
  email: string;
  phone: string | null;
  services: Pick<Service, 'id' | 'name' | 'category'>[];
}

/** An NGO or rehabilitation centre, as a CBO sees it when choosing whom to refer to. */
export interface NgoSummary {
  id: string;
  name: string;
  type: ProviderRole;
  district: string;
  districtsServed: string[];
  eligibilityCriteria: string | null;
  availableCapacity: number;
  description: string | null;
  email: string;
  phone: string | null;
  availability?: ServiceAvailability;
  requiresReferral?: boolean;
  howToRequestSupport?: string | null;
  services: (Pick<Service, 'id' | 'name' | 'category' | 'eligibility'> & Partial<Pick<Service, 'referralRequirements' | 'availability' | 'availableCapacity' | 'districtsServed' | 'assistanceType'>>)[];
}

export interface EligibleNgo extends NgoSummary {
  score: number;
  reasons: string[];
  servesDistrict: boolean;
  alreadyReferred: boolean;
  referralStatus: ReferralStatus | null;
}

// ---------- Reports ----------
export type CboReportVisibility = 'ACTIVE' | 'ARCHIVED' | 'REMOVED';

export interface ReportListItem {
  cboVisibility?: CboReportVisibility;
  id: string;
  referenceNumber: string;
  category: SupportCategory;
  /** Every kind of help named on this report. Older reports only have `category`. */
  categories?: SupportCategory[];
  district: string;
  subcounty?: string | null;
  community: string;
  urgency?: Urgency;
  peopleAffected: number;
  status: ReportStatus;
  createdAt: ISODate;
  updatedAt: ISODate;
  assignedAt: ISODate | null;
  /** Set when an administrator verified the report. */
  verifiedAt?: ISODate | null;
  assignedCbo: Ref | null;
}

export interface CaseVerification {
  id: string;
  reportId: string;
  organizationId: string;
  status: CaseVerificationStatus;
  findings: string;
  verificationDate: ISODate;
  followUpNotes: string | null;
  createdAt: ISODate;
  verifiedBy?: PersonRef;
}

export interface ReportDetail extends ReportListItem {
  description: string;
  consentToShare?: boolean;
  submittedLanguage?: string;
  reporterName: string | null;
  reporterContact: string | null;
  reviewNotes: string | null;
  rejectionReason: string | null;
  reviewedAt: ISODate | null;
  assignedCbo: (Ref & { district: string; phone: string | null; email: string }) | null;
  reviewedBy: PersonRef | null;
  assignedBy: PersonRef | null;
  verifications: CaseVerification[];
  supportRequest: {
    id: string; referenceNumber: string; status: SupportRequestStatus; title: string;
    referrals?: { id: string; status: ReferralStatus; ngo: { id: string; name: string } }[];
  } | null;
  verificationNotes?: string | null;
  verifiedBy?: PersonRef | null;
  recipients?: { organizationId: string; acceptedAt: ISODate | null; organization: { id: string; name: string } }[];
  workflow?: import('@/components/verification/VerificationWorkflow').Workflow;
  /** CBO view only: verified by an administrator and not yet turned into a support request. */
  readyForRequest?: boolean;
  /** CBO view only: what happened to the report, without who did it. */
  history?: { id: string; label: string; at: ISODate }[];
}

export interface SubmitReportResponse { referenceNumber: string; trackingCode: string; status: ReportStatus; submittedAt: ISODate }

export interface TrackedReport {
  referenceNumber: string;
  stage: string;
  description: string;
  category: SupportCategory;
  district: string;
  submittedAt: ISODate;
  lastUpdatedAt: ISODate;
  /** Name given on the report form, when one was entered. */
  name: string | null;
  /** Organisations that accepted the support request. Empty until one does. */
  acceptedBy?: { id: string | null; name: string; district: string; address: string | null }[];
}

// ---------- Support requests, referrals, interventions ----------
export interface InterventionUpdate {
  id: string;
  interventionId: string;
  status: InterventionStatus;
  progress: number;
  note: string;
  createdAt: ISODate;
  author?: PersonRef;
}

export interface Intervention {
  id: string;
  referralId: string;
  ngoId: string;
  assistanceProvided: string;
  description: string | null;
  status: InterventionStatus;
  progress: number;
  startDate: ISODate | null;
  completionDate: ISODate | null;
  outcome: string | null;
  expectedCompletionDate?: ISODate | null;
  challenges?: string | null;
  evidenceSummary?: string | null;
  evidenceFileIds?: string[];
  updateRequestedAt?: ISODate | null;
  updateRequestNote?: string | null;
  createdAt: ISODate;
  updatedAt: ISODate;
  updates?: InterventionUpdate[];
}

export interface Referral {
  id: string;
  supportRequestId: string | null;
  origin?: 'DIRECT_REFERRAL' | 'SUPPORT_REQUEST';
  ngoId: string;
  status: ReferralStatus;
  declineReason: string | null;
  informationRequest: string | null;
  informationReply: string | null;
  responseNote: string | null;
  respondedAt: ISODate | null;
  cancellationReason?: string | null;
  cancelledAt?: ISODate | null;
  createdAt: ISODate;
  updatedAt: ISODate;
  ngo?: Ref & { district?: string; email?: string; phone?: string | null };
  respondedBy?: PersonRef | null;
  intervention?: Intervention | null;
}

export interface ReferralSummary {
  id: string;
  status: ReferralStatus;
  ngo: Ref;
  intervention: Pick<Intervention, 'id' | 'status' | 'progress'> | null;
  declineReason?: string | null;
}

export interface SupportRequest {
  id: string;
  referenceNumber: string;
  reportId: string;
  cboId: string;
  title: string;
  category: SupportCategory;
  description: string;
  district: string;
  subcounty?: string | null;
  community: string;
  peopleAffected: number;
  urgency: Urgency;
  requiredServices: string[];
  expectedAssistanceDate?: ISODate | null;
  additionalInformation?: string | null;
  documentIds?: string[];
  status: SupportRequestStatus;
  responseWindowHours: number;
  responseDeadline: ISODate | null;
  dispatchedAt: ISODate | null;
  unresolvedReason: UnresolvedReason | null;
  unresolvedAt: ISODate | null;
  escalatedAt: ISODate | null;
  escalationNotes: string | null;
  outcomeSummary: string | null;
  outcomeConfirmedAt: ISODate | null;
  resolvedAt: ISODate | null;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface SupportRequestListItem extends SupportRequest {
  cbo: Ref;
  report: { id: string; referenceNumber: string };
  referrals: ReferralSummary[];
}

export interface SupportRequestDetail extends SupportRequest {
  progressBrief?: { open: boolean; declined: number; completed: number; actions: {
    referralId: string; provider: string; overdue: boolean; dueAt: ISODate | null;
    kind: 'INFORMATION_NEEDED' | 'AWAITING_RESPONSE' | 'AWAITING_INTERVENTION' | 'INTERVENTION_IN_PROGRESS';
  }[] };
  cbo: Ref & { district: string; email: string; phone: string | null };
  createdBy: PersonRef;
  escalatedBy: PersonRef | null;
  report: {
    id: string;
    referenceNumber: string;
    description: string;
    createdAt: ISODate;
    reporterName: string | null;
    reporterContact: string | null;
    verifiedAt?: ISODate | null;
    verificationNotes?: string | null;
    verifications: Pick<CaseVerification, 'status' | 'findings' | 'verificationDate'>[];
  };
  referrals: (Referral & { ngo: Ref & { district: string; email: string; phone: string | null }; intervention: Intervention | null })[];
  outcomes?: import('./cbo').CaseOutcome[];
  escalationHistory?: import('./cbo').EscalationNote[];
  files?: import('./cbo').StoredFile[];
}

export interface UnresolvedRequest extends SupportRequest {
  cbo: Ref;
  escalatedBy: PersonRef | null;
  referrals: ReferralSummary[];
}

/** What an NGO sees of a support request: no reporter identity. */
export interface NgoRequestView {
  id: string;
  referenceNumber: string;
  title: string;
  description: string;
  category: SupportCategory;
  district: string;
  community: string;
  peopleAffected: number;
  urgency: Urgency;
  requiredServices: string[];
  status: SupportRequestStatus;
  responseDeadline: ISODate | null;
  createdAt: ISODate;
  subcounty?: string | null;
  expectedAssistanceDate?: ISODate | null;
  additionalInformation?: string | null;
  documentIds?: string[];
  cbo: Ref & { email: string; phone: string | null; district: string };
}

export interface DirectCaseContext {
  id: string; referenceNumber: string; title: string; category: SupportCategory;
  district: string; community: string; urgency: Urgency;
  cbo: Ref & { email: string; phone: string | null; district: string };
}

export interface NgoReferral extends Referral {
  supportRequest: NgoRequestView | null;
  directCase: DirectCaseContext | null;
  reason: string | null; needDescription: string | null; message: string | null; subcounty: string | null;
  peopleAffected: number | null; preferredDate: ISODate | null;
  service: { name: string } | null;
  documents?: import('./cbo').StoredFile[];
  followUps?: { id: string; message: string; createdAt: ISODate }[];
  intervention: (Intervention & { updates?: InterventionUpdate[] }) | null;
}

export interface NgoInterventionListItem extends Intervention {
  referral: {
    id: string;
    directCase: DirectCaseContext | null;
    supportRequest: { id: string; referenceNumber: string; title: string; district: string; community: string; urgency: Urgency; cbo: { name: string } } | null;
  };
}

/** GET /{ngo|rehabilitation}/interventions/:id */
export interface InterventionDetail extends Intervention {
  updates: InterventionUpdate[];
  referral: {
    id: string; status: ReferralStatus; createdAt: ISODate; respondedAt: ISODate | null;
    directCase: DirectCaseContext | null;
    supportRequest: {
      id: string; referenceNumber: string; title: string; description: string; category: SupportCategory; urgency: Urgency;
      district: string; community: string; peopleAffected: number; status: SupportRequestStatus;
      cbo: { id: string; name: string; phone: string | null; email: string };
    } | null;
  };
}

/** GET /admin/service-categories */
export interface ServiceCategoryOverview {
  category: SupportCategory;
  activeServices: number;
  inactiveServices: number;
  availableServices: number;
  organizations: number;
  verifiedOrganizations: number;
  reports: number;
  supportRequests: number;
}

// ---------- Notifications, audit, users, settings ----------
export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  link: string | null;
  readAt: ISODate | null;
  createdAt: ISODate;
}
export interface NotificationPage extends Paged<Notification> { meta: PageMeta & { unread: number } }

export interface AuditLog {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: unknown;
  createdAt: ISODate;
  actor: { id?: string; fullName: string; role: Role } | null;
}

export interface UserAccount {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: ISODate | null;
  createdAt: ISODate;
  organization: { id: string; name: string; type: OrganizationType; verificationStatus: OrganizationVerificationStatus } | null;
}

export interface PlatformSettings { responseWindowHours: number }

// ---------- Dashboards ----------
export interface CountByKey<K extends string = string> { key: K; count: number }

export interface AdminDashboard {
  stats: {
    totalReports: number; awaitingReview: number; assignedReports: number; verifiedCases: number; verifiedOrganizations: number; pendingOrganizations: number;
    activeRequests: number; pendingReferrals: number; successfulInterventions: number; unresolvedRequests: number; escalatedRequests: number; resolvedRequests: number;
  };
  reportsByCategory: CountByKey<SupportCategory>[];
  requestsByStatus: CountByKey<SupportRequestStatus>[];
  recentActivity: AuditLog[];
  organizationsByTypeAndStatus: { type: OrganizationType; status: OrganizationVerificationStatus; count: number }[];
}

export interface CboDashboard {
  stats: {
    assignedReports: number; awaitingVerification: number; readyForRequest: number; openCases: number; supportRequests: number;
    pendingNgoResponses: number; acceptedReferrals: number; declinedReferrals: number; activeInterventions: number; completedOutcomes: number;
    unresolvedEscalations: number;
    /** null when the user may not see membership records. */
    pendingMembership: number | null;
    overdueActions: number;
  };
  unresolved: Pick<SupportRequest, 'id' | 'referenceNumber' | 'title' | 'status' | 'unresolvedReason' | 'unresolvedAt' | 'community' | 'district'>[];
  recentActivity: { id: string; action: string; entityType: string; entityId: string | null; createdAt: ISODate; actor: { fullName: string } | null }[];
  recentUpdates: Notification[];
  outstandingResponses: { id: string; status: ReferralStatus; createdAt: ISODate; ngo: { name: string }; supportRequest: { id: string; referenceNumber: string; responseDeadline: ISODate | null } }[];
  pendingFollowUps: { id: string; followUpDate: ISODate | null; status: import('./cbo').CaseOutcomeStatus; supportRequest: { id: string; referenceNumber: string; title: string } }[];
  overdue: { responses: number; interventions: { id: string; expectedCompletionDate: ISODate | null; ngo: { name: string }; referral: { supportRequest: { referenceNumber: string } } }[]; followUps: number };
  requestsByStatus: CountByKey<SupportRequestStatus>[];
}

export interface NgoDashboard {
  stats: {
    incomingReferrals: number; pendingResponses: number; acceptedReferrals: number; declinedReferrals: number;
    moreInformationRequired: number; activeInterventions: number; completedInterventions: number; availableCapacity: number;
  };
  recentReferrals: { id: string; status: ReferralStatus; createdAt: ISODate; supportRequest: (Pick<SupportRequest, 'referenceNumber' | 'title' | 'urgency' | 'district'> & { cbo?: { name: string } }) | null; directCase: DirectCaseContext | null }[];
  /** Rehabilitation centres only. Counts and dates; never note content. */
  rehabilitation?: {
    stats: {
      pendingAssessments: number; registeredCounsellors: number; credentialsAwaitingReview: number; upcomingSessions: number; overdueSessions: number;
      activeCounsellingCases: number; casesWithoutCounsellor: number; followUpsScheduled: number;
    };
    upcomingWindowDays: number;
    nextSessions: {
      id: string; scheduledAt: ISODate; type: import('./counselling').CounsellingType; deliveryMode: import('./counselling').DeliveryMode;
      isFollowUp: boolean; interventionId: string; counsellor: PersonRef;
    }[];
  };
}

/** One row of administrator referral monitoring. */
export interface AdminReferral {
  id: string;
  status: ReferralStatus;
  createdAt: ISODate;
  updatedAt: ISODate;
  respondedAt: ISODate | null;
  declineReason: string | null;
  informationRequest: string | null;
  overdue: boolean;
  ngo: { id: string; name: string; type: OrganizationType };
  directCase: DirectCaseContext | null;
  supportRequest: {
    id: string; referenceNumber: string; title: string; category: SupportCategory; urgency: Urgency; district: string;
    status: SupportRequestStatus; responseDeadline: ISODate | null; cbo: Ref;
  } | null;
  intervention: { id: string; status: InterventionStatus; progress: number } | null;
}

// ---------- Analytics ----------
export interface NgoResponsePattern { ngoId: string; name: string; total: number; accepted: number; declined: number; pending: number; moreInformation: number }

export interface Analytics {
  reportsByCategory: CountByKey<SupportCategory>[];
  reportsByDistrict: CountByKey[];
  reportsByStatus: CountByKey<ReportStatus>[];
  reportsOverTime: { month: string; count: number }[];
  requestsByStatus: CountByKey<SupportRequestStatus>[];
  requestsByUrgency: CountByKey<Urgency>[];
  referralsByStatus: CountByKey<ReferralStatus>[];
  interventionsByStatus: CountByKey<InterventionStatus>[];
  ngoResponsePatterns: NgoResponsePattern[];
  summary: {
    averageResponseHours: number | null;
    acceptanceRate: number | null;
    resolutionRate: number | null;
    resolvedRequests: number;
    totalRequests: number;
  };
}

export interface PublicStats {
  reportsReceived: number;
  verifiedCbos: number;
  verifiedNgos: number;
  referralsSent: number;
  requestsResolved: number;
  peopleSupported: number;
}

export interface CboInterventionListItem extends Intervention {
  ngo: Ref;
  updates: InterventionUpdate[];
  referral: { id: string; supportRequest: Pick<SupportRequest, 'id' | 'referenceNumber' | 'title' | 'status' | 'district' | 'community'> };
}
