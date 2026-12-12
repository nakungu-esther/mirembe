import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface DetailItem { label: string; value: ReactNode; wide?: boolean }

/** Label/value pairs for record details. Empty values show a dash, never a placeholder fact. */
export function DetailList({ items, className, columns = 2 }: { items: DetailItem[]; className?: string; columns?: 1 | 2 | 3 }) {
  return (
    <dl className={cn('grid gap-x-8 gap-y-5', columns === 2 && 'sm:grid-cols-2', columns === 3 && 'sm:grid-cols-2 lg:grid-cols-3', className)}>
      {items.map((it) => (
        <div key={it.label} className={cn('min-w-0', it.wide && 'sm:col-span-full')}>
          <dt className="text-xs font-medium tracking-wide text-ink-subtle uppercase">{it.label}</dt>
          <dd className="mt-1 text-sm break-words text-forest-900">{it.value === null || it.value === undefined || it.value === '' ? <span className="text-ink-subtle">—</span> : it.value}</dd>
        </div>
      ))}
    </dl>
  );
}
