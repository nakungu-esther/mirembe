export const URSB_SEARCH_URL = 'https://eregistry.ursb.go.ug/search';
export const NGO_BUREAU_REGISTER_URL = 'https://ngobureau.go.ug/en/updated-national-ngo-register';

export type UrsbLookupResult =
  | { outcome: 'MANUAL_CONFIRMATION_REQUIRED'; portalUrl: string }
  | { outcome: 'REGISTRY_UNAVAILABLE' }
  | { outcome: 'RECORD_NOT_FOUND' }
  | { outcome: 'RECORD_FOUND'; number: string; name: string; entityType?: string; registrationStatus?: string };

export interface UrsbVerificationProvider {
  name: string;
  lookup(registrationNumber: string): Promise<UrsbLookupResult>;
}

export const ursbManualProvider: UrsbVerificationProvider = {
  name: 'URSB_MANUAL',
  async lookup() {
    return { outcome: 'MANUAL_CONFIRMATION_REQUIRED', portalUrl: URSB_SEARCH_URL };
  },
};

const nameKey = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export const registrationKey = (value: string) => value.trim().toUpperCase().replace(/\s+/g, '');
export const sameName = (a: string, b: string) => nameKey(a) === nameKey(b);

export async function readUrsb(provider: UrsbVerificationProvider, submitted: { number: string; name: string }) {
  let found: UrsbLookupResult;
  try { found = await provider.lookup(submitted.number); }
  catch { return { outcome: 'REGISTRY_UNAVAILABLE' } as const; }
  if (found.outcome !== 'RECORD_FOUND') return found;
  const numberMatches = registrationKey(found.number) === registrationKey(submitted.number);
  const nameMatches = sameName(found.name, submitted.name);
  return { ...found, outcome: numberMatches && nameMatches ? 'RECORD_FOUND' as const : 'DETAILS_MISMATCH' as const, numberMatches, nameMatches };
}
