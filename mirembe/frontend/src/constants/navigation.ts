import {
  Activity, AlertTriangle, BarChart3, Bell, Building, Building2, CheckCircle2, ClipboardCheck, ClipboardList, FileBarChart, FileCheck2, FileSearch,
  Gauge, HandHeart, Inbox, LayoutDashboard, Layers, LifeBuoy, ListChecks, MessageCircleQuestion, Network, PlusCircle, ScrollText, Send, Settings,
  ShieldCheck, Shapes, Stethoscope, TrendingUp, UserCog, Wrench, XCircle, Trophy, type LucideIcon,
} from 'lucide-react';
import type { OrgRole, ProviderRole, Role } from '@/types/api';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Match the path exactly (for section roots). */
  end?: boolean;
}
export interface NavSection { title?: string; items: NavItem[] }

/** Each role's workspace. Every role lives under its own prefix; the API enforces the same split. */
export const ROLE_BASE: Record<Role, string> = { ADMIN: '/admin', CBO: '/cbo', NGO: '/ngo', REHABILITATION_CENTRE: '/rehabilitation' };
export const ROLE_HOME: Record<Role, string> = {
  ADMIN: '/admin/dashboard', CBO: '/cbo/dashboard', NGO: '/ngo/dashboard', REHABILITATION_CENTRE: '/rehabilitation/dashboard',
};
export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Administrator', CBO: 'Community-Based Organisation', NGO: 'Non-Governmental Organisation', REHABILITATION_CENTRE: 'Rehabilitation Centre',
};
export const ROLE_SHORT: Record<Role, string> = { ADMIN: 'Admin', CBO: 'CBO', NGO: 'NGO', REHABILITATION_CENTRE: 'Rehabilitation' };

export const isProviderRole = (role: Role): role is ProviderRole => role === 'NGO' || role === 'REHABILITATION_CENTRE';

/**
 * Where each organisation's pages live. NGOs and rehabilitation centres share page components,
 * so every link they render comes from here rather than being written out.
 */
export const ORG_PATHS = {
  CBO: {
    profile: '/cbo/profile', settings: '/cbo/settings', notifications: '/cbo/notifications', verification: '/cbo/verification', services: '/cbo/services',
  },
  NGO: {
    profile: '/ngo/organisation-profile', settings: '/ngo/settings', notifications: '/ngo/notifications', verification: '/ngo/verification', services: '/ngo/service-management',
  },
  REHABILITATION_CENTRE: {
    profile: '/rehabilitation/organisation-profile', settings: '/rehabilitation/settings', notifications: '/rehabilitation/notifications',
    verification: '/rehabilitation/verification', services: '/rehabilitation/service-management',
  },
} satisfies Record<OrgRole, Record<string, string>>;

export interface ProviderPaths {
  dashboard: string;
  /** New referrals waiting for an answer. */
  incoming: string;
  referral: (id: string) => string;
  /** Referrals where the provider asked the CBO for more information. */
  information: string;
  accepted: string;
  declined: string;
  active: string;
  intervention: (id: string) => string;
  completed: string;
  progress: string | null;
  services: string;
  capacity: string;
  profile: string;
  reports: string;
}

export const PROVIDER_PATHS: Record<ProviderRole, ProviderPaths> = {
  NGO: {
    dashboard: '/ngo/dashboard',
    incoming: '/ngo/incoming-referrals',
    referral: (id) => `/ngo/incoming-referrals/${id}`,
    information: '/ngo/information-requests',
    accepted: '/ngo/accepted-referrals',
    declined: '/ngo/declined-referrals',
    active: '/ngo/interventions',
    intervention: (id) => `/ngo/interventions/${id}`,
    completed: '/ngo/completed-interventions',
    progress: null,
    services: '/ngo/service-management',
    capacity: '/ngo/capacity-management',
    profile: '/ngo/organisation-profile',
    reports: '/ngo/reports',
  },
  REHABILITATION_CENTRE: {
    dashboard: '/rehabilitation/dashboard',
    incoming: '/rehabilitation/referrals',
    referral: (id) => `/rehabilitation/referrals/${id}`,
    information: '/rehabilitation/assessments',
    accepted: '/rehabilitation/accepted-referrals',
    // Rehabilitation centres see declined referrals as a filter of their referral list.
    declined: '/rehabilitation/referrals?status=DECLINED',
    active: '/rehabilitation/recovery-programmes',
    intervention: (id) => `/rehabilitation/recovery-programmes/${id}`,
    completed: '/rehabilitation/completed-programmes',
    progress: '/rehabilitation/progress-tracking',
    services: '/rehabilitation/service-management',
    capacity: '/rehabilitation/capacity',
    profile: '/rehabilitation/organisation-profile',
    reports: '/rehabilitation/reports',
  },
};

export const NAVIGATION: Record<Role, NavSection[]> = {
  ADMIN: [
    { items: [{ to: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
    {
      title: 'Reports and cases',
      items: [
        { to: '/admin/reports', label: 'Reports', icon: Inbox },
        { to: '/admin/assign-reports', label: 'Assign reports', icon: ClipboardCheck },
        { to: '/admin/support-requests', label: 'Support requests', icon: Network },
        { to: '/admin/escalations', label: 'Escalations', icon: Send },
        { to: '/admin/unresolved', label: 'Unresolved requests', icon: AlertTriangle },
      ],
    },
    {
      title: 'Organisations',
      items: [
        { to: '/admin/organisations', label: 'All organisations', icon: Building },
        { to: '/admin/cbo-management', label: 'CBO management', icon: Building2 },
        { to: '/admin/ngo-management', label: 'NGO management', icon: HandHeart },
        { to: '/admin/rehabilitation-centres', label: 'Rehabilitation centres', icon: LifeBuoy },
        { to: '/admin/verification-monitoring', label: 'Verification monitoring', icon: ShieldCheck },
        { to: '/admin/service-categories', label: 'Service categories', icon: Shapes },
      ],
    },
    {
      title: 'Platform',
      items: [
        { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
        { to: '/admin/audit-logs', label: 'Audit logs', icon: ScrollText },
        { to: '/admin/users', label: 'Users', icon: UserCog },
        { to: '/admin/notifications', label: 'Notifications', icon: Bell },
        { to: '/admin/settings', label: 'Settings', icon: Settings },
      ],
    },
  ],
  CBO: [
    { items: [{ to: '/cbo/dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
    {
      title: 'Cases',
      items: [
        { to: '/cbo/assigned-reports', label: 'Assigned reports', icon: Inbox },
        { to: '/cbo/verified-cases', label: 'Verified cases', icon: FileCheck2 },
        { to: '/cbo/create-support-request', label: 'Create support request', icon: PlusCircle },
        { to: '/cbo/support-requests', label: 'Support requests', icon: ListChecks },
      ],
    },
    {
      title: 'Coordination',
      items: [
        { to: '/cbo/ngo-directory', label: 'Provider directory', icon: FileSearch },
        { to: '/cbo/referral-tracking', label: 'Referral tracking', icon: Send, end: true },
        { to: '/cbo/referral-tracking/new', label: 'New referral', icon: Layers },
        { to: '/cbo/interventions', label: 'Interventions', icon: Activity },
        { to: '/cbo/case-outcomes', label: 'Case outcomes', icon: Trophy },
        { to: '/cbo/escalations', label: 'Escalations', icon: AlertTriangle },
      ],
    },
    {
      title: 'Organisation',
      items: [
        { to: '/cbo/reports', label: 'Reports', icon: FileBarChart },
        { to: '/cbo/services', label: 'Services', icon: Wrench },
        { to: '/cbo/profile', label: 'Profile', icon: Building },
        { to: '/cbo/verification', label: 'Verification', icon: ShieldCheck },
        { to: '/cbo/notifications', label: 'Notifications', icon: Bell },
        { to: '/cbo/settings', label: 'Settings', icon: Settings },
      ],
    },
  ],
  NGO: [
    { items: [{ to: '/ngo/dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
    {
      title: 'Referrals',
      items: [
        { to: '/ngo/incoming-referrals', label: 'Incoming referrals', icon: Inbox },
        { to: '/ngo/information-requests', label: 'Information requests', icon: MessageCircleQuestion },
        { to: '/ngo/accepted-referrals', label: 'Accepted referrals', icon: CheckCircle2 },
        { to: '/ngo/declined-referrals', label: 'Declined referrals', icon: XCircle },
      ],
    },
    {
      title: 'Support',
      items: [
        { to: '/ngo/interventions', label: 'Interventions', icon: Activity },
        { to: '/ngo/completed-interventions', label: 'Completed interventions', icon: ClipboardCheck },
      ],
    },
    {
      title: 'Organisation',
      items: [
        { to: '/ngo/service-management', label: 'Service management', icon: Wrench },
        { to: '/ngo/capacity-management', label: 'Capacity management', icon: Gauge },
        { to: '/ngo/organisation-profile', label: 'Organisation profile', icon: Building },
        { to: '/ngo/verification', label: 'Verification', icon: ShieldCheck },
        { to: '/ngo/reports', label: 'Reports', icon: FileBarChart },
        { to: '/ngo/notifications', label: 'Notifications', icon: Bell },
        { to: '/ngo/settings', label: 'Settings', icon: Settings },
      ],
    },
  ],
  REHABILITATION_CENTRE: [
    { items: [{ to: '/rehabilitation/dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
    {
      title: 'Referrals',
      items: [
        { to: '/rehabilitation/referrals', label: 'Referrals', icon: Inbox },
        { to: '/rehabilitation/assessments', label: 'Assessments', icon: Stethoscope },
        { to: '/rehabilitation/accepted-referrals', label: 'Accepted referrals', icon: CheckCircle2 },
      ],
    },
    {
      title: 'Recovery',
      items: [
        { to: '/rehabilitation/recovery-programmes', label: 'Recovery programmes', icon: LifeBuoy },
        { to: '/rehabilitation/progress-tracking', label: 'Progress tracking', icon: TrendingUp },
        { to: '/rehabilitation/completed-programmes', label: 'Completed programmes', icon: ClipboardList },
      ],
    },
    {
      title: 'Facility',
      items: [
        { to: '/rehabilitation/service-management', label: 'Service management', icon: Wrench },
        { to: '/rehabilitation/capacity', label: 'Capacity', icon: Gauge },
        { to: '/rehabilitation/organisation-profile', label: 'Organisation profile', icon: Building },
        { to: '/rehabilitation/verification', label: 'Verification', icon: ShieldCheck },
        { to: '/rehabilitation/reports', label: 'Reports', icon: FileBarChart },
        { to: '/rehabilitation/notifications', label: 'Notifications', icon: Bell },
        { to: '/rehabilitation/settings', label: 'Settings', icon: Settings },
      ],
    },
  ],
};

/**
 * While an organisation is not verified (pending, under review, rejected, expired or unavailable)
 * it sees only its registration area. The API independently blocks every operational endpoint
 * for it (403 ORGANIZATION_NOT_VERIFIED).
 */
function pendingNav(role: OrgRole): NavSection[] {
  const p = ORG_PATHS[role];
  return [
    { title: 'Registration', items: [
      { to: p.verification, label: 'Verification status', icon: ShieldCheck },
      { to: p.profile, label: 'Organisation profile', icon: Building },
      { to: p.services, label: 'Services', icon: Wrench },
    ] },
    { title: 'Account', items: [
      { to: p.notifications, label: 'Notifications', icon: Bell },
      { to: p.settings, label: 'Settings', icon: Settings },
    ] },
  ];
}
export const PENDING_NAVIGATION: Record<OrgRole, NavSection[]> = { CBO: pendingNav('CBO'), NGO: pendingNav('NGO'), REHABILITATION_CENTRE: pendingNav('REHABILITATION_CENTRE') };

/** Pages an unverified organisation may open. */
export const ALLOWED_WHILE_PENDING = Object.values(ORG_PATHS).flatMap((p) => Object.values(p));
