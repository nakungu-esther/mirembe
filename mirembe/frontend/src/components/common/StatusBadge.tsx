import { useLanguage } from '@/i18n/LanguageProvider';
import { translateText } from '@/i18n/translate';
import { cn } from '@/lib/utils';
import type { StatusMeta, Tone } from '@/constants/status';

const TONES: Record<Tone, { badge: string; dot: string }> = {
  neutral: { badge: 'bg-mist-200 text-ink-muted ring-mist-300', dot: 'bg-ink-subtle' },
  info: { badge: 'bg-brand-50 text-brand-800 ring-brand-100', dot: 'bg-brand-500' },
  waiting: { badge: 'bg-amber-50 text-amber-800 ring-amber-200/70', dot: 'bg-amber-500' },
  success: { badge: 'bg-emerald-50 text-emerald-800 ring-emerald-100', dot: 'bg-emerald-600' },
  danger: { badge: 'bg-red-50 text-red-800 ring-red-100', dot: 'bg-red-500' },
  brand: { badge: 'bg-brand-600 text-white ring-brand-700', dot: 'bg-brand-200' },
};

interface StatusBadgeProps {
  /** A status entry from constants/status.ts. */
  meta: StatusMeta;
  size?: 'sm' | 'md';
  className?: string;
}

/** Dot + label: status is never conveyed by colour alone. */
export function StatusBadge({ meta, size = 'md', className }: StatusBadgeProps) {
  useLanguage();
  const tone = TONES[meta.tone];
  return (
    <span
      title={meta.hint ? translateText(meta.hint) : undefined}
      className={cn(
        'inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full font-medium whitespace-nowrap ring-1 ring-inset',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs',
        tone.badge,
        className,
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full', tone.dot)} />
      {translateText(meta.label)}
    </span>
  );
}

export const toneClasses = TONES;
