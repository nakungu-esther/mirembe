import { useMemo } from 'react';
import { useCurrentUser } from './useAuth';
import { PROVIDER_PATHS } from '@/constants/navigation';
import { providerService } from '@/services/providerService';
import type { ProviderRole } from '@/types/api';

/** Words that differ between an NGO's and a rehabilitation centre's workspace. */
export const PROVIDER_TERMS = {
  NGO: { intervention: 'intervention', interventions: 'interventions', Intervention: 'Intervention', Interventions: 'Interventions', self: 'NGO' },
  REHABILITATION_CENTRE: {
    intervention: 'recovery programme', interventions: 'recovery programmes', Intervention: 'Recovery programme', Interventions: 'Recovery programmes', self: 'rehabilitation centre',
  },
} satisfies Record<ProviderRole, Record<string, string>>;

/**
 * The signed-in provider's API, paths and wording. Only used inside /ngo and /rehabilitation,
 * whose routes admit nobody else; the API checks the role again on every call.
 */
export function useProvider() {
  const user = useCurrentUser();
  const role: ProviderRole = user.role === 'REHABILITATION_CENTRE' ? 'REHABILITATION_CENTRE' : 'NGO';
  return useMemo(() => ({
    role,
    api: providerService(role),
    paths: PROVIDER_PATHS[role],
    terms: PROVIDER_TERMS[role],
    keys: {
      all: ['provider', role] as const,
      dashboard: ['provider', role, 'dashboard'] as const,
      referrals: ['provider', role, 'referrals'] as const,
      interventions: ['provider', role, 'interventions'] as const,
    },
  }), [role]);
}
export type Provider = ReturnType<typeof useProvider>;
