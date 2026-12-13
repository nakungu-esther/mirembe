import express, { Router } from 'express';
import { authenticate, optionalAuthenticate, requireRole, requireVerifiedOrg } from '../middleware/auth.js';
import { authLimiter, enquiryLimiter, publicSearchLimiter, registrationLimiter, reportSubmissionLimiter, trackingLimiter } from '../middleware/rateLimit.js';
import * as pub from '../controllers/public.controller.js';
import * as auth from '../controllers/auth.controller.js';
import * as admin from '../controllers/admin.controller.js';
import * as directReferrals from '../controllers/directReferral.controller.js';
import * as cbo from '../controllers/cbo.controller.js';
import * as ngo from '../controllers/ngo.controller.js';
import * as verification from '../controllers/organizationVerification.controller.js';
import * as org from '../controllers/organization.controller.js';
import * as counselling from '../controllers/counselling.controller.js';
import * as ingestion from '../controllers/statisticsIngestion.controller.js';
import * as statistics from '../controllers/statistics.controller.js';
import * as ops from '../controllers/cboOps.controller.js';
import { requireCboPermission, requirePermission } from '../services/permissions.js';
import * as intelligence from '../controllers/intelligence.controller.js';
import * as trust from '../controllers/trust.controller.js';
import { env } from '../config/env.js';

// ---------- Public (no account) ----------
/** Roles that belong to an organisation. */
const ORG_ROLES = ['CBO', 'NGO', 'REHABILITATION_CENTRE'] as const;

const publicRoutes = Router();
publicRoutes.post('/reports', reportSubmissionLimiter, pub.submitReport);
publicRoutes.get('/reports/track/:referenceNumber', trackingLimiter, pub.trackReport);
publicRoutes.post('/organizations/register', registrationLimiter, pub.registerOrganization);
publicRoutes.post('/organizations/ursb-lookup', registrationLimiter, verification.previewUrsb);
publicRoutes.post('/fraud-complaints', optionalAuthenticate, reportSubmissionLimiter, trust.submitComplaint);
publicRoutes.get('/stats', trackingLimiter, pub.stats);
// Public support directory: verified organisations only. /map is registered before /:id.
publicRoutes.get('/directory/organizations', trackingLimiter, pub.directoryList);
publicRoutes.get('/directory/organizations/map', trackingLimiter, pub.directoryMap);
publicRoutes.get('/directory/organizations/:id', trackingLimiter, pub.directoryOrganisation);
// Find Support: GET only, no authentication. Searching never creates a report, request or referral.
// /categories is registered before /:id.
publicRoutes.get('/public/services', publicSearchLimiter, pub.searchServices);
publicRoutes.get('/public/services/categories', publicSearchLimiter, pub.serviceCategories);
publicRoutes.get('/public/services/:id', publicSearchLimiter, pub.getService);
publicRoutes.get('/public/organizations/:id', publicSearchLimiter, pub.publicOrganisation);
publicRoutes.get('/public/locations/districts', publicSearchLimiter, pub.districts);
// Contact details for the organisations matching a search, sent only with consent. Not a report.
publicRoutes.post('/public/enquiries', enquiryLimiter, pub.enquiry);
// Membership application to a verified CBO. A membership record only: no account is created.
publicRoutes.post('/public/organizations/:id/membership-applications', enquiryLimiter, ops.applyForMembership);
// A few verified national figures for the first page. Full statistics, trends and impact are CBO-only (see /cbo/statistics).
publicRoutes.get('/public/statistics/highlights', publicSearchLimiter, pub.statisticHighlights);

// ---------- Authentication ----------
const authRoutes = Router();
authRoutes.post('/register', registrationLimiter, auth.register);
authRoutes.post('/login', authLimiter, auth.login);
authRoutes.post('/refresh', authLimiter, auth.refresh);
authRoutes.post('/logout', auth.logout);
authRoutes.post('/logout-all', authenticate, auth.logoutAll);
authRoutes.get('/me', authenticate, auth.me);
authRoutes.patch('/me', authenticate, auth.updateMe);
authRoutes.post('/change-password', authLimiter, authenticate, auth.changePassword);
// Single-use invitations to join an organisation. The invitee sets their own password.
authRoutes.get('/invitations/:token', authLimiter, ops.describeInvitation);
authRoutes.post('/invitations/:token/accept', authLimiter, ops.acceptInvitation);

// ---------- Administrator ----------
const adminRoutes = Router();
adminRoutes.use(authenticate, requireRole('ADMIN'));
adminRoutes.get('/dashboard', admin.dashboard);
adminRoutes.get('/analytics', admin.platformAnalytics);
adminRoutes.get('/service-categories', admin.serviceCategories);
adminRoutes.get('/reports', admin.listReports);
adminRoutes.get('/reports/:id', admin.getReport);
adminRoutes.patch('/reports/:id/review', admin.reviewReport);
adminRoutes.patch('/reports/:id/assign', admin.assignReport);
// Administrators verify reports; CBOs never do.
adminRoutes.patch('/reports/:id/verify', ops.adminVerifyReport);
adminRoutes.get('/compliance-reports', ops.adminListCompliance);
adminRoutes.get('/compliance-reports/:id', ops.adminGetCompliance);
adminRoutes.patch('/compliance-reports/:id/review', ops.adminReviewCompliance);
adminRoutes.get('/organizations', admin.listOrganizations);
adminRoutes.get('/organizations/:id', admin.getOrganization);
adminRoutes.patch('/organizations/:id/verify', admin.verifyOrganization);
adminRoutes.post('/organizations/:id/verification/checks', verification.authority);
adminRoutes.get('/organizations/:id/verification/history', verification.history);
adminRoutes.get('/organizations/:id/trust', trust.records);
adminRoutes.post('/organizations/:id/operational-checks', trust.recordOperational);
adminRoutes.post('/organizations/:id/representatives', trust.recordRepresentative);
adminRoutes.get('/fraud/alerts', trust.listAlerts);
adminRoutes.patch('/fraud/alerts/:id', trust.decideAlert);
adminRoutes.get('/fraud/complaints', trust.listComplaints);
adminRoutes.get('/fraud/complaints/:id', trust.getComplaint);
adminRoutes.patch('/fraud/complaints/:id', trust.decideComplaint);
adminRoutes.get('/support-requests', admin.listSupportRequests);
adminRoutes.get('/support-requests/:id', admin.getSupportRequest);
adminRoutes.get('/support-requests/:id/alternative-ngos', admin.alternativeNgos);
adminRoutes.patch('/support-requests/:id/escalate', admin.escalate);
adminRoutes.get('/unresolved-requests', admin.unresolvedRequests);
adminRoutes.get('/referrals', admin.listReferrals);
adminRoutes.get('/users', admin.listUsers);
adminRoutes.post('/users', admin.createUser);
adminRoutes.patch('/users/:id', admin.updateUser);
adminRoutes.get('/settings', admin.getSettings);
adminRoutes.patch('/settings', admin.updateSettings);
adminRoutes.get('/audit-logs', admin.auditLogs);
// Counsellors' professional registrations, for verification. No case, session or note data.
adminRoutes.get('/counsellors', counselling.credentialQueue);
adminRoutes.patch('/counsellors/:id/credential', counselling.reviewCredential);
// National social statistics. Administrators only: organisations can never change them.
adminRoutes.get('/statistics', statistics.adminList);
adminRoutes.get('/statistics/sources', statistics.adminSources);
adminRoutes.post('/statistics', statistics.create);
adminRoutes.get('/statistics/ingestion/sources', ingestion.listSources);
adminRoutes.post('/statistics/ingestion/sources', ingestion.saveSource);
adminRoutes.put('/statistics/ingestion/sources/:id', ingestion.saveSource);
adminRoutes.post('/statistics/ingestion/sources/:id/sync', ingestion.sync);
adminRoutes.get('/statistics/ingestion/jobs', ingestion.jobs);
adminRoutes.get('/statistics/ingestion/jobs/:id', ingestion.job);
adminRoutes.get('/statistics/ingestion/publications', ingestion.publications);
adminRoutes.get('/statistics/ingestion/candidates', ingestion.candidates);
adminRoutes.post('/statistics/ingestion/candidates/:id/reject', ingestion.rejectCandidate);
adminRoutes.get('/statistics/:id', statistics.adminGet);
adminRoutes.patch('/statistics/:id', statistics.update);
adminRoutes.patch('/statistics/:id/review', statistics.review);
adminRoutes.post('/statistics/:id/archive', statistics.archive);
adminRoutes.get('/intelligence', intelligence.adminStatus);

// ---------- CBO ----------
// Every CBO user may read the organisation's cases; changes need the permission named on the route.
const cboRoutes = Router();
cboRoutes.use(authenticate, requireRole('CBO'), requireVerifiedOrg);
const cases = requirePermission('CASES_MANAGE');
cboRoutes.get('/dashboard', cbo.dashboard);
cboRoutes.get('/analytics', cbo.cboAnalytics);
// Assigned reports: read-only. Reports are verified by administrators; there is no CBO verification route.
cboRoutes.get('/reports', cbo.listReports);
cboRoutes.get('/reports/:id', cbo.getReport);
cboRoutes.post('/reports/:id/accept', cases, cbo.acceptReport);
// Support requests and multi-NGO dispatch
cboRoutes.post('/support-requests', cases, cbo.createSupportRequest);
cboRoutes.get('/support-requests', cbo.listSupportRequests);
cboRoutes.get('/support-requests/:id', cbo.getSupportRequest);
cboRoutes.post('/support-requests/:id/referrals', cases, cbo.dispatchReferrals);
cboRoutes.get('/support-requests/:id/referrals', cbo.listReferrals);
cboRoutes.post('/support-requests/:id/outcomes', cases, ops.recordOutcome);
cboRoutes.post('/support-requests/:id/escalation-notes', cases, ops.addEscalationNote);
cboRoutes.get('/support-requests/:id/assistant', intelligence.assistant);
cboRoutes.get('/support-requests/:id/memory', intelligence.memory);
cboRoutes.post('/support-requests/:id/summary', cases, intelligence.summarise);
cboRoutes.get('/support-requests/:id/recommendations', intelligence.recommendationHistory);
cboRoutes.post('/support-requests/:id/recommendations', cases, intelligence.recommend);
cboRoutes.get('/support-requests/:id/impact', intelligence.requestImpact);
cboRoutes.patch('/recommendations/:id', cases, intelligence.reviewRecommendation);
cboRoutes.patch('/case-summaries/:id', cases, intelligence.correctSummary);
cboRoutes.get('/service-gaps', intelligence.gaps);
cboRoutes.get('/demand-forecast', intelligence.forecast);
cboRoutes.get('/automation-tasks', intelligence.tasks);
cboRoutes.patch('/automation-tasks/:id', cases, intelligence.updateTask);
// Referral tracking: the CBO follows NGO decisions and may withdraw an unanswered referral; it never changes a decision.
cboRoutes.get('/direct-referrals/providers', cases, directReferrals.providers);
cboRoutes.get('/direct-referrals', directReferrals.list);
cboRoutes.post('/direct-referrals', cases, directReferrals.create);
cboRoutes.get('/direct-referrals/:id', directReferrals.get);
cboRoutes.post('/direct-referrals/:id/follow-ups', cases, directReferrals.followUp);
cboRoutes.get('/referrals', ops.listReferrals);
cboRoutes.get('/referrals/:id', ops.getReferral);
cboRoutes.patch('/referrals/:id/information-reply', cases, cbo.replyToInformationRequest);
cboRoutes.patch('/referrals/:id/cancel', cases, ops.cancelReferral);
// Interventions: read-only, plus asking the organisation for an update.
cboRoutes.get('/interventions', cbo.interventions);
cboRoutes.get('/interventions/:id', ops.getIntervention);
cboRoutes.post('/interventions/:id/update-requests', cases, ops.requestInterventionUpdate);
// Outcomes and "no request left behind"
cboRoutes.get('/outcomes', ops.listOutcomes);
cboRoutes.get('/outcomes/:id', ops.getOutcome);
cboRoutes.get('/escalations', ops.listEscalations);
// Verified NGOs and rehabilitation centres
cboRoutes.get('/ngos', cbo.ngoDirectory);
cboRoutes.get('/ngos/eligible', cbo.eligibleNgos);
cboRoutes.get('/ngos/:id', cbo.getNgo);
// Community intelligence (CBO only). /overview and /impact are registered before /:id.
cboRoutes.get('/statistics', ops.statisticsList);
cboRoutes.get('/statistics/overview', ops.statisticsOverview);
cboRoutes.get('/statistics/impact', ops.platformImpact);
cboRoutes.get('/statistics/:id', ops.statisticGet);
cboRoutes.get('/needs-assessments', ops.listAssessments);
cboRoutes.post('/needs-assessments', requirePermission('NEEDS_MANAGE'), ops.createAssessment);
cboRoutes.get('/needs-assessments/:id', ops.getAssessment);
cboRoutes.patch('/needs-assessments/:id', requirePermission('NEEDS_MANAGE'), ops.updateAssessment);
cboRoutes.post('/needs-assessments/:id/archive', requirePermission('NEEDS_MANAGE'), ops.archiveAssessment);
cboRoutes.get('/community-trends', ops.trends);
// Membership: personal data, so even reading needs MEMBERSHIP_VIEW.
cboRoutes.get('/membership', requirePermission('MEMBERSHIP_VIEW'), ops.listMembership);
cboRoutes.post('/membership', requirePermission('MEMBERSHIP_MANAGE'), ops.recordMembership);
cboRoutes.get('/membership/:id', requirePermission('MEMBERSHIP_VIEW'), ops.getMembership);
cboRoutes.patch('/membership/:id', requirePermission('MEMBERSHIP_VIEW', 'MEMBERSHIP_MANAGE'), ops.decideMembership);
// Organisation users
const users = requirePermission('USERS_MANAGE');
cboRoutes.get('/staff', users, ops.listStaff);
cboRoutes.post('/staff/invitations', users, ops.invite);
cboRoutes.delete('/staff/invitations/:id', users, ops.revokeInvitation);
cboRoutes.get('/staff/:id', users, ops.getStaff);
cboRoutes.patch('/staff/:id', users, ops.updateStaff);
// Organisation profile sections (basic details stay on /organizations/me)
cboRoutes.patch('/profile', requirePermission('PROFILE_MANAGE'), ops.updateProfile);
// Reports and compliance: stored and tracked on Mirembe, never sent to government.
cboRoutes.get('/compliance', ops.listCompliance);
cboRoutes.get('/compliance/reminders', ops.complianceReminders);
cboRoutes.get('/compliance/:id', ops.getCompliance);
cboRoutes.post('/compliance', requirePermission('COMPLIANCE_MANAGE'), ops.createCompliance);
cboRoutes.patch('/compliance/:id', requirePermission('COMPLIANCE_MANAGE'), ops.updateCompliance);

// ---------- NGOs and rehabilitation centres ----------
// Both receive referrals and deliver support, so they share one set of handlers. Each router admits
// only its own role, and every handler is scoped to the caller's organisation.
function providerRoutes(role: 'NGO' | 'REHABILITATION_CENTRE') {
  const r = Router();
  r.use(authenticate, requireRole(role), requireVerifiedOrg);
  r.get('/dashboard', ngo.dashboard);
  r.get('/analytics', ngo.ngoAnalytics);
  r.get('/referrals', ngo.listReferrals);
  r.get('/referrals/:id', ngo.getReferral);
  r.patch('/referrals/:id/accept', ngo.accept);
  r.patch('/referrals/:id/decline', ngo.decline);
  r.patch('/referrals/:id/request-information', ngo.requestInformation);
  r.post('/referrals/:id/interventions', ngo.createIntervention);
  r.get('/interventions', ngo.listInterventions);
  r.get('/interventions/:id', ngo.getIntervention);
  r.patch('/interventions/:id', ngo.updateIntervention);
  return r;
}
const ngoRoutes = providerRoutes('NGO');
const rehabilitationRoutes = providerRoutes('REHABILITATION_CENTRE');
// Counselling: rehabilitation centres only. Every handler is scoped to the caller's centre.
rehabilitationRoutes.get('/counsellors', counselling.listCounsellors);
rehabilitationRoutes.post('/counsellors', counselling.createCounsellor);
rehabilitationRoutes.get('/counsellors/:id', counselling.getCounsellor);
rehabilitationRoutes.patch('/counsellors/:id', counselling.updateCounsellor);
rehabilitationRoutes.get('/counselling/cases', counselling.listCases);
rehabilitationRoutes.get('/counselling/cases/:id', counselling.getCase);
rehabilitationRoutes.get('/counselling/sessions', counselling.listSessions);
rehabilitationRoutes.patch('/counselling/cases/:id/counsellor', counselling.assignCounsellor);
rehabilitationRoutes.post('/counselling/cases/:id/sessions', counselling.createSession);
rehabilitationRoutes.patch('/counselling/sessions/:id', counselling.updateSession);
rehabilitationRoutes.get('/counselling/sessions/:id/notes', counselling.listNotes);
rehabilitationRoutes.post('/counselling/sessions/:id/notes', counselling.addNote);

// ---------- Organisations, services, notifications (any signed-in user) ----------
const orgRoutes = Router();
orgRoutes.use(authenticate);
orgRoutes.get('/me', requireRole(...ORG_ROLES), org.getMine);
orgRoutes.patch('/me', requireRole(...ORG_ROLES), requireCboPermission('PROFILE_MANAGE'), org.updateMine);
orgRoutes.post('/me/translations', requireRole(...ORG_ROLES), requireVerifiedOrg, requireCboPermission('PROFILE_MANAGE'), org.saveTranslation);
// Verification: available while the organisation is pending, under review or rejected.
orgRoutes.get('/me/capacity-history', requireRole(...ORG_ROLES), requireVerifiedOrg, org.ownCapacityHistory);
orgRoutes.get('/me/verification', requireRole(...ORG_ROLES), org.getVerification);
orgRoutes.patch('/me/verification/registration', requireRole(...ORG_ROLES), requireCboPermission('PROFILE_MANAGE'), verification.revise);
orgRoutes.post('/me/verification/ursb-lookup', requireRole('NGO'), registrationLimiter, verification.requestUrsb);
orgRoutes.post('/me/verification/ursb-confirmation', requireRole('NGO'), verification.confirmUrsb);
orgRoutes.post('/me/verification/uploads', requireRole(...ORG_ROLES), requireCboPermission('PROFILE_MANAGE'),
  express.raw({ type: () => true, limit: env.UPLOAD_MAX_BYTES }), verification.upload);
orgRoutes.post('/me/verification/documents', requireRole(...ORG_ROLES), requireCboPermission('PROFILE_MANAGE'), org.addDocument);
orgRoutes.delete('/me/verification/documents/:id', requireRole(...ORG_ROLES), requireCboPermission('PROFILE_MANAGE'), org.removeDocument);
orgRoutes.post('/me/verification/resubmit', requireRole(...ORG_ROLES), requireCboPermission('PROFILE_MANAGE'), org.resubmit);
// Find Support enquiries addressed to the caller's own organisation.
orgRoutes.get('/me/enquiries', requireRole(...ORG_ROLES), requireVerifiedOrg, org.listEnquiries);
orgRoutes.patch('/me/enquiries/:id', requireRole(...ORG_ROLES), requireVerifiedOrg, org.updateEnquiry);
orgRoutes.get('/', org.list);
orgRoutes.get('/:id', org.getOne);

const serviceRoutes = Router();
serviceRoutes.use(authenticate);
serviceRoutes.get('/', org.listServices);
serviceRoutes.post('/', requireRole(...ORG_ROLES), requireCboPermission('SERVICES_MANAGE'), org.createService);
serviceRoutes.get('/:id/capacity-history', requireRole(...ORG_ROLES), requireVerifiedOrg, org.serviceCapacityHistory);
serviceRoutes.patch('/:id', requireRole(...ORG_ROLES), requireCboPermission('SERVICES_MANAGE'), org.updateService);
serviceRoutes.delete('/:id', requireRole(...ORG_ROLES), requireCboPermission('SERVICES_MANAGE'), org.deleteService);

const notificationRoutes = Router();
notificationRoutes.use(authenticate);
notificationRoutes.get('/', org.listNotifications);
notificationRoutes.patch('/read-all', org.readAllNotifications);
notificationRoutes.patch('/:id/read', org.readNotification);

// ---------- Documents (private disk storage) ----------
// Upload: the raw file is the request body (no multipart), at most UPLOAD_MAX_BYTES; its type is checked from its bytes.
const fileRoutes = Router();
fileRoutes.use(authenticate);
fileRoutes.post('/', requireRole(...ORG_ROLES), requireVerifiedOrg, express.raw({ type: () => true, limit: env.UPLOAD_MAX_BYTES }), ops.upload);
fileRoutes.get('/', requireRole(...ORG_ROLES), requireVerifiedOrg, ops.listFiles);
fileRoutes.get('/:id', ops.download);
fileRoutes.delete('/:id', requireRole(...ORG_ROLES), requireVerifiedOrg, requireCboPermission('PROFILE_MANAGE'), ops.removeFile);

export const apiRouter = Router();
apiRouter.use('/', publicRoutes);
apiRouter.use('/auth', authRoutes);
apiRouter.use('/admin', adminRoutes);
apiRouter.use('/cbo', cboRoutes);
apiRouter.use('/ngo', ngoRoutes);
apiRouter.use('/rehabilitation', rehabilitationRoutes);
apiRouter.use('/organizations', orgRoutes);
apiRouter.use('/services', serviceRoutes);
apiRouter.use('/notifications', notificationRoutes);
apiRouter.use('/files', fileRoutes);
