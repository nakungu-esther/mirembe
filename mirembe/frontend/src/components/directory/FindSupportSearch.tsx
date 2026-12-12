import { useEffect, useId, useState } from 'react';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DistrictFilter, ServiceCategorySelector } from './Filters';
import { cn } from '@/lib/utils';
import type { ServiceCategoryKey } from '@/types/directory';

export interface SupportSearchValues {
  search?: string;
  category?: ServiceCategoryKey;
  district?: string;
}

/** Keyword + category + district, submitted together. Used on the landing page and the directory. */
export function FindSupportSearch({ initial, onSearch, variant = 'hero', className }: {
  initial?: SupportSearchValues; onSearch: (v: SupportSearchValues) => void; variant?: 'hero' | 'bar'; className?: string;
}) {
  const id = useId();
  const [search, setSearch] = useState(initial?.search ?? '');
  const [category, setCategory] = useState(initial?.category);
  const [district, setDistrict] = useState(initial?.district);

  // Follow outside changes (e.g. the visitor clears filters elsewhere on the page).
  useEffect(() => {
    setSearch(initial?.search ?? '');
    setCategory(initial?.category);
    setDistrict(initial?.district);
  }, [initial?.search, initial?.category, initial?.district]);

  const hero = variant === 'hero';
  return (
    <form
      role="search"
      aria-label="Find organisations"
      onSubmit={(e) => { e.preventDefault(); onSearch({ search: search.trim() || undefined, category, district }); }}
      className={cn(
        'grid gap-3',
        hero ? 'rounded-3xl bg-white p-3 shadow-overlay ring-1 ring-cream-300 sm:p-4 lg:grid-cols-[1.5fr_1fr_1fr_auto] lg:gap-2' : 'lg:grid-cols-[1.6fr_1fr_1fr_auto]',
        className,
      )}
    >
      <div>
        <label htmlFor={`${id}-q`} className={cn('mb-1.5 block text-xs font-semibold text-ink-muted', hero ? 'px-1' : 'sr-only')}>What do you need?</label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-subtle" />
          <Input id={`${id}-q`} type="search" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={100}
            placeholder="Organisation name or service, e.g. school fees" className="pl-10" />
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-c`} className={cn('mb-1.5 block text-xs font-semibold text-ink-muted', hero ? 'px-1' : 'sr-only')}>Support category</label>
        <ServiceCategorySelector id={`${id}-c`} value={category} onChange={setCategory} />
      </div>
      <div>
        <label htmlFor={`${id}-d`} className={cn('mb-1.5 block text-xs font-semibold text-ink-muted', hero ? 'px-1' : 'sr-only')}>District</label>
        <DistrictFilter id={`${id}-d`} value={district} onChange={setDistrict} />
      </div>
      <Button type="submit" size={hero ? 'lg' : 'default'} className={cn(hero && 'h-10 self-end lg:px-6')}>
        <Search /> Find organisations
      </Button>
    </form>
  );
}
