import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, useLocation, useParams, type Params, type RouteObject } from 'react-router-dom';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { DashboardLayout, type RouteHandle } from '@/components/layout/DashboardLayout';
import { FullPageLoader } from '@/components/common/FullPageLoader';
import { NotFoundPage } from '@/pages/system/NotFoundPage';
import { GuestOnly } from './ProtectedRoute';
import { RoleBasedRoute } from './RoleBasedRoute';
import type { Role } from '@/types/api';
import type { CboPermission } from '@/types/cbo';
import { RequirePermission } from '@/components/cbo/CboParts';

/** Lazy-loads a named export so each area ships as its own chunk. */
function page<M extends Record<string, unknown>>(load: () => Promise<M>, name: keyof M & string) {
  const C = lazy(async () => ({ default: (await load())[name] as ComponentType }));
  return <C />;
}

const publicPages = () => import('@/pages/public/InfoPages');
const directoryPages = () => import('@/pages/public/FindSupportPage');
const adminReports = () => import('@/pages/admin/AdminReportsPages');
const adminRequests = () => import('@/pages/admin/AdminRequestsPages');
const adminOrgs = () => import('@/pages/admin/AdminOrganizationsPages');
const adminPlatform = () => import('@/pages/admin/AdminPlatformPages');
const cboCases = () => import('@/pages/cbo/CboCasesPages');
const cboRequests = () => import('@/pages/cbo/CboRequestsPages');
const directReferralPages = () => import('@/pages/cbo/CboDirectReferralPages');
const cboCoordination = () => import('@/pages/cbo/CboCoordinationPages');
const cboOutcomes = () => import('@/pages/cbo/CboOutcomePages');
const cboStatistics = () => import('@/pages/cbo/CboStatisticsPage');
const cboCommunity = () => import('@/pages/cbo/CboCommunityPages');
const cboOrganisation = () => import('@/pages/cbo/CboOrganisationPages');
const cboCompliance = () => import('@/pages/cbo/CboCompliancePages');
const providerPages = () => import('@/pages/provider/ProviderPages');
const counsellingPages = () => import('@/pages/provider/CounsellingPages');
const adminMonitoring = () => import('@/pages/admin/AdminMonitoringPages');
const statisticsIngestion = () => import('@/pages/admin/AdminStatisticsIngestionPage');
const adminStatistics = () => import('@/pages/admin/AdminStatisticsPages');
const adminCompliance = () => import('@/pages/admin/AdminCompliancePages');
const workspacePages = () => import('@/pages/shared/WorkspacePages');
const shared = () => import('@/pages/shared/SharedPages');
const verification = () => import('@/pages/shared/VerificationPage');
const enquiries = () => import('@/pages/shared/EnquiriesPage');

/** A CBO page that needs a permission; colleagues without it see an explanation. The API checks too. */
const can = (permission: CboPermission, element: ReactNode) => <RequirePermission permission={permission}>{element}</RequirePermission>;

const Fallback = ({ children }: { children: ReactNode }) => <Suspense fallback={<FullPageLoader />}>{children}</Suspense>;

const r = (path: string, crumb: string, element: ReactNode, children?: RouteObject[]): RouteObject =>
  children ? { path, handle: { crumb } satisfies RouteHandle, children: [{ index: true, element }, ...children] } : { path, handle: { crumb } satisfies RouteHandle, element };

/** A page that has moved: keeps old links (e.g. in earlier notifications) working. */
function Moved({ to }: { to: string | ((params: Params, search: string) => string) }) {
  const params = useParams();
  const { search } = useLocation();
  return <Navigate to={typeof to === 'string' ? `${to}${search}` : to(params, search)} replace />;
}
const moved = (path: string, to: string | ((params: Params, search: string) => string)): RouteObject => ({ path, element: <Moved to={to} /> });

/** /admin, /cbo, /ngo and /rehabilitation: signed-in users of that role only. "/role" itself opens "/role/dashboard". */
const workspace = (role: Role, base: string, children: RouteObject[], overview: ReactNode): RouteObject => ({
  path: base,
  element: <RoleBasedRoute role={role}><DashboardLayout /></RoleBasedRoute>,
  handle: { crumb: 'Dashboard' } satisfies RouteHandle,
  children: [{ index: true, element: <Navigate to={`${base}/dashboard`} replace /> }, { path: 'dashboard', element: overview }, ...children],
});

const routes: RouteObject[] = [
  {
    element: <PublicLayout />,
    children: [
      { index: true, element: <Fallback>{page(() => import('@/pages/public/LandingPage'), 'LandingPage')}</Fallback> },
      { path: 'about', element: <Fallback>{page(publicPages, 'AboutPage')}</Fallback> },
      { path: 'how-it-works', element: <Fallback>{page(publicPages, 'HowItWorksPage')}</Fallback> },
      { path: 'categories', element: <Fallback>{page(publicPages, 'CategoriesPage')}</Fallback> },
      { path: 'contact', element: <Fallback>{page(publicPages, 'ContactPage')}</Fallback> },
      { path: 'report-concern', element: <Fallback>{page(() => import('@/pages/public/ReportConcernPage'), 'ReportConcernPage')}</Fallback> },
      { path: 'report', element: <Fallback>{page(() => import('@/pages/public/SubmitReportPage'), 'SubmitReportPage')}</Fallback> },
      { path: 'find-support/map', element: <Fallback>{page(() => import('@/pages/public/FindSupportMapPage'), 'FindSupportMapPage')}</Fallback> },
      { path: 'find-support', element: <Fallback>{page(directoryPages, 'FindSupportPage')}</Fallback> },
      { path: 'organisations/:id', element: <Fallback>{page(directoryPages, 'PublicOrganisationPage')}</Fallback> },
      { path: 'organisations/:id/membership', element: <Fallback>{page(() => import('@/pages/public/MembershipApplicationPage'), 'MembershipApplicationPage')}</Fallback> },
      { path: 'invite/:token', element: <Fallback>{page(() => import('@/pages/public/AcceptInvitationPage'), 'AcceptInvitationPage')}</Fallback> },
      { path: 'track', element: <Fallback>{page(() => import('@/pages/public/TrackReportPage'), 'TrackReportPage')}</Fallback> },
    ],
  },
  { path: '/login', element: <GuestOnly><Fallback>{page(() => import('@/pages/auth/Login'), 'LoginPage')}</Fallback></GuestOnly> },
  { path: '/register', element: <GuestOnly><Fallback>{page(() => import('@/pages/auth/Register'), 'RegisterPage')}</Fallback></GuestOnly> },

  workspace('ADMIN', '/admin', [
    r('reports', 'Public reports', page(adminReports, 'AdminReportsPage'), [r(':id', 'Report', page(adminReports, 'AdminReportDetailPage'))]),
    r('assign-reports', 'Report triage', page(adminReports, 'AdminAssignQueuePage')),
    r('support-requests', 'Support requests', page(adminRequests, 'AdminSupportRequestsPage'), [r(':id', 'Support request', page(adminRequests, 'AdminSupportRequestPage'))]),
    r('referral-monitoring', 'Referral monitoring', page(adminMonitoring, 'AdminReferralMonitoringPage')),
    r('escalations', 'Escalations', page(adminRequests, 'AdminEscalationsPage')),
    r('unresolved', 'Unresolved requests', page(adminRequests, 'AdminUnresolvedPage')),
    r('organisations', 'Organisations', page(adminOrgs, 'AdminAllOrganisationsPage'), [r(':id', 'Organisation', page(adminOrgs, 'AdminOrganizationDetailPage'))]),
    r('cbo-management', 'CBO management', page(adminOrgs, 'AdminCboDirectoryPage')),
    r('ngo-management', 'NGO management', page(adminOrgs, 'AdminNgoDirectoryPage')),
    r('rehabilitation-centres', 'Rehabilitation centre management', page(adminOrgs, 'AdminRehabilitationCentresPage')),
    r('verification-monitoring', 'Verification monitoring', page(adminOrgs, 'AdminVerificationPage')),
    r('fraud-monitoring', 'Fraud monitoring', page(() => import('@/pages/admin/AdminFraudPage'), 'AdminFraudPage'), [r(':id', 'Complaint', page(() => import('@/pages/admin/AdminFraudPage'), 'AdminFraudComplaintPage'))]),
    r('counsellor-credentials', 'Counsellor credentials', page(adminMonitoring, 'AdminCounsellorCredentialsPage')),
    r('service-categories', 'Service categories', page(adminOrgs, 'AdminServiceCategoriesPage')),
    r('analytics', 'Analytics and reports', page(adminPlatform, 'AdminAnalyticsPage')),
    r('statistics', 'Social statistics', page(adminStatistics, 'AdminStatisticsPage'), [r('ingestion', 'Statistics ingestion', page(statisticsIngestion, 'AdminStatisticsIngestionPage')), r(':id', 'Statistic', page(adminStatistics, 'AdminStatisticDetailPage'))]),
    r('compliance', 'CBO compliance', page(adminCompliance, 'AdminComplianceReportsPage'), [r(':id', 'Report', page(adminCompliance, 'AdminComplianceReportPage'))]),
    r('audit-logs', 'Audit logs', page(adminPlatform, 'AdminActivityPage')),
    r('intelligence', 'AI activity', page(() => import('@/pages/admin/AdminIntelligencePage'), 'AdminIntelligencePage')),
    r('users', 'Users', page(adminPlatform, 'AdminUsersPage')),
    r('notifications', 'Notifications', page(workspacePages, 'NotificationsPage')),
    r('settings', 'Platform settings', page(adminPlatform, 'AdminSettingsPage')),
    r('profile', 'My profile', page(workspacePages, 'MyProfilePage')),
    // Earlier addresses, still used by links in older notifications.
    moved('assign', '/admin/assign-reports'),
    moved('referrals', '/admin/support-requests'),
    moved('cbos', '/admin/cbo-management'),
    moved('ngos', '/admin/ngo-management'),
    moved('verification', '/admin/verification-monitoring'),
    moved('activity', '/admin/audit-logs'),
    moved('organizations/:id', (p) => `/admin/organisations/${p.id}`),
  ], page(adminPlatform, 'AdminOverviewPage')),

  workspace('CBO', '/cbo', [
    // Community case management
    r('assigned-reports', 'Assigned reports', page(cboCases, 'CboReportsPage'), [r(':id', 'Report', page(cboCases, 'CboReportDetailPage'))]),
    r('create-support-request', 'Create support request', can('CASES_MANAGE', page(cboRequests, 'CboNewSupportRequestPage'))),
    r('support-requests', 'Support requests', page(cboRequests, 'CboSupportRequestsPage'), [r(':id', 'Support request details', page(cboRequests, 'CboSupportRequestPage'))]),
    r('ngo-directory', 'NGO directory', page(cboCoordination, 'CboNgoDirectoryPage'), [r(':id', 'Organisation', page(cboCoordination, 'CboNgoDetailPage'))]),
    r('create-direct-referral', 'Create direct referral', can('CASES_MANAGE', page(directReferralPages, 'CboCreateDirectReferralPage'))),
    r('direct-referrals', 'Direct referrals', page(directReferralPages, 'CboDirectReferralsPage'), [
      r(':id', 'Referral details', page(directReferralPages, 'CboDirectReferralDetailPage')),
    ]),
    r('direct-referral-tracking', 'Referral tracking', page(directReferralPages, 'CboDirectReferralTrackingPage')),
    r('direct-referral-follow-ups', 'Referral follow-ups', page(directReferralPages, 'CboDirectReferralFollowUpsPage')),
    r('referral-tracking', 'Multi-NGO referral tracking', page(cboCoordination, 'CboReferralTrackingPage'), [
      r('new', 'Eligible NGO search', can('CASES_MANAGE', page(cboCoordination, 'CboReferralWizardPage'))),
      r(':id', 'Referral', page(cboCoordination, 'CboReferralDetailPage')),
    ]),
    r('interventions', 'Intervention tracking', page(cboCoordination, 'CboInterventionsPage'), [r(':id', 'Intervention', page(cboCoordination, 'CboInterventionDetailPage'))]),
    r('case-outcomes', 'Case outcomes', page(cboOutcomes, 'CboCaseOutcomesPage'), [r(':id', 'Outcome', page(cboOutcomes, 'CboCaseOutcomePage'))]),
    r('escalations', 'Escalations', page(cboOutcomes, 'CboEscalationsPage')),
    // Community intelligence (CBO only)
    r('community-needs', 'Community needs & statistics', page(cboStatistics, 'CboStatisticsPage')),
    r('needs-assessments', 'Local needs assessment', page(cboCommunity, 'CboNeedsAssessmentsPage'), [
      r('new', 'New assessment', can('NEEDS_MANAGE', page(cboCommunity, 'CboNeedsAssessmentFormPage'))),
      r(':id', 'Assessment', page(cboCommunity, 'CboNeedsAssessmentPage')),
      r(':id/edit', 'Edit', can('NEEDS_MANAGE', page(cboCommunity, 'CboNeedsAssessmentFormPage'))),
    ]),
    r('community-trends', 'Community trends', page(cboCommunity, 'CboCommunityTrendsPage')),
    // Organisation management
    r('services', 'My services', page(workspacePages, 'ServiceManagementPage'), [
      r('new', 'Add service', can('SERVICES_MANAGE', page(workspacePages, 'NewServicePage'))),
      r(':id', 'Service', page(cboOrganisation, 'CboServiceDetailPage')),
    ]),
    r('membership', 'Membership', can('MEMBERSHIP_VIEW', page(cboOrganisation, 'CboMembershipListPage')), [
      r('pending', 'Pending', can('MEMBERSHIP_VIEW', page(cboOrganisation, 'CboPendingMembershipPage'))),
      r('approved', 'Approved', can('MEMBERSHIP_VIEW', page(cboOrganisation, 'CboApprovedMembershipPage'))),
      r('declined', 'Declined', can('MEMBERSHIP_VIEW', page(cboOrganisation, 'CboDeclinedMembershipPage'))),
      r('new', 'Record application', can('MEMBERSHIP_MANAGE', page(cboOrganisation, 'CboRecordMembershipPage'))),
      r(':id', 'Member', can('MEMBERSHIP_VIEW', page(cboOrganisation, 'CboMembershipDetailPage'))),
    ]),
    r('organisation-users', 'Organisation users', can('USERS_MANAGE', page(cboOrganisation, 'CboStaffPage')), [
      r('invite', 'Invite', can('USERS_MANAGE', page(cboOrganisation, 'CboInviteStaffPage'))),
      r(':id', 'User', can('USERS_MANAGE', page(cboOrganisation, 'CboStaffDetailPage'))),
    ]),
    r('profile', 'Organisation profile', page(shared, 'OrganizationProfilePage')),
    r('verification', 'Verification', page(verification, 'VerificationPage')),
    r('enquiries', 'Public enquiries', page(enquiries, 'EnquiriesPage')),
    // Reports and compliance
    r('compliance', 'Reports and compliance', page(cboCompliance, 'CboComplianceListPage'), [
      r('activity-reports', 'Activity reports', page(cboCompliance, 'CboActivityReportsPage')),
      r('financial-reports', 'Financial reports', page(cboCompliance, 'CboFinancialReportsPage')),
      r('work-plans', 'Work plans & budgets', page(cboCompliance, 'CboWorkPlansPage')),
      r('annual-returns', 'Annual returns', page(cboCompliance, 'CboAnnualReturnsPage')),
      r('new', 'New report', can('COMPLIANCE_MANAGE', page(cboCompliance, 'CboComplianceFormPage'))),
      r(':id', 'Report', page(cboCompliance, 'CboComplianceDetailPage')),
      r(':id/edit', 'Edit', can('COMPLIANCE_MANAGE', page(cboCompliance, 'CboComplianceFormPage'))),
    ]),
    r('reports', 'Analytics', page(shared, 'CboAnalyticsPage')),
    // Communication and account
    r('notifications', 'Notifications', page(workspacePages, 'NotificationsPage')),
    r('settings', 'Settings', page(workspacePages, 'AccountSettingsPage')),
    r('my-profile', 'My profile', page(workspacePages, 'MyProfilePage')),
    // Pages that have moved or been retired: earlier links still land somewhere sensible.
    moved('case-verification', '/cbo/assigned-reports'),
    moved('verified-cases', '/cbo/assigned-reports?ready=true'),
    moved('statistics', '/cbo/community-needs'),
    moved('reports/:id', (p) => `/cbo/assigned-reports/${p.id}`),
    moved('support-requests/new', (_p, search) => `/cbo/create-support-request${search}`),
    moved('referrals', '/cbo/referral-tracking'),
    moved('referrals/new', (_p, search) => `/cbo/referral-tracking/new${search}`),
    moved('referrals/:id', (p) => `/cbo/referral-tracking/${p.id}`),
    moved('ngos', '/cbo/ngo-directory'),
    moved('ngos/:id', (p) => `/cbo/ngo-directory/${p.id}`),
    moved('analytics', '/cbo/reports'),
  ], page(cboCases, 'CboOverviewPage')),

  workspace('NGO', '/ngo', [
    r('incoming-referrals', 'Incoming referrals', page(providerPages, 'NgoIncomingReferralsPage'), [r(':id', 'Referral', page(providerPages, 'ProviderReferralDetailPage'))]),
    r('information-requests', 'Information requests', page(providerPages, 'NgoInformationRequestsPage')),
    r('accepted-referrals', 'Accepted referrals', page(providerPages, 'ProviderAcceptedReferralsPage')),
    r('declined-referrals', 'Declined referrals', page(providerPages, 'NgoDeclinedReferralsPage')),
    r('interventions', 'Interventions', page(providerPages, 'NgoInterventionsPage'), [r(':id', 'Intervention', page(providerPages, 'ProviderInterventionDetailPage'))]),
    r('completed-interventions', 'Completed interventions', page(providerPages, 'NgoCompletedInterventionsPage')),
    r('service-management', 'Service management', page(workspacePages, 'ServiceManagementPage')),
    r('capacity-management', 'Capacity management', page(workspacePages, 'CapacityPage')),
    r('enquiries', 'Public enquiries', page(enquiries, 'EnquiriesPage')),
    r('organisation-profile', 'Organisation profile', page(shared, 'OrganizationProfilePage')),
    r('verification', 'Verification', page(verification, 'VerificationPage')),
    r('reports', 'Reports', page(shared, 'ProviderReportsPage')),
    r('notifications', 'Notifications', page(workspacePages, 'NotificationsPage')),
    r('settings', 'Settings', page(workspacePages, 'AccountSettingsPage')),
    moved('referrals', '/ngo/incoming-referrals'),
    moved('referrals/accepted', '/ngo/accepted-referrals'),
    moved('referrals/information', '/ngo/information-requests'),
    moved('referrals/declined', '/ngo/declined-referrals'),
    moved('referrals/:id', (p) => `/ngo/incoming-referrals/${p.id}`),
    moved('interventions/completed', '/ngo/completed-interventions'),
    moved('services', '/ngo/service-management'),
    moved('profile', '/ngo/organisation-profile'),
  ], page(providerPages, 'ProviderDashboardPage')),

  workspace('REHABILITATION_CENTRE', '/rehabilitation', [
    r('referrals', 'Incoming referrals', page(providerPages, 'RehabReferralsPage'), [r(':id', 'Referral', page(providerPages, 'ProviderReferralDetailPage'))]),
    r('assessments', 'Assessments', page(providerPages, 'RehabAssessmentsPage')),
    r('accepted-referrals', 'Accepted referrals', page(providerPages, 'ProviderAcceptedReferralsPage')),
    r('recovery-programmes', 'Recovery programmes', page(providerPages, 'RehabProgrammesPage'), [r(':id', 'Programme', page(providerPages, 'ProviderInterventionDetailPage'))]),
    r('progress-tracking', 'Progress tracking', page(providerPages, 'RehabProgressTrackingPage')),
    r('completed-programmes', 'Completed programmes', page(providerPages, 'RehabCompletedProgrammesPage')),
    r('counsellors', 'Counsellor management', page(counsellingPages, 'CounsellorsPage')),
    r('counselling-services', 'Counselling services', page(counsellingPages, 'CounsellingCasesPage'), [r(':id', 'Case', page(counsellingPages, 'CounsellingCaseDetailPage'))]),
    r('counselling-sessions', 'Counselling sessions', page(counsellingPages, 'CounsellingSessionsPage')),
    r('service-management', 'Service management', page(workspacePages, 'ServiceManagementPage')),
    r('capacity', 'Capacity management', page(workspacePages, 'CapacityPage')),
    r('enquiries', 'Public enquiries', page(enquiries, 'EnquiriesPage')),
    r('organisation-profile', 'Organisation profile', page(shared, 'OrganizationProfilePage')),
    r('verification', 'Verification', page(verification, 'VerificationPage')),
    r('reports', 'Reports', page(shared, 'ProviderReportsPage')),
    r('notifications', 'Notifications', page(workspacePages, 'NotificationsPage')),
    r('settings', 'Settings', page(workspacePages, 'AccountSettingsPage')),
    // Links sent before recovery programmes had their own address.
    moved('interventions/:id', (p) => `/rehabilitation/recovery-programmes/${p.id}`),
  ], page(providerPages, 'ProviderDashboardPage')),

  { path: '*', element: <NotFoundPage /> },
];

// The component gallery is a development tool only; it is not part of production builds.
if (import.meta.env.DEV) {
  routes.splice(routes.length - 1, 0, { path: '/design-system', element: <Fallback>{page(() => import('@/pages/system/DesignSystemPage'), 'DesignSystemPage')}</Fallback> });
}

export const router = createBrowserRouter(routes);
