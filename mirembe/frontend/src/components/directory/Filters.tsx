import { useState } from 'react';
import { Check, ChevronsUpDown, LayoutGrid, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AVAILABILITY, ORGANISATION_TYPES, SERVICE_CATEGORIES } from '@/constants/directory';
import { DISTRICTS_BY_REGION } from '@/constants/districts';
import { cn } from '@/lib/utils';
import type { DirectoryOrganisationType, ServiceAvailability, ServiceCategoryKey } from '@/types/directory';

const ALL = '__all__';

/** Support category: a compact dropdown, or an icon list for the filter panel. */
export function ServiceCategorySelector({ value, onChange, variant = 'select', className, id }: {
  value?: ServiceCategoryKey; onChange: (v: ServiceCategoryKey | undefined) => void; variant?: 'select' | 'list'; className?: string; id?: string;
}) {
  if (variant === 'list') {
    return (
      <ul className={cn('space-y-0.5', className)} role="radiogroup" aria-label="Support category">
        {[{ value: undefined, label: 'All categories', icon: LayoutGrid }, ...SERVICE_CATEGORIES].map((c) => {
          const on = c.value === value;
          return (
            <li key={c.value ?? ALL}>
              <button type="button" role="radio" aria-checked={on} onClick={() => onChange(c.value)}
                className={cn('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors', on ? 'bg-forest-600 font-semibold text-white' : 'text-forest-900 hover:bg-forest-50')}>
                <c.icon className={cn('size-4 shrink-0', on ? 'text-ember-300' : 'text-forest-500')} />
                <span className="truncate">{c.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? undefined : (v as ServiceCategoryKey))}>
      <SelectTrigger id={id} className={cn('w-full', className)} aria-label="Support category"><SelectValue placeholder="All categories" /></SelectTrigger>
      <SelectContent className="max-h-80">
        <SelectItem value={ALL}>All categories</SelectItem>
        {SERVICE_CATEGORIES.map((c) => (
          <SelectItem key={c.value} value={c.value}><c.icon className="text-forest-500" />{c.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Searchable district picker with an "All districts" choice. */
export function DistrictFilter({ value, onChange, className, id }: { value?: string; onChange: (v: string | undefined) => void; className?: string; id?: string }) {
  const [open, setOpen] = useState(false);
  const pick = (d: string | undefined) => { onChange(d); setOpen(false); };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={open} aria-label="District"
          className={cn('h-10 w-full justify-between rounded-lg px-3.5 font-normal shadow-xs', !value && 'text-muted-foreground', className)}>
          <span className="flex min-w-0 items-center gap-2"><MapPin className="size-4 shrink-0 text-forest-500" /><span className="truncate">{value ?? 'All districts'}</span></span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search districts…" />
          <CommandList className="max-h-72">
            <CommandEmpty>No district found.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="All districts" onSelect={() => pick(undefined)}>
                <Check className={cn('size-4', !value ? 'text-forest-600 opacity-100' : 'opacity-0')} /> All districts
              </CommandItem>
            </CommandGroup>
            {Object.entries(DISTRICTS_BY_REGION).map(([region, list]) => (
              <CommandGroup key={region} heading={region}>
                {list.map((d) => (
                  <CommandItem key={d} value={d} onSelect={() => pick(d)}>
                    <Check className={cn('size-4', value === d ? 'text-forest-600 opacity-100' : 'opacity-0')} />{d}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** NGO, CBO, rehabilitation centre, or all. */
export function OrganisationTypeFilter({ value, onChange, className }: { value?: DirectoryOrganisationType; onChange: (v: DirectoryOrganisationType | undefined) => void; className?: string }) {
  const options = [{ value: undefined, label: 'All types' }, ...ORGANISATION_TYPES.map((t) => ({ value: t.value, label: t.short }))];
  return (
    <div role="radiogroup" aria-label="Organisation type" className={cn('flex flex-wrap gap-1.5', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value ?? ALL} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
            className={cn('rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition-colors', on ? 'bg-forest-600 text-white ring-forest-600' : 'bg-white text-forest-900 ring-cream-300 hover:ring-forest-300')}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function AvailabilityFilter({ value, onChange, className, id }: { value?: ServiceAvailability; onChange: (v: ServiceAvailability | undefined) => void; className?: string; id?: string }) {
  return (
    <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? undefined : (v as ServiceAvailability))}>
      <SelectTrigger id={id} className={cn('w-full', className)} aria-label="Availability"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>Any availability</SelectItem>
        {AVAILABILITY.filter((a) => a.value !== 'UNAVAILABLE').map((a) => <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
