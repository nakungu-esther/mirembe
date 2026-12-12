import { useState, type ReactNode } from 'react';
import type { Control, FieldPath, FieldValues, UseFormReturn } from 'react-hook-form';
import { Check, ChevronsUpDown, X } from 'lucide-react';
import { FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Button } from '@/components/ui/button';
import { DISTRICTS, DISTRICTS_BY_REGION } from '@/constants/districts';
import { ApiError } from '@/services/api';
import { useLanguage } from '@/i18n/LanguageProvider';
import { translateText } from '@/i18n/translate';
import { cn } from '@/lib/utils';

interface BaseProps<T extends FieldValues> {
  control: Control<T>;
  name: FieldPath<T>;
  label: ReactNode;
  description?: ReactNode;
  optional?: boolean;
  className?: string;
}

function Label({ label, optional }: { label: ReactNode; optional?: boolean }) {
  useLanguage();
  return (
    <FormLabel>
      {typeof label === 'string' ? translateText(label) : label}
      {optional && <span className="ml-1 font-normal text-ink-subtle">{translateText('(optional)')}</span>}
    </FormLabel>
  );
}

export function TextField<T extends FieldValues>({ control, name, label, description, optional, className, ...input }: BaseProps<T> & Omit<React.ComponentProps<'input'>, 'name'>) {
  return (
    <FormField control={control} name={name} render={({ field }) => (
      <FormItem className={className}>
        <Label label={label} optional={optional} />
        <FormControl><Input {...input} {...field} value={field.value ?? ''} /></FormControl>
        {description && <FormDescription>{description}</FormDescription>}
        <FormMessage />
      </FormItem>
    )} />
  );
}

export function TextareaField<T extends FieldValues>({ control, name, label, description, optional, className, maxLength, ...rest }: BaseProps<T> & Omit<React.ComponentProps<'textarea'>, 'name'>) {
  return (
    <FormField control={control} name={name} render={({ field }) => (
      <FormItem className={className}>
        <Label label={label} optional={optional} />
        <FormControl><Textarea {...rest} {...field} value={field.value ?? ''} maxLength={maxLength} /></FormControl>
        <div className="flex justify-between gap-4">
          {description ? <FormDescription>{description}</FormDescription> : <span />}
          {maxLength && <span className="tabular shrink-0 text-xs text-ink-subtle">{String(field.value ?? '').length}/{maxLength}</span>}
        </div>
        <FormMessage />
      </FormItem>
    )} />
  );
}

export function SelectField<T extends FieldValues>({ control, name, label, description, optional, className, options, placeholder }: BaseProps<T> & {
  options: { value: string; label: string }[];
  placeholder?: string;
}) {
  return (
    <FormField control={control} name={name} render={({ field }) => (
      <FormItem className={className}>
        <Label label={label} optional={optional} />
        <Select onValueChange={field.onChange} value={field.value ?? ''}>
          <FormControl><SelectTrigger className="w-full"><SelectValue placeholder={placeholder ?? 'Select…'} /></SelectTrigger></FormControl>
          <SelectContent className="max-h-80">{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
        </Select>
        {description && <FormDescription>{description}</FormDescription>}
        <FormMessage />
      </FormItem>
    )} />
  );
}

/** Searchable district picker (Uganda's districts, grouped by region). */
export function DistrictField<T extends FieldValues>({ control, name, label, description, optional, className }: BaseProps<T>) {
  const [open, setOpen] = useState(false);
  return (
    <FormField control={control} name={name} render={({ field }) => (
      <FormItem className={className}>
        <Label label={label} optional={optional} />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <FormControl>
              <Button type="button" variant="outline" role="combobox" aria-expanded={open} className={cn('h-10 w-full justify-between rounded-lg px-3.5 font-normal shadow-xs', !field.value && 'text-muted-foreground')}>
                {field.value || 'Select a district'}
                <ChevronsUpDown className="opacity-50" />
              </Button>
            </FormControl>
          </PopoverTrigger>
          <PopoverContent className="w-[--radix-popover-trigger-width] min-w-64 p-0" align="start">
            <DistrictCommand value={field.value} onSelect={(d) => { field.onChange(d); setOpen(false); }} />
          </PopoverContent>
        </Popover>
        {description && <FormDescription>{description}</FormDescription>}
        <FormMessage />
      </FormItem>
    )} />
  );
}

function DistrictCommand({ value, onSelect, selected = [] }: { value?: string; onSelect: (d: string) => void; selected?: string[] }) {
  return (
    <Command>
      <CommandInput placeholder="Search districts…" />
      <CommandList className="max-h-72">
        <CommandEmpty>No district found.</CommandEmpty>
        {Object.entries(DISTRICTS_BY_REGION).map(([region, list]) => (
          <CommandGroup key={region} heading={region}>
            {list.map((d) => (
              <CommandItem key={d} value={d} onSelect={() => onSelect(d)}>
                <Check className={cn('size-4', value === d || selected.includes(d) ? 'opacity-100 text-brand-600' : 'opacity-0')} />
                {d}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </Command>
  );
}

/** Several districts, e.g. the districts an organisation serves. */
export function DistrictsMultiField<T extends FieldValues>({ control, name, label, description, optional, className }: BaseProps<T>) {
  const [open, setOpen] = useState(false);
  return (
    <FormField control={control} name={name} render={({ field }) => {
      const values: string[] = field.value ?? [];
      const toggle = (d: string) => field.onChange(values.includes(d) ? values.filter((x) => x !== d) : [...values, d].sort());
      return (
        <FormItem className={className}>
          <Label label={label} optional={optional} />
          <div className="rounded-lg border border-input bg-white p-2 shadow-xs">
            <div className="flex flex-wrap gap-1.5">
              {values.map((d) => (
                <span key={d} className="inline-flex items-center gap-1 rounded-md bg-brand-50 py-0.5 pr-1 pl-2 text-xs font-medium text-brand-800 ring-1 ring-brand-100">
                  {d}
                  <button type="button" onClick={() => toggle(d)} className="rounded p-0.5 hover:bg-brand-100" aria-label={`Remove ${d}`}><X className="size-3" /></button>
                </span>
              ))}
              <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                  <FormControl>
                    <Button type="button" variant="ghost" size="xs" className="text-brand-700">+ Add district</Button>
                  </FormControl>
                </PopoverTrigger>
                <PopoverContent className="w-64 p-0" align="start">
                  <DistrictCommand selected={values} onSelect={toggle} />
                </PopoverContent>
              </Popover>
            </div>
          </div>
          {description && <FormDescription>{description}</FormDescription>}
          <FormMessage />
        </FormItem>
      );
    }} />
  );
}

export const districtOptions = DISTRICTS.map((d) => ({ value: d, label: d }));

/**
 * Puts the API's field-level validation messages on the matching form fields.
 * Returns true when at least one field error was applied.
 */
export function applyServerErrors<T extends FieldValues>(form: UseFormReturn<T>, err: unknown, prefixMap: Record<string, string> = {}): boolean {
  if (!(err instanceof ApiError) || Object.keys(err.fieldErrors).length === 0) return false;
  let applied = false;
  for (const [path, message] of Object.entries(err.fieldErrors)) {
    const mapped = prefixMap[path] ?? path;
    try {
      form.setError(mapped as FieldPath<T>, { type: 'server', message }, { shouldFocus: !applied });
      applied = true;
    } catch {
      /* field not on this form */
    }
  }
  return applied;
}
