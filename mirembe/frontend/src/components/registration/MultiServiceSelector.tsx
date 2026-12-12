import { Check } from 'lucide-react';
import { SERVICE_CATEGORIES } from '@/constants/directory';
import { cn } from '@/lib/utils';
import type { ServiceCategoryKey } from '@/types/directory';

/**
 * Choose every category the organisation genuinely provides (any number, including all).
 * Nothing is pre-selected: an organisation is never assumed to offer a service.
 */
export function MultiServiceSelector({ selected, counts, onToggle, invalid }: {
  selected: ServiceCategoryKey[];
  counts?: Partial<Record<ServiceCategoryKey, number>>;
  onToggle: (category: ServiceCategoryKey) => void;
  invalid?: boolean;
}) {
  return (
    <div role="group" aria-label="Service categories" aria-invalid={invalid || undefined} className="grid gap-2 sm:grid-cols-2">
      {SERVICE_CATEGORIES.map((c) => {
        const on = selected.includes(c.value);
        const n = counts?.[c.value] ?? 0;
        return (
          <button key={c.value} type="button" role="checkbox" aria-checked={on} onClick={() => onToggle(c.value)}
            className={cn(
              'flex items-center gap-3 rounded-xl border bg-white p-3 text-left transition-all',
              on ? 'border-forest-500 ring-4 ring-forest-500/10' : invalid ? 'border-red-300 hover:border-red-400' : 'border-cream-300 hover:border-forest-200',
            )}>
            <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg transition-colors', on ? 'bg-forest-600 text-white' : 'bg-forest-50 text-forest-600')}><c.icon className="size-4.5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm leading-snug font-semibold text-forest-900">{c.label}</span>
              {on && n > 0 && <span className="text-xs text-ink-subtle">{n} {n === 1 ? 'service' : 'services'}</span>}
            </span>
            <span className={cn('grid size-5 shrink-0 place-items-center rounded-md border transition-colors', on ? 'border-forest-600 bg-forest-600 text-white' : 'border-cream-400 bg-white')}>{on && <Check className="size-3.5" />}</span>
          </button>
        );
      })}
    </div>
  );
}
