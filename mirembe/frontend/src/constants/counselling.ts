import type { StatusMeta } from './status';
import type { CounsellingSessionStatus, CounsellingType, CredentialStatus, DeliveryMode } from '@/types/counselling';

export const COUNSELLING_TYPES: { value: CounsellingType; label: string }[] = [
  { value: 'INDIVIDUAL', label: 'Individual' },
  { value: 'GROUP', label: 'Group' },
  { value: 'FAMILY', label: 'Family' },
  { value: 'ADDICTION', label: 'Addiction' },
  { value: 'MENTAL_HEALTH', label: 'Mental health' },
  { value: 'TRAUMA', label: 'Trauma' },
  { value: 'CRISIS', label: 'Crisis' },
  { value: 'RELAPSE_PREVENTION', label: 'Relapse prevention' },
  { value: 'AFTERCARE', label: 'Aftercare' },
];
const typeLabels = new Map(COUNSELLING_TYPES.map((t) => [t.value, t.label]));
export const counsellingTypeLabel = (t: CounsellingType) => typeLabels.get(t) ?? t;

export const DELIVERY_MODES: { value: DeliveryMode; label: string }[] = [
  { value: 'IN_PERSON', label: 'In person' },
  { value: 'REMOTE', label: 'Remote' },
];
export const deliveryModeLabel = (m: DeliveryMode) => (m === 'IN_PERSON' ? 'In person' : 'Remote');

/** A counsellor's registration is VERIFIED only after an administrator checks it with the issuing body. */
export const CREDENTIAL_STATUS: Record<CredentialStatus, StatusMeta> = {
  NOT_PROVIDED: { label: 'No registration given', tone: 'neutral', hint: 'Nothing to verify' },
  UNVERIFIED: { label: 'Not yet verified', tone: 'waiting', hint: 'Waiting for an administrator to check it with the issuing body' },
  VERIFIED: { label: 'Credential verified', tone: 'success' },
  REJECTED: { label: 'Could not be verified', tone: 'danger' },
};

export const SESSION_STATUS: Record<CounsellingSessionStatus, StatusMeta> = {
  SCHEDULED: { label: 'Scheduled', tone: 'info' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  MISSED: { label: 'Missed', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};
