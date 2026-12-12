import { useEffect, useState, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { cn } from '@/lib/utils';

const ALL = '__all__';

export interface FilterDef {
  key: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

interface TableToolbarProps {
  search?: { value: string; onChange: (q: string) => void; placeholder: string };
  filters?: FilterDef[];
  onClear?: () => void;
  hasFilters?: boolean;
  children?: ReactNode;
  className?: string;
}

/** Search box (debounced) and filter selects that sit above a table. */
export function TableToolbar({ search, filters = [], onClear, hasFilters, children, className }: TableToolbarProps) {
  const [text, setText] = useState(search?.value ?? '');
  const debounced = useDebouncedValue(text, 350);
  useEffect(() => setText(search?.value ?? ''), [search?.value]);
  useEffect(() => {
    if (search && debounced !== search.value) search.onChange(debounced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  return (
    <div className={cn('mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-mist-300 bg-white p-2.5 sm:px-3', className)}>
      {search && (
        <div className="relative w-full min-w-0 sm:w-64 lg:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-subtle" />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={search.placeholder} className="pl-9" aria-label={search.placeholder} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {filters.map((f) => (
          <Select key={f.key} value={f.value || ALL} onValueChange={(v) => f.onChange(v === ALL ? '' : v)}>
            <SelectTrigger className={cn('min-w-36 bg-white', f.value && 'border-brand-300 bg-brand-50/50 text-brand-800')} aria-label={f.label}>
              <SelectValue placeholder={f.label} />
            </SelectTrigger>
            <SelectContent className="max-h-80">
              <SelectItem value={ALL}>{`All ${f.label.toLowerCase()}`}</SelectItem>
              {f.options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        ))}
        {hasFilters && onClear && (
          <Button variant="ghost" size="sm" onClick={() => { setText(''); onClear(); }}><X /> Clear</Button>
        )}
      </div>
      {children && <div className="flex items-center gap-2 sm:ml-auto">{children}</div>}
    </div>
  );
}
