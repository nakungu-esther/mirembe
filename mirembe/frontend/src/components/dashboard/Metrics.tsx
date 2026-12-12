import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatNumber } from '@/utils/format';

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
    <section className={cn('rounded-xl border border-mist-300 bg-white shadow-card', className)} aria-label={title}>
      {title && <h2 className="border-b border-mist-200 px-4 py-2.5 text-[13px] font-semibold text-ink sm:px-5">{title}</h2>}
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

export interface Stage { label: string; value: number; to: string; hint?: string; attention?: boolean }

/** A left-to-right workflow: where cases are right now, and the way through. */
export function Pipeline({ stages, title, description }: { stages: Stage[]; title: string; description?: string }) {
  return (
    <section className="rounded-xl border border-mist-300 bg-white shadow-card" aria-label={title}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-mist-200 px-4 py-2.5 sm:px-5">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {description && <p className="text-xs text-ink-muted">{description}</p>}
      </header>
      <ol className="grid grid-cols-2 gap-2 p-3 sm:p-4 md:flex md:items-stretch md:gap-0">
        {stages.map((s, i) => (
          <Fragment key={s.label}>
            {i > 0 && <li aria-hidden className="hidden items-center px-1 text-mist-400 md:flex"><ChevronRight className="size-5" /></li>}
            <li className="min-w-0 md:flex-1">
              <Link to={s.to}
                className={cn('flex h-full flex-col rounded-lg border px-3 py-2.5 transition-colors',
                  s.attention && s.value > 0 ? 'border-amber-200 bg-amber-50/70 hover:border-amber-300' : 'border-mist-200 bg-mist-50 hover:border-brand-300 hover:bg-brand-50')}>
                <span className="flex items-center justify-between gap-2">
                  <span className="tabular text-xl leading-7 font-bold text-ink">{formatNumber(s.value)}</span>
                  <span aria-hidden className="tabular grid size-5 place-items-center rounded-full bg-white text-[10px] font-semibold text-brand-700 ring-1 ring-mist-300">{i + 1}</span>
                </span>
                <span className="text-[13px] leading-snug font-medium text-ink">{s.label}</span>
                {s.hint && <span className="mt-0.5 text-xs text-ink-subtle">{s.hint}</span>}
              </Link>
            </li>
          </Fragment>
        ))}
      </ol>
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
