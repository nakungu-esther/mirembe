import { Router } from 'express';
import { authenticate, requireRole, requireVerifiedOrg } from '../middleware/auth.js';
import { authLimiter, enquiryLimiter, publicSearchLimiter, registrationLimiter, reportSubmissionLimiter, trackingLimiter } from '../middleware/rateLimit.js';
import * as pub from '../controllers/public.controller.js';
import * as auth from '../controllers/auth.controller.js';
import * as admin from '../controllers/admin.controller.js';
import * as cbo from '../controllers/cbo.controller.js';
import * as ngo from '../controllers/ngo.controller.js';
import * as org from '../controllers/organization.controller.js';
import * as counselling from '../controllers/counselling.controller.js';

// ---------- Public (no account) ----------
/** Roles that belong to an organisation. */
const ORG_ROLES = ['CBO', 'NGO', 'REHABILITATION_CENTRE'] as const;

const publicRoutes = Router();
publicRoutes.post('/reports', reportSubmissionLimiter, pub.submitReport);
publicRoutes.get('/reports/track/:referenceNumber', trackingLimiter, pub.trackReport);
publicRoutes.post('/organizations/register', registrationLimiter, pub.registerOrganization);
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
adminRoutes.get('/organizations', admin.listOrganizations);
adminRoutes.get('/organizations/:id', admin.getOrganization);
adminRoutes.patch('/organizations/:id/verify', admin.verifyOrganization);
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

// ---------- CBO ----------
const cboRoutes = Router();
cboRoutes.use(authenticate, requireRole('CBO'), requireVerifiedOrg);
cboRoutes.get('/dashboard', cbo.dashboard);
cboRoutes.get('/analytics', cbo.cboAnalytics);
cboRoutes.get('/interventions', cbo.interventions);
cboRoutes.get('/reports', cbo.listReports);
cboRoutes.get('/reports/:id', cbo.getReport);
cboRoutes.patch('/reports/:id', cbo.editReport);
cboRoutes.patch('/reports/:id/visibility', cbo.updateReportVisibility);
cboRoutes.post('/reports/:id/verify', cbo.verifyCase);
cboRoutes.post('/support-requests', cbo.createSupportRequest);
cboRoutes.get('/support-requests', cbo.listSupportRequests);
cboRoutes.get('/support-requests/:id', cbo.getSupportRequest);
cboRoutes.post('/support-requests/:id/referrals', cbo.dispatchReferrals);
cboRoutes.get('/support-requests/:id/referrals', cbo.listReferrals);
cboRoutes.patch('/support-requests/:id/outcome', cbo.confirmOutcome);
cboRoutes.patch('/referrals/:id/information-reply', cbo.replyToInformationRequest);
cboRoutes.get('/ngos', cbo.ngoDirectory);
cboRoutes.get('/ngos/eligible', cbo.eligibleNgos);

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
orgRoutes.patch('/me', requireRole(...ORG_ROLES), org.updateMine);
// Verification: available while the organisation is pending, under review or rejected.
orgRoutes.get('/me/verification', requireRole(...ORG_ROLES), org.getVerification);
orgRoutes.post('/me/verification/documents', requireRole(...ORG_ROLES), org.addDocument);
orgRoutes.delete('/me/verification/documents/:id', requireRole(...ORG_ROLES), org.removeDocument);
orgRoutes.post('/me/verification/resubmit', requireRole(...ORG_ROLES), org.resubmit);
// Find Support enquiries addressed to the caller's own organisation.
orgRoutes.get('/me/enquiries', requireRole(...ORG_ROLES), requireVerifiedOrg, org.listEnquiries);
orgRoutes.patch('/me/enquiries/:id', requireRole(...ORG_ROLES), requireVerifiedOrg, org.updateEnquiry);
orgRoutes.get('/', org.list);
orgRoutes.get('/:id', org.getOne);

const serviceRoutes = Router();
serviceRoutes.use(authenticate);
serviceRoutes.get('/', org.listServices);
serviceRoutes.post('/', requireRole(...ORG_ROLES), org.createService);
serviceRoutes.patch('/:id', requireRole(...ORG_ROLES), org.updateService);
serviceRoutes.delete('/:id', requireRole(...ORG_ROLES), org.deleteService);

const notificationRoutes = Router();
notificationRoutes.use(authenticate);
notificationRoutes.get('/', org.listNotifications);
notificationRoutes.patch('/read-all', org.readAllNotifications);
notificationRoutes.patch('/:id/read', org.readNotification);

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
