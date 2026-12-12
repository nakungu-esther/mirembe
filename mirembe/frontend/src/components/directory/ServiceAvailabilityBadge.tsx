import { StatusBadge } from '@/components/common/StatusBadge';
import { availabilityInfo } from '@/constants/directory';
import type { ServiceAvailability } from '@/types/directory';

const TONE = { success: 'success', warning: 'waiting', info: 'info', neutral: 'neutral' } as const;

export function ServiceAvailabilityBadge({ availability, size, className }: { availability: ServiceAvailability; size?: 'sm' | 'md'; className?: string }) {
  const a = availabilityInfo(availability);
  return <StatusBadge meta={{ label: a.label, tone: TONE[a.tone], hint: a.hint }} size={size} className={className} />;
}
