import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatNumber } from '@/utils/format';

/** brand: normal figure · attention: something is waiting · danger: something has gone wrong · neutral: context only. */
export type StatTone = 'brand' | 'attention' | 'danger' | 'neutral';

const ICON: Record<StatTone, string> = {
  brand: 'bg-brand-50 text-brand-600',
  attention: 'bg-amber-50 text-amber-700',
  danger: 'bg-red-50 text-red-600',
  neutral: 'bg-mist-200 text-ink-muted',
};

export const DASHBOARD_CARD_SHADES = {
  orchid: 'bg-brand-500 hover:bg-brand-600',
  purple: 'bg-brand-600 hover:bg-brand-700',
  violet: 'bg-brand-700 hover:bg-brand-800',
  plum: 'bg-brand-800 hover:bg-brand-900',
} as const;

export type DashboardCardShade = keyof typeof DASHBOARD_CARD_SHADES;

interface StatCardProps {
  shade?: DashboardCardShade;
  label: string;
  value: number | string;
  icon: LucideIcon;
  tone?: StatTone;
  hint?: ReactNode;
  to?: string;
  className?: string;
}

/** A compact figure: icon, label and value on one card about 80px tall. */
export function StatCard({ label, value, icon: Icon, tone = 'brand', shade, hint, to, className }: StatCardProps) {
  const zero = value === 0 || value === '0';
  // Warning tones only colour the card when there is something to act on.
  const effective: StatTone = (tone === 'danger' || tone === 'attention') && zero ? 'neutral' : tone;
  const body = (
    <>
      <span className={cn('hidden size-10 shrink-0 place-items-center rounded-xl min-[420px]:grid', shade ? 'bg-white/15 text-white ring-1 ring-white/20' : ICON[effective])}>
        <Icon className="size-[18px]" strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block text-[13px] leading-snug font-medium', shade ? 'text-white/90' : 'text-ink-muted sm:truncate')}>{label}</span>
        <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className={cn('tabular text-[22px] leading-7 font-bold tracking-tight', shade ? 'text-white' : effective === 'danger' ? 'text-red-700' : 'text-ink')}>
            {typeof value === 'number' ? formatNumber(value) : value}
          </span>
          {hint && <span className={cn('text-xs', shade ? 'text-white/90' : 'truncate text-ink-subtle')}>{hint}</span>}
        </span>
      </span>
      {to && <ChevronRight className={cn('hidden size-4 shrink-0 self-center sm:block motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5', shade ? 'text-white/80' : 'text-ink-subtle group-hover:text-brand-600')} aria-hidden />}
    </>
  );
  const classes = cn(
    'group relative flex items-start gap-3 overflow-hidden rounded-2xl border p-3.5 shadow-card motion-safe:transition-[border-color,box-shadow,transform] motion-safe:duration-200 sm:p-4',
    shade ? cn('border-transparent text-white shadow-raised', DASHBOARD_CARD_SHADES[shade], 'before:pointer-events-none before:absolute before:inset-0 before:bg-[linear-gradient(160deg,rgb(255_255_255/0.18),transparent_46%)]') : effective === 'danger' ? 'border-red-200 bg-white' : 'border-mist-300/90 bg-white',
    to && 'hover:-translate-y-0.5 hover:shadow-raised focus-visible:border-brand-400',
    className,
  );
  return to ? <Link to={to} className={classes}>{body}</Link> : <div className={classes}>{body}</div>;
}

/** Responsive grid for StatCards. */
export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4', className)}>{children}</div>;
}
