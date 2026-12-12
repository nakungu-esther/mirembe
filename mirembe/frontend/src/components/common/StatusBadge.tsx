import { cn } from '@/lib/utils';
import type { StatusMeta, Tone } from '@/constants/status';

const TONES: Record<Tone, { badge: string; dot: string }> = {
  neutral: { badge: 'bg-cream-200 text-ink-muted ring-cream-300', dot: 'bg-ink-subtle' },
  info: { badge: 'bg-[#EAF2F7] text-[#1F4E6E] ring-[#D3E4EF]', dot: 'bg-[#3B7EA8]' },
  waiting: { badge: 'bg-ember-50 text-ember-800 ring-ember-100', dot: 'bg-ember-400' },
  success: { badge: 'bg-forest-50 text-forest-700 ring-forest-100', dot: 'bg-forest-500' },
  danger: { badge: 'bg-red-50 text-red-800 ring-red-100', dot: 'bg-red-500' },
  brand: { badge: 'bg-forest-600 text-white ring-forest-700', dot: 'bg-ember-300' },
};

interface StatusBadgeProps {
  /** A status entry from constants/status.ts. */
  meta: StatusMeta;
  size?: 'sm' | 'md';
  className?: string;
}

/** Dot + label: status is never conveyed by colour alone. */
export function StatusBadge({ meta, size = 'md', className }: StatusBadgeProps) {
  const tone = TONES[meta.tone];
  return (
    <span
      title={meta.hint}
      className={cn(
        'inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full font-medium whitespace-nowrap ring-1 ring-inset',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        tone.badge,
        className,
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', tone.dot)} />
      {meta.label}
    </span>
  );
}

export const toneClasses = TONES;
