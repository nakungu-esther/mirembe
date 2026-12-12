import { BadgeCheck, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatDate } from '@/utils/format';
import type { PublicVerificationStatus } from '@/types/directory';

/** "Verified" only for VERIFIED. Anything else is shown as not verified, never as verified. */
export function VerificationBadge({ status, verifiedAt, size = 'md', className }: {
  status: PublicVerificationStatus; verifiedAt?: string | null; size?: 'sm' | 'md'; className?: string;
}) {
  const verified = status === 'VERIFIED';
  const Icon = verified ? BadgeCheck : Clock;
  return (
    <span
      title={verified ? `Verified by Mirembe${verifiedAt ? ` on ${formatDate(verifiedAt)}` : ''}` : 'Not verified by Mirembe'}
      className={cn(
        'inline-flex w-fit shrink-0 items-center gap-1 rounded-full font-semibold whitespace-nowrap ring-1 ring-inset',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        verified ? 'bg-brand-50 text-brand-700 ring-brand-100' : 'bg-mist-200 text-ink-muted ring-mist-300',
        className,
      )}
    >
      <Icon className={size === 'sm' ? 'size-3' : 'size-3.5'} aria-hidden />
      {verified ? 'Verified' : 'Not verified'}
    </span>
  );
}
