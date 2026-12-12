import type { OrganizationType } from '@prisma/client';

/** Frontend workspace of each organisation type. Notification links are built from these. */
export const WORKSPACE: Record<OrganizationType, string> = { CBO: '/cbo', NGO: '/ngo', REHABILITATION_CENTRE: '/rehabilitation' };

/** In-app links stored on notifications. Keep in step with the frontend router. */
export const links = {
  adminReport: (id: string) => `/admin/reports/${id}`,
  adminOrganisation: (id: string) => `/admin/organisations/${id}`,
  adminFraud: '/admin/fraud-monitoring',
  adminSupportRequest: (id: string) => `/admin/support-requests/${id}`,
  cboReport: (id: string) => `/cbo/assigned-reports/${id}`,
  cboSupportRequest: (id: string) => `/cbo/support-requests/${id}`,
  cboDirectReferral: (id: string) => `/cbo/direct-referrals/${id}`,
  cboReferral: (id: string) => `/cbo/referral-tracking/${id}`,
  cboIntervention: (id: string) => `/cbo/interventions/${id}`,
  cboEscalations: '/cbo/escalations',
  cboMembership: (id: string) => `/cbo/membership/${id}`,
  cboCompliance: (id: string) => `/cbo/compliance/${id}`,
  adminCompliance: (id: string) => `/admin/compliance/${id}`,
  providerIntervention: (type: OrganizationType, id: string) =>
    type === 'REHABILITATION_CENTRE' ? `/rehabilitation/recovery-programmes/${id}` : `/ngo/interventions/${id}`,
  /** Referral inbox of the receiving organisation (NGO or rehabilitation centre). */
  referral: (type: OrganizationType, id?: string) =>
    type === 'REHABILITATION_CENTRE' ? `/rehabilitation/referrals${id ? `/${id}` : ''}` : `/ngo/incoming-referrals${id ? `/${id}` : ''}`,
  dashboard: (type: OrganizationType) => `${WORKSPACE[type]}/dashboard`,
  verification: (type: OrganizationType) => `${WORKSPACE[type]}/verification`,
};

/** Organisations that receive referrals and deliver support. */
export const PROVIDER_TYPES: OrganizationType[] = ['NGO', 'REHABILITATION_CENTRE'];
