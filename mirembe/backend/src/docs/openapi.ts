import { z } from 'zod';
import { submitReportBody, reviewReportBody, assignReportBody } from '../validators/report.validators.js';
import {
  acceptInvitationBody, adminVerifyReportBody, cancelReferralBody, caseOutcomeBody, complianceBody, complianceReviewBody, complianceUpdateBody, escalationNoteBody,
  inviteBody, membershipDecisionBody, needsAssessmentBody, needsAssessmentUpdateBody, profileSectionsBody, publicMembershipBody, recordMembershipBody,
  requestUpdateBody, staffUpdateBody,
} from '../validators/cbo.validators.js';
import {
  createSupportRequestBody, dispatchReferralsBody, informationReplyBody, escalateBody, acceptReferralBody, declineReferralBody,
  requestInformationBody, createInterventionBody, updateInterventionBody,
} from '../validators/supportRequest.validators.js';
import {
  registerOrganizationBody, updateOrganizationBody, verifyOrganizationBody, verificationDocumentBody, createServiceBody, updateServiceBody, loginBody, createUserBody, updateUserBody, settingsBody,
  updateProfileBody, changePasswordBody,
} from '../validators/organization.validators.js';
import {
  assignCounsellorBody, createCounsellorBody, createNoteBody, createSessionBody, reviewCredentialBody, updateCounsellorBody, updateSessionBody,
} from '../validators/counselling.validators.js';

// Request bodies are generated from the same Zod schemas the API validates with.
const schema = (s: z.ZodType) => z.toJSONSchema(s, { io: 'input', unrepresentable: 'any', target: 'openapi-3.0' });

type Method = 'get' | 'post' | 'patch' | 'delete';
interface Op {
  summary: string;
  tag: string;
  auth?: string; // e.g. "ADMIN", "CBO", "NGO", "any"
  body?: z.ZodType;
  params?: string[];
  query?: Record<string, string>;
  status?: number;
  paged?: boolean;
}

const DIRECTORY_QUERY = { search: 'Organisation name, service name or description', category: 'SupportCategory', district: 'Head office, districts served or a service\'s districts', type: 'NGO | CBO | REHABILITATION_CENTRE', availability: 'AVAILABLE | LIMITED | WAITLIST | UNAVAILABLE | FULL | TEMPORARILY_UNAVAILABLE | CLOSED',
  counsellingType: 'Counselling type (implies category COUNSELLING)', delivery: 'IN_PERSON | REMOTE (counselling)' };
const pageQuery = { page: 'Page number (default 1)', pageSize: 'Items per page (default 20, max 100)', sortBy: 'Field to sort by', sortOrder: 'asc | desc' };

const ops: Record<string, Partial<Record<Method, Op>>> = {
  '/reports': { post: { tag: 'Public', summary: 'Submit a community report (no account needed). Returns a reference number.', body: submitReportBody, status: 201 } },
  '/reports/track/{referenceNumber}': { get: { tag: 'Public', summary: 'Track a report with its reference and the tracking code shown at submission. Returns the public stage, category, district, and the name given when the report was submitted. The phone or email is not returned. Reports submitted before tracking codes exist can still be tracked by reference.', params: ['referenceNumber'], query: { code: 'Tracking code shown once when the report was submitted' } } },
  '/organizations/register': { post: { tag: 'Public', summary: 'Register a CBO or NGO and its first user. Starts PENDING verification.', body: registerOrganizationBody, status: 201 } },

  '/stats': { get: { tag: 'Public', summary: 'Aggregate platform figures for the public site (counts only, no records).' } },
  '/directory/organizations': { get: { tag: 'Public', summary: 'Public support directory: VERIFIED organisations and their active services only. No beneficiary, case, user or registration data. Locations are the stored public point (APPROXIMATE for sensitive organisations; the address is then withheld).', paged: true, query: { ...DIRECTORY_QUERY, page: 'Page number (default 1)', pageSize: 'Items per page (default 12, max 50)' } } },
  '/directory/organizations/map': { get: { tag: 'Public', summary: 'The same filters without paging, capped at 500 results. meta: { total, withoutLocation, truncated }.', query: DIRECTORY_QUERY } },
  '/directory/organizations/{id}': { get: { tag: 'Public', summary: 'Public profile of a verified organisation. 404 alike for unknown and unverified organisations.', params: ['id'] } },
  '/public/services': { get: { tag: 'Public', summary: 'Find Support: publicly listed, active services of verified organisations. Read-only; never creates a report, request or referral. Unknown parameters are rejected.', paged: true, query: {
    category: 'Support category, case-insensitive (e.g. education, WOMEN_FAMILY)', district: 'District the service is offered in', subCounty: 'Sub-county or community, matched against the communities the organisation serves',
    keyword: 'Searches service name, description, assistance type, eligibility, organisation name and category labels', beneficiary: 'myself | child | family | disability | community | someone_else',
    urgency: 'urgent | soon | not_sure: ordering preference only (urgent puts services with stated open places first)', type: 'NGO | CBO | REHABILITATION_CENTRE', availability: 'AVAILABLE | LIMITED | WAITLIST | UNAVAILABLE | FULL | TEMPORARILY_UNAVAILABLE | CLOSED',
    page: 'Page number (default 1)', limit: 'Items per page (default 10, max 50)',
  } } },
  '/public/services/categories': { get: { tag: 'Public', summary: 'Directory service categories with the number of public services in each.' } },
  '/public/services/{id}': { get: { tag: 'Public', summary: 'One public service with its organisation’s public contact details. 404 alike for unknown, inactive, unlisted and unverified.', params: ['id'] } },
  '/public/organizations/{id}': { get: { tag: 'Public', summary: 'Public organisation profile with its publicly listed services (same as /directory/organizations/{id}).', params: ['id'] } },
  '/public/enquiries': { post: { tag: 'Public', summary: 'Find Support: leave a phone or email (consent: true required) for the organisations matching `search` (same filters as /public/services). Sent to up to 25 verified organisations that accept public enquiries; each is notified. 200 with sentTo 0 and nothing stored when none match. Not a report.' } },
  '/public/locations/districts': { get: { tag: 'Public', summary: 'Districts where at least one public service is offered, with service counts.' } },

  '/auth/login': { post: { tag: 'Auth', summary: 'Sign in. Returns an access token and sets the HttpOnly refresh cookie.', body: loginBody } },
  '/auth/refresh': { post: { tag: 'Auth', summary: 'Rotate the refresh cookie and get a new access token.' } },
  '/auth/logout': { post: { tag: 'Auth', summary: 'Revoke the session and clear the refresh cookie.', status: 204 } },
  '/auth/register': { post: { tag: 'Auth', summary: 'Register a CBO or NGO and its first user. The role follows the organisation type; the organisation starts PENDING. Rate limited.', body: registerOrganizationBody, status: 201 } },
  '/auth/logout-all': { post: { tag: 'Auth', summary: 'Revoke every refresh session of the signed-in user (sign out on all devices).', auth: 'any' } },
  '/auth/me': {
    get: { tag: 'Auth', summary: 'The signed-in user and organisation.', auth: 'any' },
    patch: { tag: 'Auth', summary: 'Update my own name and phone. Email and role cannot be changed here.', auth: 'any', body: updateProfileBody },
  },
  '/auth/change-password': { post: { tag: 'Auth', summary: 'Change my password. Checks the current password, signs out every other session and returns a new session (cookie and access token).', auth: 'any', body: changePasswordBody } },

  '/admin/dashboard': { get: { tag: 'Admin', summary: 'Platform statistics, charts and recent activity.', auth: 'ADMIN' } },
  '/admin/service-categories': { get: { tag: 'Admin', summary: 'Per support category: active and inactive services, organisations offering it (all and verified), reports and support requests.', auth: 'ADMIN' } },
  '/admin/analytics': { get: { tag: 'Admin', summary: 'Platform analytics: reports by category, district, status and month; request, referral and intervention breakdowns; NGO response patterns.', auth: 'ADMIN' } },
  '/admin/reports': { get: { tag: 'Admin', summary: 'List reports.', auth: 'ADMIN', paged: true, query: { ...pageQuery, status: 'Report status', category: 'Support category', district: 'District', assignedCboId: 'CBO id', search: 'Reference, community or description' } } },
  '/admin/reports/{id}': { get: { tag: 'Admin', summary: 'Report details with verification history.', auth: 'ADMIN', params: ['id'] } },
  '/admin/reports/{id}/review': { patch: { tag: 'Admin', summary: 'Start review, or reject with a reason.', auth: 'ADMIN', params: ['id'], body: reviewReportBody } },
  '/admin/reports/{id}/assign': { patch: { tag: 'Admin', summary: 'Assign a reviewed report to a verified CBO.', auth: 'ADMIN', params: ['id'], body: assignReportBody } },
  '/admin/organizations': { get: { tag: 'Admin', summary: 'List all organisations, any status.', auth: 'ADMIN', paged: true, query: { ...pageQuery, type: 'CBO | NGO', status: 'PENDING | VERIFIED | REJECTED', district: 'District', category: 'Service category', search: 'Name' } } },
  '/admin/organizations/{id}': { get: { tag: 'Admin', summary: 'Organisation details, users and counts.', auth: 'ADMIN', params: ['id'] } },
  '/admin/organizations/{id}/verify': { patch: { tag: 'Admin', summary: 'Start review (UNDER_REVIEW), verify (method DOCUMENT_REVIEW; optional expiresAt, otherwise the permit or licence expiry), reject (reason required), or mark UNAVAILABLE when verification cannot be completed (note required). EXPIRED is set automatically when the expiry passes.', auth: 'ADMIN', params: ['id'], body: verifyOrganizationBody } },
  '/admin/support-requests': { get: { tag: 'Admin', summary: 'Monitor all support requests and their referrals.', auth: 'ADMIN', paged: true, query: { ...pageQuery, status: 'One or more statuses, comma-separated', category: 'Category', urgency: 'Urgency', search: 'Reference, title or community', escalated: 'true | false' } } },
  '/admin/support-requests/{id}': { get: { tag: 'Admin', summary: 'Support request with every referral and intervention.', auth: 'ADMIN', params: ['id'] } },
  '/admin/support-requests/{id}/alternative-ngos': { get: { tag: 'Admin', summary: 'Eligible NGOs not yet referred for this request.', auth: 'ADMIN', params: ['id'] } },
  '/admin/support-requests/{id}/escalate': { patch: { tag: 'Admin', summary: 'Escalate an unresolved request, optionally referring more NGOs.', auth: 'ADMIN', params: ['id'], body: escalateBody } },
  '/admin/unresolved-requests': { get: { tag: 'Admin', summary: 'Requests flagged by No Request Left Behind (UNRESOLVED and ESCALATED).', auth: 'ADMIN' } },
  '/admin/referrals': { get: { tag: 'Admin', summary: 'Referral monitoring: every referral with its NGO, CBO, request reference, timing and intervention state. meta.countsByStatus covers all referrals.', auth: 'ADMIN', paged: true, query: { status: 'One or more ReferralStatus values, comma-separated', ngoId: 'Receiving organisation', cboId: 'Referring CBO', category: 'Support category', overdue: 'true: awaiting a response past the deadline', search: 'Request reference or title, NGO or CBO name' } } },
  '/admin/users': {
    get: { tag: 'Admin', summary: 'List users.', auth: 'ADMIN', paged: true, query: { ...pageQuery, role: 'ADMIN | CBO | NGO', organizationId: 'Organisation id', isActive: 'true | false', search: 'Name or email' } },
    post: { tag: 'Admin', summary: 'Create a user.', auth: 'ADMIN', body: createUserBody, status: 201 },
  },
  '/admin/users/{id}': { patch: { tag: 'Admin', summary: 'Rename, activate or deactivate a user. Deactivating ends their sessions.', auth: 'ADMIN', params: ['id'], body: updateUserBody } },
  '/admin/settings': {
    get: { tag: 'Admin', summary: 'Platform settings.', auth: 'ADMIN' },
    patch: { tag: 'Admin', summary: 'Update platform settings.', auth: 'ADMIN', body: settingsBody },
  },
  '/admin/audit-logs': { get: { tag: 'Admin', summary: 'Activity log.', auth: 'ADMIN', paged: true, query: { ...pageQuery, entityType: 'Entity type', entityId: 'Entity id', actorId: 'User id', action: 'Action contains' } } },
  '/admin/counsellors': { get: { tag: 'Admin', summary: 'Counsellors\' professional registrations to check with the issuing body (no contact, case or session data).', auth: 'ADMIN', paged: true, query: { ...pageQuery, credentialStatus: 'UNVERIFIED | VERIFIED | REJECTED (default: all with registration details)' } } },
  '/admin/counsellors/{id}/credential': { patch: { tag: 'Admin', summary: 'Mark a counsellor\'s registration VERIFIED or REJECTED (a reason is required to reject).', auth: 'ADMIN', params: ['id'], body: reviewCredentialBody } },
  '/admin/statistics': {
    get: { tag: 'Admin', summary: 'National social statistics in every state, with source and review details. meta.countsByStatus.', auth: 'ADMIN', paged: true, query: { ...pageQuery, status: 'PENDING_REVIEW | VERIFIED | REJECTED | ARCHIVED', category: 'Statistic category', geographicLevel: 'Geographic level', sourceId: 'Source id', outdated: 'true: data more than 5 years old', search: 'Title, area, population or source' } },
    post: { tag: 'Admin', summary: 'Add a statistic with its source (https link to the document). Starts PENDING_REVIEW. supersedesId: the verified figure it replaces (archived when this one is verified). 409 if the same indicator, area, breakdown and period is already recorded.', auth: 'ADMIN', status: 201 },
  },
  '/admin/statistics/sources': { get: { tag: 'Admin', summary: 'Sources with the number of statistics (and verified statistics) from each.', auth: 'ADMIN' } },
  '/admin/statistics/{id}': {
    get: { tag: 'Admin', summary: 'One statistic with its source, reviewer, replacement links and change history.', auth: 'ADMIN', params: ['id'] },
    patch: { tag: 'Admin', summary: 'Edit a statistic. Any edit returns it to PENDING_REVIEW (hidden publicly until re-verified). Archived statistics cannot be edited.', auth: 'ADMIN', params: ['id'] },
  },
  '/admin/statistics/{id}/review': { patch: { tag: 'Admin', summary: 'decision VERIFY (sourceChecked: true required; sets lastVerifiedAt) or REJECT (note required).', auth: 'ADMIN', params: ['id'] } },
  '/admin/statistics/{id}/archive': { post: { tag: 'Admin', summary: 'Archive a statistic (reason required); it leaves the public section.', auth: 'ADMIN', params: ['id'] } },

  '/cbo/dashboard': { get: { tag: 'CBO', summary: 'CBO statistics, unresolved requests and recent updates.', auth: 'CBO' } },
  '/cbo/analytics': { get: { tag: 'CBO', summary: 'Analytics for my organisation\'s cases and referrals.', auth: 'CBO' } },
  '/cbo/interventions': { get: { tag: 'CBO', summary: 'Every intervention on my support requests.', auth: 'CBO', paged: true, query: { ...pageQuery, status: 'Statuses, comma-separated' } } },
  '/cbo/reports': { get: { tag: 'CBO', summary: 'Reports assigned to my organisation.', auth: 'CBO', paged: true, query: { ...pageQuery, status: 'Report status', search: 'Search' } } },
  '/cbo/reports/{id}': { get: { tag: 'CBO', summary: 'An assigned report, including reporter contact for follow-up.', auth: 'CBO', params: ['id'] } },
  '/cbo/support-requests': {
    get: { tag: 'CBO', summary: 'My support requests with referral summaries.', auth: 'CBO', paged: true, query: { ...pageQuery, status: 'Statuses, comma-separated' } },
    post: { tag: 'CBO', summary: 'Create a support request from a verified report.', auth: 'CBO', body: createSupportRequestBody, status: 201 },
  },
  '/cbo/support-requests/{id}': { get: { tag: 'CBO', summary: 'Support request with all NGO responses and interventions.', auth: 'CBO', params: ['id'] } },
  '/cbo/support-requests/{id}/referrals': {
    get: { tag: 'CBO', summary: 'Every referral for the request, one per NGO.', auth: 'CBO', params: ['id'] },
    post: { tag: 'CBO', summary: 'Dispatch referrals to several NGOs in one transaction. Duplicate NGOs are rejected (409).', auth: 'CBO', params: ['id'], body: dispatchReferralsBody, status: 201 },
  },
  '/cbo/support-requests/{id}/outcomes': { post: { tag: 'CBO', summary: 'Record a confirmed case outcome. SUCCESSFULLY_SUPPORTED needs a completed intervention (an accepted referral is not enough) and resolves the request; CLOSED_WITH_EXPLANATION closes it and alerts administrators; other outcomes keep it open and alert administrators. Needs CASES_MANAGE.', auth: 'CBO', params: ['id'], body: caseOutcomeBody, status: 201 } },
  '/cbo/support-requests/{id}/escalation-notes': { post: { tag: 'CBO', summary: 'Add a follow-up note, or ask administrators for alternative providers (they are notified). Needs CASES_MANAGE.', auth: 'CBO', params: ['id'], body: escalationNoteBody, status: 201 } },
  '/cbo/support-requests/{id}/assistant': { get: { tag: 'CBO', summary: 'Case questions answered from this CBO’s records. Optional query question=OUTSTANDING|PENDING_RESPONSES|INCOMPLETE_INTERVENTIONS|ALTERNATIVES|FOLLOW_UPS. Does not call a language model and does not change the case.', auth: 'CBO', params: ['id'], query: { question: 'Optional question id' } } },
  '/cbo/support-requests/{id}/memory': { get: { tag: 'CBO', summary: 'Workflow events, referrals, outcomes and stored summaries for one support request. Counselling notes are not included.', auth: 'CBO', params: ['id'] } },
  '/cbo/support-requests/{id}/summary': { post: { tag: 'CBO', summary: 'Store a case summary. Without an AI provider the summary text is null and the facts are the records. Needs CASES_MANAGE.', auth: 'CBO', params: ['id'], status: 201 } },
  '/cbo/support-requests/{id}/recommendations': {
    get: { tag: 'CBO', summary: 'Stored provider recommendations for this request.', auth: 'CBO', params: ['id'] },
    post: { tag: 'CBO', summary: 'Rank verified providers with the eligibility rules and store the explanations. Does not send a referral. Needs CASES_MANAGE.', auth: 'CBO', params: ['id'], status: 201 },
  },
  '/cbo/support-requests/{id}/impact': { get: { tag: 'CBO', summary: 'Counts for one request: people requested, referrals, acceptances, interventions and the latest confirmed outcome. Definitions are included.', auth: 'CBO', params: ['id'] } },
  '/cbo/recommendations/{id}': { patch: { tag: 'CBO', summary: 'Record a human selection or feedback on a recommendation. Does not send a referral. Needs CASES_MANAGE.', auth: 'CBO', params: ['id'] } },
  '/cbo/case-summaries/{id}': { patch: { tag: 'CBO', summary: 'Correct a stored case summary. The correction is shown instead of generated text. Needs CASES_MANAGE.', auth: 'CBO', params: ['id'] } },
  '/cbo/service-gaps': { get: { tag: 'CBO', summary: 'This CBO’s request counts beside verified provider coverage in its district. Empty when the organisation has no requests.', auth: 'CBO' } },
  '/cbo/demand-forecast': { get: { tag: 'CBO', summary: 'Low-confidence forecast from this CBO’s own requests. Omitted when a category has fewer than three months of requests. Not a published statistic.', auth: 'CBO' } },
  '/cbo/automation-tasks': { get: { tag: 'CBO', summary: 'Follow-up tasks created from workflow events for this organisation.', auth: 'CBO', paged: true } },
  '/cbo/automation-tasks/{id}': { patch: { tag: 'CBO', summary: 'Mark a follow-up done or cancelled. Does not close the case. Needs CASES_MANAGE.', auth: 'CBO', params: ['id'] } },
  '/admin/intelligence': { get: { tag: 'Admin', summary: 'Whether a language model is configured, and recent AI call statuses. Case text is not included.', auth: 'ADMIN' } },
  '/cbo/referrals': { get: { tag: 'CBO', summary: 'Every referral on the CBO\'s requests (status, search).', auth: 'CBO', paged: true } },
  '/cbo/referrals/{id}': { get: { tag: 'CBO', summary: 'One referral with the NGO response and history.', auth: 'CBO', params: ['id'] } },
  '/cbo/referrals/{id}/cancel': { patch: { tag: 'CBO', summary: 'Withdraw a referral the NGO has not answered (reason required). Accepted or declined referrals cannot be changed.', auth: 'CBO', params: ['id'], body: cancelReferralBody } },
  '/cbo/interventions/{id}': { get: { tag: 'CBO', summary: 'One intervention on the CBO\'s request, read-only, with progress updates and evidence.', auth: 'CBO', params: ['id'] } },
  '/cbo/interventions/{id}/update-requests': { post: { tag: 'CBO', summary: 'Ask the delivering organisation for a progress update.', auth: 'CBO', params: ['id'], body: requestUpdateBody } },
  '/cbo/outcomes': { get: { tag: 'CBO', summary: 'Confirmed case outcomes.', auth: 'CBO', paged: true } },
  '/cbo/outcomes/{id}': { get: { tag: 'CBO', summary: 'One case outcome.', auth: 'CBO', params: ['id'] } },
  '/cbo/escalations': { get: { tag: 'CBO', summary: 'No request left behind: open requests that all NGOs declined, got no response in time, had a failed or overdue intervention, or were escalated. meta.counts per reason.', auth: 'CBO', paged: true, query: { reason: 'ALL_DECLINED | NO_RESPONSE | FAILED_INTERVENTION | OVERDUE | ESCALATED' } } },
  '/cbo/ngos/{id}': { get: { tag: 'CBO', summary: 'A verified NGO or rehabilitation centre with its services, eligibility and referral requirements.', auth: 'CBO', params: ['id'] } },
  '/cbo/statistics/overview': { get: { tag: 'CBO', summary: 'Verified national statistics (CBO only): headline figures, per-category statistics, trends and comparisons, each with its source.', auth: 'CBO' } },
  '/cbo/statistics': { get: { tag: 'CBO', summary: 'Verified national statistics, paged.', auth: 'CBO', paged: true } },
  '/cbo/statistics/{id}': { get: { tag: 'CBO', summary: 'One verified statistic.', auth: 'CBO', params: ['id'] } },
  '/cbo/statistics/impact': { get: { tag: 'CBO', summary: 'Mirembe platform activity counted from platform records; never combined with national statistics.', auth: 'CBO' } },
  '/cbo/needs-assessments': { get: { tag: 'CBO', summary: 'The CBO\'s local needs assessments (CBO-reported information, not official statistics).', auth: 'CBO', paged: true }, post: { tag: 'CBO', summary: 'Record a local needs assessment. Needs NEEDS_MANAGE.', auth: 'CBO', body: needsAssessmentBody, status: 201 } },
  '/cbo/needs-assessments/{id}': { get: { tag: 'CBO', summary: 'One needs assessment.', auth: 'CBO', params: ['id'] }, patch: { tag: 'CBO', summary: 'Edit a needs assessment. Needs NEEDS_MANAGE.', auth: 'CBO', params: ['id'], body: needsAssessmentUpdateBody } },
  '/cbo/community-trends': { get: { tag: 'CBO', summary: 'Monthly counts and breakdowns from the CBO\'s own records; a series is marked enoughForTrend only with records in 2+ months.', auth: 'CBO' } },
  '/cbo/membership': { get: { tag: 'CBO', summary: 'Membership applications. Needs MEMBERSHIP_VIEW.', auth: 'CBO', paged: true }, post: { tag: 'CBO', summary: 'Record an application received on paper. Needs MEMBERSHIP_MANAGE.', auth: 'CBO', body: recordMembershipBody, status: 201 } },
  '/cbo/membership/{id}': { get: { tag: 'CBO', summary: 'One application with its history.', auth: 'CBO', params: ['id'] }, patch: { tag: 'CBO', summary: 'Approve, decline (reason), request information, or deactivate (reason). Never creates a login.', auth: 'CBO', params: ['id'], body: membershipDecisionBody } },
  '/cbo/staff': { get: { tag: 'CBO', summary: 'Organisation users and open invitations. Needs USERS_MANAGE.', auth: 'CBO' } },
  '/cbo/staff/invitations': { post: { tag: 'CBO', summary: 'Create a single-use invitation link (7 days). The token is returned once.', auth: 'CBO', body: inviteBody, status: 201 } },
  '/cbo/staff/invitations/{id}': { delete: { tag: 'CBO', summary: 'Revoke an open invitation.', auth: 'CBO', params: ['id'], status: 204 } },
  '/cbo/staff/{id}': { get: { tag: 'CBO', summary: 'One organisation user.', auth: 'CBO', params: ['id'] }, patch: { tag: 'CBO', summary: 'Change role or permissions, deactivate (reason) or reactivate. Not your own account; one user manager must remain.', auth: 'CBO', params: ['id'], body: staffUpdateBody } },
  '/cbo/profile': { patch: { tag: 'CBO', summary: 'Subcounty, parish, governance and leadership. Needs PROFILE_MANAGE. Verification status cannot be changed by the organisation.', auth: 'CBO', body: profileSectionsBody } },
  '/cbo/compliance': { get: { tag: 'CBO', summary: 'Activity reports, financial reports, work plans and budgets, annual returns. Stored on Mirembe only; never sent to government.', auth: 'CBO', paged: true }, post: { tag: 'CBO', summary: 'Create (and optionally submit for administrator review). Needs COMPLIANCE_MANAGE.', auth: 'CBO', body: complianceBody, status: 201 } },
  '/cbo/compliance/reminders': { get: { tag: 'CBO', summary: 'Reports that look due, with a once-a-year reminder notification per type.', auth: 'CBO' } },
  '/cbo/compliance/{id}': { get: { tag: 'CBO', summary: 'One report with its documents and submission history.', auth: 'CBO', params: ['id'] }, patch: { tag: 'CBO', summary: 'Edit a draft or a report with changes requested; submit with submit=true.', auth: 'CBO', params: ['id'], body: complianceUpdateBody } },
  '/files': { post: { tag: 'Documents', summary: 'Upload one PDF, JPG, PNG or DOCX (max 10 MB) as the raw request body. Query: purpose, name, label. Type is checked from the file bytes.', auth: 'CBO, NGO or rehabilitation centre', status: 201, query: { purpose: 'SUPPORT_REQUEST | NEEDS_ASSESSMENT | CASE_OUTCOME | INTERVENTION_EVIDENCE | SERVICE | MEMBERSHIP | ORGANISATION_DOCUMENT | COMPLIANCE', name: 'Original file name', label: 'Optional label' } }, get: { tag: 'Documents', summary: 'The organisation\'s own uploads.', auth: 'org' } },
  '/files/{id}': { get: { tag: 'Documents', summary: 'Download, if you may: the owning organisation, administrators, the CBO an intervention\'s evidence belongs to, organisations referred a request\'s documents. Others get 404.', auth: 'any', params: ['id'] }, delete: { tag: 'Documents', summary: 'Remove an organisation profile document.', auth: 'org', params: ['id'], status: 204 } },
  '/admin/reports/{id}/verify': { patch: { tag: 'Admin', summary: 'Verify a report (under review or assigned). Only verified reports can become support requests.', auth: 'ADMIN', params: ['id'], body: adminVerifyReportBody } },
  '/admin/compliance-reports': { get: { tag: 'Admin', summary: 'Submitted compliance documents from all organisations.', auth: 'ADMIN', paged: true } },
  '/admin/compliance-reports/{id}': { get: { tag: 'Admin', summary: 'One compliance document.', auth: 'ADMIN', params: ['id'] } },
  '/admin/compliance-reports/{id}/review': { patch: { tag: 'Admin', summary: 'Mark under review, accept, or request changes (note required).', auth: 'ADMIN', params: ['id'], body: complianceReviewBody } },
  '/auth/invitations/{token}': { get: { tag: 'Auth', summary: 'Describe an invitation (organisation, email, role) before accepting.', params: ['token'] } },
  '/auth/invitations/{token}/accept': { post: { tag: 'Auth', summary: 'Accept an invitation: set your name and password. Single use.', params: ['token'], body: acceptInvitationBody, status: 201 } },
  '/public/organizations/{id}/membership-applications': { post: { tag: 'Public', summary: 'Apply for membership of a verified CBO (consent required). Creates a membership record only, never an account.', params: ['id'], body: publicMembershipBody, status: 201 } },
  '/cbo/referrals/{id}/information-reply': { patch: { tag: 'CBO', summary: 'Answer an NGO request for more information.', auth: 'CBO', params: ['id'], body: informationReplyBody } },
  '/cbo/ngos': { get: { tag: 'CBO', summary: 'Directory of verified NGOs.', auth: 'CBO', paged: true, query: { ...pageQuery, category: 'Category', district: 'District', search: 'Name', availableOnly: 'true | false' } } },
  '/cbo/ngos/eligible': { get: { tag: 'CBO', summary: 'NGOs ranked by fit for a need or support request. District never excludes a match.', auth: 'CBO', query: { supportRequestId: 'Use this request\'s criteria', category: 'Category', allCategories: 'true | false', district: 'District, used only to rank', service: 'Service name', availableOnly: 'true (default) | false' } } },

  '/ngo/dashboard': { get: { tag: 'NGO', summary: 'NGO statistics and recent referrals.', auth: 'NGO' } },
  '/ngo/analytics': { get: { tag: 'NGO', summary: 'Analytics for referrals sent to my organisation.', auth: 'NGO' } },
  '/ngo/referrals': { get: { tag: 'NGO', summary: 'Referrals sent to my organisation only.', auth: 'NGO', paged: true, query: { ...pageQuery, status: 'Statuses, comma-separated', category: 'Support category, e.g. COUNSELLING' } } },
  '/ngo/referrals/{id}': { get: { tag: 'NGO', summary: 'One of my referrals.', auth: 'NGO', params: ['id'] } },
  '/ngo/referrals/{id}/accept': { patch: { tag: 'NGO', summary: 'Accept a referral.', auth: 'NGO', params: ['id'], body: acceptReferralBody } },
  '/ngo/referrals/{id}/decline': { patch: { tag: 'NGO', summary: 'Decline with a reason.', auth: 'NGO', params: ['id'], body: declineReferralBody } },
  '/ngo/referrals/{id}/request-information': { patch: { tag: 'NGO', summary: 'Ask the CBO for more information.', auth: 'NGO', params: ['id'], body: requestInformationBody } },
  '/ngo/referrals/{id}/interventions': { post: { tag: 'NGO', summary: 'Start an intervention on an accepted referral.', auth: 'NGO', params: ['id'], body: createInterventionBody, status: 201 } },
  '/ngo/interventions': { get: { tag: 'NGO', summary: 'My interventions.', auth: 'NGO', paged: true, query: { ...pageQuery, status: 'Statuses, comma-separated' } } },
  '/ngo/interventions/{id}': {
    get: { tag: 'NGO', summary: 'One of my interventions with its updates, referral and support request.', auth: 'NGO', params: ['id'] },
    patch: { tag: 'NGO', summary: 'Record progress, completion or an unsuccessful outcome.', auth: 'NGO', params: ['id'], body: updateInterventionBody },
  },

  // Counselling (rehabilitation centres only; scoped to the caller's centre).
  '/rehabilitation/counsellors': {
    get: { tag: 'Rehabilitation', summary: 'My centre\'s counsellors, with their number of open cases.', auth: 'REHABILITATION_CENTRE', query: { includeInactive: 'true | false', specialisation: 'Counselling type' } },
    post: { tag: 'Rehabilitation', summary: 'Add a counsellor. Registration details start UNVERIFIED until an administrator checks them.', auth: 'REHABILITATION_CENTRE', body: createCounsellorBody, status: 201 },
  },
  '/rehabilitation/counsellors/{id}': {
    get: { tag: 'Rehabilitation', summary: 'One of my counsellors.', auth: 'REHABILITATION_CENTRE', params: ['id'] },
    patch: { tag: 'Rehabilitation', summary: 'Edit, activate or deactivate a counsellor. Changing the registration resets its verification.', auth: 'REHABILITATION_CENTRE', params: ['id'], body: updateCounsellorBody },
  },
  '/rehabilitation/counselling/cases': { get: { tag: 'Rehabilitation', summary: 'Counselling cases (my interventions) with counsellor and session summary.', auth: 'REHABILITATION_CENTRE', paged: true, query: { ...pageQuery, unassigned: 'true: only cases without a counsellor', counsellorId: 'Counsellor id' } } },
  '/rehabilitation/counselling/cases/{id}': { get: { tag: 'Rehabilitation', summary: 'A case with its sessions (attendance only; note bodies are not included).', auth: 'REHABILITATION_CENTRE', params: ['id'] } },
  '/rehabilitation/counselling/sessions': { get: { tag: 'Rehabilitation', summary: 'The centre’s session schedule across all cases (no note content). Default: scheduled sessions from now on.', auth: 'REHABILITATION_CENTRE', paged: true, query: { status: 'CounsellingSessionStatus values, comma-separated', counsellorId: 'Counsellor', from: 'ISO date', to: 'ISO date', followUp: 'true: follow-ups only', overdue: 'true: scheduled sessions already past' } } },
  '/rehabilitation/counselling/cases/{id}/counsellor': { patch: { tag: 'Rehabilitation', summary: 'Assign (or with null, unassign) the case\'s counsellor.', auth: 'REHABILITATION_CENTRE', params: ['id'], body: assignCounsellorBody } },
  '/rehabilitation/counselling/cases/{id}/sessions': { post: { tag: 'Rehabilitation', summary: 'Schedule a session or follow-up.', auth: 'REHABILITATION_CENTRE', params: ['id'], body: createSessionBody, status: 201 } },
  '/rehabilitation/counselling/sessions/{id}': { patch: { tag: 'Rehabilitation', summary: 'Reschedule, or record a session as completed, missed or cancelled (final).', auth: 'REHABILITATION_CENTRE', params: ['id'], body: updateSessionBody } },
  '/rehabilitation/counselling/sessions/{id}/notes': {
    get: { tag: 'Rehabilitation', summary: 'Confidential notes for a session. Decrypted on read; every read is audit-logged. Cache-Control: no-store.', auth: 'REHABILITATION_CENTRE', params: ['id'] },
    post: { tag: 'Rehabilitation', summary: 'Add a confidential note (append-only, stored encrypted).', auth: 'REHABILITATION_CENTRE', params: ['id'], body: createNoteBody, status: 201 },
  },

  '/organizations': { get: { tag: 'Organisations', summary: 'Directory of verified organisations.', auth: 'any', paged: true, query: { ...pageQuery, type: 'CBO | NGO', district: 'District', category: 'Category', search: 'Name' } } },
  '/organizations/me': {
    get: { tag: 'Organisations', summary: 'My organisation profile.', auth: 'CBO, NGO, REHABILITATION_CENTRE' },
    patch: { tag: 'Organisations', summary: 'Update my profile, districts, eligibility and capacity.', auth: 'CBO, NGO, REHABILITATION_CENTRE', body: updateOrganizationBody },
  },
  '/organizations/me/verification': { get: { tag: 'Organisations', summary: 'My verification status, rejection reason, documents and checklist.', auth: 'CBO, NGO, REHABILITATION_CENTRE' } },
  '/organizations/me/verification/documents': { post: { tag: 'Organisations', summary: 'Add a supporting document reference (not allowed once verified).', auth: 'CBO, NGO, REHABILITATION_CENTRE', body: verificationDocumentBody, status: 201 } },
  '/organizations/me/verification/documents/{id}': { delete: { tag: 'Organisations', summary: 'Remove one of my documents.', auth: 'CBO, NGO, REHABILITATION_CENTRE', params: ['id'], status: 204 } },
  '/organizations/me/verification/resubmit': { post: { tag: 'Organisations', summary: 'Ask for review again after a rejection (back to PENDING).', auth: 'CBO, NGO, REHABILITATION_CENTRE' } },
  '/organizations/me/enquiries': { get: { tag: 'Organisations', summary: 'Find Support enquiries sent to your organisation (your copy only). Filter by status NEW, CONTACTED or CLOSED. meta.countsByStatus.', auth: 'CBO, NGO, REHABILITATION_CENTRE (verified)', paged: true } },
  '/organizations/me/enquiries/{id}': { patch: { tag: 'Organisations', summary: 'Record whether you contacted the person: { status, note? }.', auth: 'CBO, NGO, REHABILITATION_CENTRE (verified)', params: ['id'] } },
  '/organizations/{id}': { get: { tag: 'Organisations', summary: 'An organisation.', auth: 'any', params: ['id'] } },
  '/services': {
    get: { tag: 'Services', summary: 'Services offered (my organisation\'s by default).', auth: 'any', query: { organizationId: 'Organisation id', category: 'Category', includeInactive: 'true | false (own organisation only)' } },
    post: { tag: 'Services', summary: 'Add a service my organisation offers.', auth: 'CBO, NGO, REHABILITATION_CENTRE', body: createServiceBody, status: 201 },
  },
  '/services/{id}': {
    patch: { tag: 'Services', summary: 'Update one of my services.', auth: 'CBO, NGO, REHABILITATION_CENTRE', params: ['id'], body: updateServiceBody },
    delete: { tag: 'Services', summary: 'Delete one of my services.', auth: 'CBO, NGO, REHABILITATION_CENTRE', params: ['id'], status: 204 },
  },
  '/notifications': { get: { tag: 'Notifications', summary: 'My notifications (meta.unread holds the unread count).', auth: 'any', query: { page: 'Page', pageSize: 'Page size', unreadOnly: 'true | false' } } },
  '/notifications/{id}/read': { patch: { tag: 'Notifications', summary: 'Mark one as read.', auth: 'any', params: ['id'], status: 204 } },
  '/notifications/read-all': { patch: { tag: 'Notifications', summary: 'Mark all as read.', auth: 'any' } },
};

const errorRef = { $ref: '#/components/responses/Error' };

function buildOperation(op: Op) {
  const status = String(op.status ?? 200);
  return {
    tags: [op.tag],
    summary: op.summary,
    ...(op.auth && { security: [{ bearerAuth: [] }], description: `Requires: ${op.auth === 'any' ? 'any signed-in user' : op.auth}` }),
    parameters: [
      ...(op.params ?? []).map((name) => ({ name, in: 'path', required: true, schema: { type: 'string' } })),
      ...Object.entries(op.query ?? {}).map(([name, description]) => ({ name, in: 'query', required: false, description, schema: { type: 'string' } })),
    ],
    ...(op.body && { requestBody: { required: true, content: { 'application/json': { schema: schema(op.body) } } } }),
    responses: {
      [status]: status === '204'
        ? { description: 'No content' }
        : { description: 'Success', content: { 'application/json': { schema: op.paged ? { $ref: '#/components/schemas/Paged' } : { $ref: '#/components/schemas/Data' } } } },
      400: errorRef, 401: errorRef, 403: errorRef, 404: errorRef, 409: errorRef, 429: errorRef,
    },
  };
}

/** /rehabilitation mirrors every /ngo operation, admitting only REHABILITATION_CENTRE users. */
function withRehabilitation(all: typeof ops): typeof ops {
  const mirrored = Object.entries(all)
    .filter(([path]) => path.startsWith('/ngo/'))
    .map(([path, methods]) => [
      path.replace('/ngo/', '/rehabilitation/'),
      Object.fromEntries(Object.entries(methods).map(([m, op]) => [m, { ...op, tag: 'Rehabilitation', auth: 'REHABILITATION_CENTRE', summary: op.summary.replace(/NGO/g, 'Rehabilitation centre').replace(/intervention/g, 'recovery programme (intervention)') }])),
    ]);
  return { ...all, ...Object.fromEntries(mirrored) };
}

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Mirembe API',
    version: '0.1.0',
    description:
      'Community social support coordination. Public reports are reviewed by administrators, verified by CBOs, and referred to several NGOs at once; ' +
      'each NGO responds independently. Errors always have the shape { error: { code, message, details? } }.',
  },
  servers: [{ url: '/api' }],
  tags: ['Public', 'Auth', 'Admin', 'CBO', 'NGO', 'Rehabilitation', 'Organisations', 'Services', 'Notifications'].map((name) => ({ name })),
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Data: { type: 'object', properties: { data: {} } },
      Paged: {
        type: 'object',
        properties: {
          data: { type: 'array', items: {} },
          meta: { type: 'object', properties: { page: { type: 'integer' }, pageSize: { type: 'integer' }, total: { type: 'integer' }, totalPages: { type: 'integer' } } },
        },
      },
      Error: {
        type: 'object',
        properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' }, details: {} }, required: ['code', 'message'] } },
      },
    },
    responses: { Error: { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } } },
  },
  paths: Object.fromEntries(
    Object.entries(withRehabilitation(ops)).map(([path, methods]) => [path, Object.fromEntries(Object.entries(methods).map(([m, op]) => [m, buildOperation(op)]))]),
  ),
};
