import { z } from 'zod';
import { submitReportBody, reviewReportBody, assignReportBody, verifyCaseBody } from '../validators/report.validators.js';
import {
  createSupportRequestBody, dispatchReferralsBody, outcomeBody, informationReplyBody, escalateBody, acceptReferralBody, declineReferralBody,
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

const DIRECTORY_QUERY = { search: 'Organisation name, service name or description', category: 'SupportCategory', district: 'Head office, districts served or a service\'s districts', type: 'NGO | CBO | REHABILITATION_CENTRE', availability: 'AVAILABLE | LIMITED | WAITLIST | UNAVAILABLE',
  counsellingType: 'Counselling type (implies category COUNSELLING)', delivery: 'IN_PERSON | REMOTE (counselling)' };
const pageQuery = { page: 'Page number (default 1)', pageSize: 'Items per page (default 20, max 100)', sortBy: 'Field to sort by', sortOrder: 'asc | desc' };

const ops: Record<string, Partial<Record<Method, Op>>> = {
  '/reports': { post: { tag: 'Public', summary: 'Submit a community report (no account needed). Returns a reference number.', body: submitReportBody, status: 201 } },
  '/reports/track/{referenceNumber}': { get: { tag: 'Public', summary: 'Track a report. Returns only its public stage, category and district.', params: ['referenceNumber'] } },
  '/organizations/register': { post: { tag: 'Public', summary: 'Register a CBO or NGO and its first user. Starts PENDING verification.', body: registerOrganizationBody, status: 201 } },

  '/stats': { get: { tag: 'Public', summary: 'Aggregate platform figures for the public site (counts only, no records).' } },
  '/directory/organizations': { get: { tag: 'Public', summary: 'Public support directory: VERIFIED organisations and their active services only. No beneficiary, case, user or registration data. Locations are the stored public point (APPROXIMATE for sensitive organisations; the address is then withheld).', paged: true, query: { ...DIRECTORY_QUERY, page: 'Page number (default 1)', pageSize: 'Items per page (default 12, max 50)' } } },
  '/directory/organizations/map': { get: { tag: 'Public', summary: 'The same filters without paging, capped at 500 results. meta: { total, withoutLocation, truncated }.', query: DIRECTORY_QUERY } },
  '/directory/organizations/{id}': { get: { tag: 'Public', summary: 'Public profile of a verified organisation. 404 alike for unknown and unverified organisations.', params: ['id'] } },
  '/public/services': { get: { tag: 'Public', summary: 'Find Support: publicly listed, active services of verified organisations. Read-only; never creates a report, request or referral. Unknown parameters are rejected.', paged: true, query: {
    category: 'Support category, case-insensitive (e.g. education, WOMEN_FAMILY)', district: 'District the service is offered in', subCounty: 'Sub-county or community, matched against the communities the organisation serves',
    keyword: 'Searches service name, description, assistance type, eligibility, organisation name and category labels', beneficiary: 'myself | child | family | disability | community | someone_else',
    urgency: 'urgent | soon | not_sure: ordering preference only (urgent puts services with stated open places first)', type: 'NGO | CBO | REHABILITATION_CENTRE', availability: 'AVAILABLE | LIMITED | WAITLIST | UNAVAILABLE',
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

  '/cbo/dashboard': { get: { tag: 'CBO', summary: 'CBO statistics, unresolved requests and recent updates.', auth: 'CBO' } },
  '/cbo/analytics': { get: { tag: 'CBO', summary: 'Analytics for my organisation\'s cases and referrals.', auth: 'CBO' } },
  '/cbo/interventions': { get: { tag: 'CBO', summary: 'Every intervention on my support requests.', auth: 'CBO', paged: true, query: { ...pageQuery, status: 'Statuses, comma-separated' } } },
  '/cbo/reports': { get: { tag: 'CBO', summary: 'Reports assigned to my organisation.', auth: 'CBO', paged: true, query: { ...pageQuery, status: 'Report status', search: 'Search' } } },
  '/cbo/reports/{id}': { get: { tag: 'CBO', summary: 'An assigned report, including reporter contact for follow-up.', auth: 'CBO', params: ['id'] } },
  '/cbo/reports/{id}/verify': { post: { tag: 'CBO', summary: 'Record a case verification.', auth: 'CBO', params: ['id'], body: verifyCaseBody, status: 201 } },
  '/cbo/support-requests': {
    get: { tag: 'CBO', summary: 'My support requests with referral summaries.', auth: 'CBO', paged: true, query: { ...pageQuery, status: 'Statuses, comma-separated' } },
    post: { tag: 'CBO', summary: 'Create a support request from a verified report.', auth: 'CBO', body: createSupportRequestBody, status: 201 },
  },
  '/cbo/support-requests/{id}': { get: { tag: 'CBO', summary: 'Support request with all NGO responses and interventions.', auth: 'CBO', params: ['id'] } },
  '/cbo/support-requests/{id}/referrals': {
    get: { tag: 'CBO', summary: 'Every referral for the request, one per NGO.', auth: 'CBO', params: ['id'] },
    post: { tag: 'CBO', summary: 'Dispatch referrals to several NGOs in one transaction. Duplicate NGOs are rejected (409).', auth: 'CBO', params: ['id'], body: dispatchReferralsBody, status: 201 },
  },
  '/cbo/support-requests/{id}/outcome': { patch: { tag: 'CBO', summary: 'Confirm the outcome. Resolving needs at least one completed intervention.', auth: 'CBO', params: ['id'], body: outcomeBody } },
  '/cbo/referrals/{id}/information-reply': { patch: { tag: 'CBO', summary: 'Answer an NGO request for more information.', auth: 'CBO', params: ['id'], body: informationReplyBody } },
  '/cbo/ngos': { get: { tag: 'CBO', summary: 'Directory of verified NGOs.', auth: 'CBO', paged: true, query: { ...pageQuery, category: 'Category', district: 'District', search: 'Name', availableOnly: 'true | false' } } },
  '/cbo/ngos/eligible': { get: { tag: 'CBO', summary: 'NGOs ranked by fit for a need or support request.', auth: 'CBO', query: { supportRequestId: 'Use this request\'s criteria', category: 'Category', district: 'District', service: 'Service name', availableOnly: 'true (default) | false' } } },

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
