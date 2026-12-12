import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, useLocation, useParams, type Params, type RouteObject } from 'react-router-dom';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { DashboardLayout, type RouteHandle } from '@/components/layout/DashboardLayout';
import { FullPageLoader } from '@/components/common/FullPageLoader';
import { NotFoundPage } from '@/pages/system/NotFoundPage';
import { GuestOnly } from './ProtectedRoute';
import { RoleBasedRoute } from './RoleBasedRoute';
import type { Role } from '@/types/api';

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
const cboCoordination = () => import('@/pages/cbo/CboCoordinationPages');
const cboOutcomes = () => import('@/pages/cbo/CboOutcomePages');
const providerPages = () => import('@/pages/provider/ProviderPages');
const counsellingPages = () => import('@/pages/provider/CounsellingPages');
const adminMonitoring = () => import('@/pages/admin/AdminMonitoringPages');
const workspacePages = () => import('@/pages/shared/WorkspacePages');
const shared = () => import('@/pages/shared/SharedPages');
const verification = () => import('@/pages/shared/VerificationPage');
const enquiries = () => import('@/pages/shared/EnquiriesPage');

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
      { path: 'report', element: <Fallback>{page(() => import('@/pages/public/SubmitReportPage'), 'SubmitReportPage')}</Fallback> },
      { path: 'find-support/map', element: <Fallback>{page(() => import('@/pages/public/FindSupportMapPage'), 'FindSupportMapPage')}</Fallback> },
      { path: 'find-support', element: <Fallback>{page(directoryPages, 'FindSupportPage')}</Fallback> },
      { path: 'organisations/:id', element: <Fallback>{page(directoryPages, 'PublicOrganisationPage')}</Fallback> },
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
    r('counsellor-credentials', 'Counsellor credentials', page(adminMonitoring, 'AdminCounsellorCredentialsPage')),
    r('service-categories', 'Service categories', page(adminOrgs, 'AdminServiceCategoriesPage')),
    r('analytics', 'Analytics and reports', page(adminPlatform, 'AdminAnalyticsPage')),
    r('audit-logs', 'Audit logs', page(adminPlatform, 'AdminActivityPage')),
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
    r('assigned-reports', 'Assigned reports', page(cboCases, 'CboReportsPage'), [r(':id', 'Report', page(cboCases, 'CboReportDetailPage'))]),
    r('case-verification', 'Case verification', page(cboCases, 'CboCaseVerificationPage')),
    r('verified-cases', 'Verified cases', page(cboOutcomes, 'CboVerifiedCasesPage')),
    r('create-support-request', 'Create support request', page(cboRequests, 'CboNewSupportRequestPage')),
    r('support-requests', 'All support requests', page(cboRequests, 'CboSupportRequestsPage'), [r(':id', 'Request', page(cboRequests, 'CboSupportRequestPage'))]),
    r('ngo-directory', 'NGO directory', page(cboCoordination, 'CboNgoDirectoryPage')),
    r('referral-tracking', 'Referral tracking', page(cboCoordination, 'CboReferralTrackingPage'), [r('new', 'Eligible NGO search', page(cboCoordination, 'CboReferralWizardPage'))]),
    r('interventions', 'Intervention tracking', page(cboCoordination, 'CboInterventionsPage')),
    r('case-outcomes', 'Case outcomes', page(cboOutcomes, 'CboCaseOutcomesPage')),
    r('escalations', 'Escalations', page(cboOutcomes, 'CboEscalationsPage')),
    r('enquiries', 'Public enquiries', page(enquiries, 'EnquiriesPage')),
    r('reports', 'Reports', page(shared, 'CboAnalyticsPage')),
    r('services', 'My services', page(workspacePages, 'ServiceManagementPage')),
    r('profile', 'Organisation profile', page(shared, 'OrganizationProfilePage')),
    r('verification', 'Verification', page(verification, 'VerificationPage')),
    r('notifications', 'Notifications', page(workspacePages, 'NotificationsPage')),
    r('settings', 'Settings', page(workspacePages, 'AccountSettingsPage')),
    moved('reports/:id', (p) => `/cbo/assigned-reports/${p.id}`),
    moved('support-requests/new', (_p, search) => `/cbo/create-support-request${search}`),
    moved('referrals', '/cbo/referral-tracking'),
    moved('referrals/new', (_p, search) => `/cbo/referral-tracking/new${search}`),
    moved('ngos', '/cbo/ngo-directory'),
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
