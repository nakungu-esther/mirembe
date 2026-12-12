import type {
  CaseVerificationStatus, InterventionStatus, OrganizationVerificationStatus, ReferralStatus, ReportStatus, SupportRequestStatus, UnresolvedReason, Urgency,
} from '@/types/api';

/**
 * Every status maps to one of six tones. Tones carry meaning consistently across the app:
 *  neutral  nothing has happened yet / closed
 *  info     someone is working on it
 *  waiting  needs someone's attention or answer
 *  success  positive outcome
 *  danger   blocked, declined or unresolved
 *  brand    a confirmed milestone
 */
export type Tone = 'neutral' | 'info' | 'waiting' | 'success' | 'danger' | 'brand';
export interface StatusMeta { label: string; tone: Tone; hint?: string }

export const REPORT_STATUS: Record<ReportStatus, StatusMeta> = {
  SUBMITTED: { label: 'New', tone: 'waiting', hint: 'Waiting for an administrator to review' },
  UNDER_REVIEW: { label: 'Under review', tone: 'info' },
  ASSIGNED: { label: 'Assigned to CBO', tone: 'info', hint: 'The CBO is following up' },
  VERIFIED: { label: 'Verified', tone: 'brand' },
  CONVERTED_TO_SUPPORT_REQUEST: { label: 'Support requested', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'neutral' },
};

export const VERIFICATION_STATUS: Record<CaseVerificationStatus, StatusMeta> = {
  PENDING_VERIFICATION: { label: 'Pending verification', tone: 'waiting' },
  VERIFIED: { label: 'Verified', tone: 'success' },
  NOT_VERIFIED: { label: 'Not verified', tone: 'danger' },
  MORE_INFORMATION_REQUIRED: { label: 'More information required', tone: 'waiting' },
};

export const REQUEST_STATUS: Record<SupportRequestStatus, StatusMeta> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  OPEN: { label: 'Not yet sent', tone: 'neutral', hint: 'No NGOs have been contacted yet' },
  DISPATCHED: { label: 'Awaiting NGOs', tone: 'waiting' },
  PARTIALLY_ACCEPTED: { label: 'Partly accepted', tone: 'info' },
  ACCEPTED: { label: 'Accepted', tone: 'brand' },
  IN_PROGRESS: { label: 'In progress', tone: 'info' },
  UNRESOLVED: { label: 'Unresolved', tone: 'danger' },
  ESCALATED: { label: 'Escalated', tone: 'danger' },
  RESOLVED: { label: 'Resolved', tone: 'success' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
};

export const REFERRAL_STATUS: Record<ReferralStatus, StatusMeta> = {
  PENDING: { label: 'Pending', tone: 'waiting' },
  ACCEPTED: { label: 'Accepted', tone: 'success' },
  DECLINED: { label: 'Declined', tone: 'danger' },
  MORE_INFORMATION_REQUIRED: { label: 'More information required', tone: 'info' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};

export const INTERVENTION_STATUS: Record<InterventionStatus, StatusMeta> = {
  NOT_STARTED: { label: 'Not started', tone: 'neutral' },
  IN_PROGRESS: { label: 'In progress', tone: 'info' },
  PARTIALLY_COMPLETED: { label: 'Partially completed', tone: 'waiting' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  UNSUCCESSFUL: { label: 'Unsuccessful', tone: 'danger' },
};

export const ORG_STATUS: Record<OrganizationVerificationStatus, StatusMeta> = {
  SUSPENDED: { label: 'Suspended', tone: 'danger' },
  PENDING: { label: 'Pending verification', tone: 'waiting' },
  UNDER_REVIEW: { label: 'Under review', tone: 'info' },
  VERIFIED: { label: 'Verified', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  EXPIRED: { label: 'Verification expired', tone: 'danger' },
  UNAVAILABLE: { label: 'Verification unavailable', tone: 'neutral' },
};

/** What an organisation that is not (or no longer) verified should do next. */
export const ORGANISATION_STATUS_NOTE: Record<OrganizationVerificationStatus, string> = {
  SUSPENDED: 'Your organisation is suspended. Contact the Mirembe team for the next steps.',
  PENDING: 'Your registration is waiting for verification. Complete your profile and add documents on the Verification page.',
  UNDER_REVIEW: 'An administrator is reviewing your registration documents.',
  VERIFIED: 'Your organisation is verified.',
  REJECTED: 'Your registration was not approved. Update your details, then resubmit from the Verification page.',
  EXPIRED: 'The permit or licence your verification relied on has expired. Add the renewed document and resubmit to restore access.',
  UNAVAILABLE: 'Verification could not be completed for now. See the explanation on the Verification page; you can resubmit when ready.',
};

export const DOCUMENT_TYPE: Record<import('@/types/api').VerificationDocumentType, string> = {
  REGISTRATION_CERTIFICATE: 'Registration certificate',
  OPERATING_PERMIT: 'Operating permit',
  CONSTITUTION: 'Constitution',
  TAX_CLEARANCE: 'Tax clearance',
  REFERENCE_LETTER: 'Reference letter',
  OTHER: 'Other document',
};

export const URGENCY: Record<Urgency, StatusMeta & { order: number }> = {
  LOW: { label: 'Low', tone: 'neutral', order: 0 },
  MEDIUM: { label: 'Medium', tone: 'info', order: 1 },
  HIGH: { label: 'High', tone: 'waiting', order: 2 },
  CRITICAL: { label: 'Critical', tone: 'danger', order: 3 },
};

export const UNRESOLVED_REASON: Record<UnresolvedReason, string> = {
  ALL_DECLINED: 'Every NGO contacted declined',
  NO_RESPONSE: 'No NGO accepted within the response period',
  INTERVENTIONS_UNSUCCESSFUL: 'Every accepted intervention was unsuccessful',
};
