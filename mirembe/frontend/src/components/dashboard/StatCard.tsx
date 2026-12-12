import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatNumber } from '@/utils/format';

type StatTone = 'forest' | 'ember' | 'danger' | 'neutral';

const TONE: Record<StatTone, { icon: string; card: string }> = {
  forest: { icon: 'bg-forest-50 text-forest-600 ring-forest-100', card: '' },
  ember: { icon: 'bg-ember-50 text-ember-600 ring-ember-100', card: '' },
  neutral: { icon: 'bg-cream-200 text-ink-muted ring-cream-300', card: '' },
  // Alert cards draw the eye only when there is something to act on.
  danger: { icon: 'bg-red-50 text-red-600 ring-red-100', card: 'border-red-200 bg-gradient-to-b from-red-50/60 to-white' },
};

interface StatCardProps {
  label: string;
  value: number | string;
  icon: LucideIcon;
  tone?: StatTone;
  hint?: ReactNode;
  to?: string;
  className?: string;
}

export function StatCard({ label, value, icon: Icon, tone = 'forest', hint, to, className }: StatCardProps) {
  const isAlert = tone === 'danger' && value !== 0 && value !== '0';
  const t = TONE[isAlert ? 'danger' : tone === 'danger' ? 'neutral' : tone];
  const body = (
    <>
      <div className="flex items-start justify-between">
        <div className={cn('grid size-10 place-items-center rounded-xl ring-1 ring-inset', t.icon)}>
          <Icon className="size-[18px]" strokeWidth={2} />
        </div>
        {to && <ArrowUpRight className="size-4 text-ink-subtle opacity-0 transition-opacity group-hover:opacity-100" />}
      </div>
      <p className="tabular mt-4 text-2xl sm:mt-5 sm:text-[28px] leading-none font-bold tracking-tight text-forest-900">
        {typeof value === 'number' ? formatNumber(value) : value}
      </p>
      <p className="mt-2 text-sm font-medium text-ink-muted">{label}</p>
      {hint && <p className="mt-1 text-xs text-ink-subtle">{hint}</p>}
    </>
  );
  const classes = cn(
    'group relative block rounded-2xl border border-cream-300 bg-white p-4 shadow-card sm:p-5 transition-[box-shadow,border-color,transform]',
    to && 'hover:-translate-y-0.5 hover:border-forest-200 hover:shadow-raised',
    t.card,
    className,
  );
  return to ? <Link to={to} className={classes}>{body}</Link> : <div className={classes}>{body}</div>;
}
