import type { StatusMeta } from './status';
import type {
  CaseOutcomeStatus, CboPermission, CboStaffRole, ComplianceReportStatus, ComplianceReportType, EscalationNoteKind, EscalationReason, MembershipStatus,
} from '@/types/cbo';

export const STAFF_ROLE: Record<CboStaffRole, { label: string; description: string }> = {
  CBO_ADMINISTRATOR: { label: 'CBO Administrator', description: 'Everything, including colleagues’ accounts and the organisation profile.' },
  CASE_COORDINATOR: { label: 'Case Coordinator', description: 'Support requests, referrals, outcomes and escalations; needs assessments.' },
  COMMUNITY_OUTREACH_OFFICER: { label: 'Community Outreach Officer', description: 'Local needs assessments; can view membership applications.' },
  MEMBERSHIP_OFFICER: { label: 'Membership Officer', description: 'Membership applications and decisions.' },
  REPORTING_OFFICER: { label: 'Reporting Officer', description: 'Activity and financial reports, work plans, annual returns; needs assessments.' },
};
export const staffRoleLabel = (r: CboStaffRole | null | undefined) => (r ? STAFF_ROLE[r].label : 'Organisation account (full access)');

export const PERMISSION_LABEL: Record<CboPermission, string> = {
  CASES_MANAGE: 'Manage support requests, referrals and outcomes',
  NEEDS_MANAGE: 'Record needs assessments',
  SERVICES_MANAGE: 'Manage services',
  MEMBERSHIP_VIEW: 'View membership applications',
  MEMBERSHIP_MANAGE: 'Decide on membership',
  USERS_MANAGE: 'Manage organisation users',
  PROFILE_MANAGE: 'Edit the organisation profile and documents',
  COMPLIANCE_MANAGE: 'Manage reports and compliance documents',
};
export const ALL_PERMISSIONS = Object.keys(PERMISSION_LABEL) as CboPermission[];
export const ROLE_DEFAULTS: Record<CboStaffRole, CboPermission[]> = {
  CBO_ADMINISTRATOR: ALL_PERMISSIONS,
  CASE_COORDINATOR: ['CASES_MANAGE', 'NEEDS_MANAGE'],
  COMMUNITY_OUTREACH_OFFICER: ['NEEDS_MANAGE', 'MEMBERSHIP_VIEW'],
  MEMBERSHIP_OFFICER: ['MEMBERSHIP_VIEW', 'MEMBERSHIP_MANAGE'],
  REPORTING_OFFICER: ['COMPLIANCE_MANAGE', 'NEEDS_MANAGE'],
};

export const OUTCOME_STATUS: Record<CaseOutcomeStatus, StatusMeta> = {
  SUCCESSFULLY_SUPPORTED: { label: 'Successfully supported', tone: 'success' },
  PARTIALLY_SUPPORTED: { label: 'Partially supported', tone: 'waiting' },
  UNRESOLVED: { label: 'Unresolved', tone: 'danger' },
  REFERRED_TO_ANOTHER_PROVIDER: { label: 'Referred to another provider', tone: 'info' },
  CLOSED_WITH_EXPLANATION: { label: 'Closed with explanation', tone: 'neutral' },
};

export const ESCALATION_REASON: Record<EscalationReason, string> = {
  ALL_DECLINED: 'All organisations declined',
  NO_RESPONSE: 'No response in the response period',
  FAILED_INTERVENTION: 'Intervention unsuccessful',
  OVERDUE: 'Intervention overdue',
  ESCALATED: 'Escalated by the administrator',
};
export const ESCALATION_NOTE_KIND: Record<EscalationNoteKind, string> = {
  FOLLOW_UP: 'Follow-up note',
  ALTERNATIVE_PROVIDER_REQUEST: 'Asked the administrator for alternative providers',
  ADMIN_ESCALATION: 'Escalated by the administrator',
};

export const MEMBERSHIP_STATUS: Record<MembershipStatus, StatusMeta> = {
  PENDING: { label: 'Pending', tone: 'waiting' },
  MORE_INFORMATION_REQUIRED: { label: 'More information requested', tone: 'info' },
  APPROVED: { label: 'Approved', tone: 'success' },
  DECLINED: { label: 'Declined', tone: 'danger' },
  DEACTIVATED: { label: 'Deactivated', tone: 'neutral' },
};

export const COMPLIANCE_TYPE: Record<ComplianceReportType, { label: string; plural: string; path: string; description: string }> = {
  ACTIVITY_REPORT: { label: 'Activity report', plural: 'Activity reports', path: '/cbo/compliance/activity-reports', description: 'What your organisation did in a period: activities, people reached, results.' },
  FINANCIAL_REPORT: { label: 'Financial report', plural: 'Financial reports', path: '/cbo/compliance/financial-reports', description: 'Income and expenditure for a period, with supporting statements.' },
  WORK_PLAN_BUDGET: { label: 'Work plan and budget', plural: 'Work plans and budgets', path: '/cbo/compliance/work-plans', description: 'Planned activities and the budget for the coming period.' },
  ANNUAL_RETURN: { label: 'Annual return', plural: 'Annual returns', path: '/cbo/compliance/annual-returns', description: 'Your yearly return, as filed with the registering authority.' },
};
export const COMPLIANCE_STATUS: Record<ComplianceReportStatus, StatusMeta> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  SUBMITTED: { label: 'Submitted', tone: 'info' },
  UNDER_REVIEW: { label: 'Under review', tone: 'waiting' },
  ACCEPTED: { label: 'Accepted', tone: 'success' },
  CHANGES_REQUESTED: { label: 'Changes requested', tone: 'danger' },
};
export const COMPLIANCE_NOTICE = 'Mirembe stores and tracks these documents. It does not submit them to any government authority: file them with the relevant authority yourself.';

/** Plain-language labels for audit actions shown in histories. */
export const ACTION_LABEL: Record<string, string> = {
  'referral.direct_created': 'Direct referral sent', 'referral.alternative_created': 'Alternative referral sent',
  'referral.alternative_sent': 'Referred to another NGO', 'referral.followed_up': 'Follow-up sent',
  'referral.accept': 'Accepted', 'referral.decline': 'Declined', 'referral.request_information': 'More information requested',
  'referrals.dispatched': 'Referral sent', 'referral.accepted': 'Accepted', 'referral.declined': 'Declined', 'referral.information_requested': 'More information requested',
  'referral.information_provided': 'Information provided', 'referral.cancelled': 'Withdrawn by the CBO',
  'membership.applied': 'Application received', 'membership.recorded': 'Application recorded', 'membership.approve': 'Approved', 'membership.decline': 'Declined',
  'membership.request_information': 'More information requested', 'membership.deactivate': 'Membership deactivated',
  'compliance.drafted': 'Draft saved', 'compliance.updated': 'Updated', 'compliance.submitted': 'Submitted', 'compliance.under_review': 'Review started',
  'compliance.accepted': 'Accepted', 'compliance.changes_requested': 'Changes requested',
  'support_request.created': 'Support request created', 'support_request.outcome_recorded': 'Outcome recorded', 'needs_assessment.created': 'Needs assessment recorded',
  'needs_assessment.updated': 'Needs assessment edited', 'service.created': 'Service added', 'service.updated': 'Service updated', 'file.uploaded': 'Document uploaded',
  'staff.invited': 'Colleague invited', 'staff.access_changed': 'Access changed', 'staff.deactivated': 'Account deactivated', 'staff.reactivated': 'Account reactivated',
  'staff.invitation_accepted': 'Joined the organisation', 'escalation.follow_up_noted': 'Follow-up note added', 'escalation.alternatives_requested': 'Alternative providers requested',
  'intervention.update_requested': 'Progress update requested', 'organization.profile_updated': 'Profile updated', 'auth.login': 'Signed in',
};
export const actionLabel = (a: string) => ACTION_LABEL[a] ?? a.replaceAll('_', ' ').replace('.', ': ');

export const formatBytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
export const ACCEPTED_UPLOADS = '.pdf,.jpg,.jpeg,.png,.docx,application/pdf,image/jpeg,image/png,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
