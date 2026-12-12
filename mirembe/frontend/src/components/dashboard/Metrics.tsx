import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatNumber } from '@/utils/format';
import { DASHBOARD_CARD_SHADES, type DashboardCardShade } from './StatCard';

export interface Metric {
  label: string;
  value: number | string;
  to?: string;
  hint?: ReactNode;
  icon?: LucideIcon;
}

const fmt = (v: number | string) => (typeof v === 'number' ? formatNumber(v) : v);

/** Several secondary figures in one panel, divided by rules: context without a wall of cards. */
export function MetricStrip({ items, className, title }: { items: Metric[]; className?: string; title?: string }) {
  return (
    <section className={cn('surface overflow-hidden', className)} aria-label={title}>
      {title && <h2 className="border-b border-mist-200 bg-mist-50/80 px-4 py-3 text-[13px] font-semibold tracking-tight text-ink sm:px-5">{title}</h2>}
      <dl className={cn('grid grid-cols-2 divide-mist-200', items.length >= 4 ? 'md:grid-cols-4' : 'md:grid-cols-3', '[&>*]:border-mist-200 max-md:[&>*:nth-child(odd)]:border-r max-md:[&>*:nth-child(n+3)]:border-t md:divide-x')}>
        {items.map((m) => {
          const body = (
            <>
              <dt className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">{m.icon && <m.icon className="size-3.5 text-brand-500" aria-hidden />}{m.label}</dt>
              <dd className="mt-1 flex items-baseline gap-2">
                <span className="tabular text-lg leading-6 font-bold text-ink">{fmt(m.value)}</span>
                {m.hint && <span className="truncate text-xs text-ink-subtle">{m.hint}</span>}
              </dd>
            </>
          );
          return m.to ? (
            <Link key={m.label} to={m.to} className="block px-4 py-3 transition-colors hover:bg-brand-50/60 sm:px-5">{body}</Link>
          ) : (
            <div key={m.label} className="px-4 py-3 sm:px-5">{body}</div>
          );
        })}
      </dl>
    </section>
  );
}

export interface Stage {
  label: string;
  value: number;
  to: string;
  hint?: string;
  attention?: boolean;
  tone: DashboardCardShade;
}

/** A left-to-right workflow: where cases are right now, and the way through. */
export function Pipeline({ stages, title, description, summary }: {
  stages: Stage[];
  title: string;
  description?: string;
  summary?: ReactNode;
}) {
  return (
    <section className="@container" aria-label={title}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pb-3">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {description && <p className="text-xs text-ink-muted">{description}</p>}
      </header>
      <ol className="grid grid-cols-2 gap-2 sm:gap-3 @min-[40rem]:grid-cols-4">
        {stages.map((stage, index) => (
          <li key={stage.label} className="min-w-0">
            <Link to={stage.to}
              className={cn('relative flex h-full flex-col overflow-hidden rounded-2xl px-3.5 py-6 text-white shadow-raised motion-safe:transition-[transform,box-shadow] motion-safe:duration-200 before:pointer-events-none before:absolute before:inset-0 before:bg-[linear-gradient(160deg,rgb(255_255_255/0.16),transparent_48%)] hover:-translate-y-0.5 sm:px-4',
                DASHBOARD_CARD_SHADES[stage.tone], stage.attention && stage.value > 0 && 'ring-1 ring-inset ring-white/45')}>
              <span className="flex items-center justify-between gap-2">
                <span className="tabular text-2xl leading-7 font-bold">{formatNumber(stage.value)}</span>
                <span aria-hidden className="tabular grid size-5 shrink-0 place-items-center rounded-full bg-white/15 text-[10px] font-semibold ring-1 ring-white/25">{index + 1}</span>
              </span>
              <span className="mt-1 text-[13px] leading-snug font-semibold">{stage.label}</span>
              {stage.hint && <span className="mt-0.5 text-xs text-white/90">{stage.hint}</span>}
            </Link>
          </li>
        ))}
      </ol>
      {summary && <div className="mt-2">{summary}</div>}
    </section>
  );
}

/** A labelled bar showing how much of something is used. */
export function Meter({ label, value, max, tone = 'brand', caption }: { label: string; value: number; max: number; tone?: 'brand' | 'attention' | 'danger'; caption?: ReactNode }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="font-medium text-ink">{label}</span>
        <span className="tabular text-ink-muted"><span className="font-semibold text-ink">{formatNumber(value)}</span> / {formatNumber(max)}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-mist-200" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} aria-label={label}>
        <div className={cn('h-full rounded-full', tone === 'danger' ? 'bg-red-500' : tone === 'attention' ? 'bg-amber-500' : 'bg-brand-600')} style={{ width: `${pct}%` }} />
      </div>
      {caption && <p className="mt-1 text-xs text-ink-subtle">{caption}</p>}
    </div>
  );
}
