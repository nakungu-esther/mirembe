import type { Control, FieldPath, FieldValues } from 'react-hook-form';
import { Check, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { DistrictsMultiField, SelectField, TextareaField, TextField } from '@/components/forms/fields';
import { ASSISTANCE_TYPES, AVAILABILITY, TARGET_BENEFICIARIES } from '@/constants/directory';
import { cn } from '@/lib/utils';

/** The string-only shape a service has while it is being edited. */
export interface ServiceFormValue {
  category: string;
  name: string;
  description: string;
  assistanceType: string;
  eligibility: string;
  districtsServed: string[];
  targetBeneficiaries: string[];
  availability: string;
  capacity: string;
  referralRequirements: string;
  applicationInstructions: string;
}

export const emptyService = (category: string): ServiceFormValue => ({
  category, name: '', description: '', assistanceType: '', eligibility: '', districtsServed: [], targetBeneficiaries: [],
  availability: '', capacity: '', referralRequirements: '', applicationInstructions: '',
});

/**
 * One repeatable service card. `prefix` is the field path of this service in the form,
 * e.g. "services.2", so the card works inside any form that holds a services array.
 */
export function ServiceRegistrationForm<T extends FieldValues>({ control, prefix, number, onRemove }: {
  control: Control<T>; prefix: string; number: number; onRemove?: () => void;
}) {
  const f = (name: keyof ServiceFormValue) => `${prefix}.${name}` as FieldPath<T>;
  return (
    <div className="rounded-2xl border border-cream-300 bg-white p-5 shadow-card">
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm font-semibold text-forest-900">Service {number}</p>
        {onRemove && <Button type="button" variant="ghost" size="xs" onClick={onRemove} className="text-red-700 hover:bg-red-50 hover:text-red-800"><Trash2 /> Remove</Button>}
      </div>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField control={control} name={f('name')} label="Service name" placeholder="e.g. Secondary school bursaries" />
          <SelectField control={control} name={f('assistanceType')} label="Type of assistance" options={ASSISTANCE_TYPES.map((a) => ({ value: a, label: a }))} />
        </div>
        <TextareaField control={control} name={f('description')} label="What the service provides" rows={3} maxLength={1000} />
        <TextareaField control={control} name={f('eligibility')} label="Eligibility requirements" rows={2} maxLength={600} placeholder="Who qualifies, e.g. orphans aged 12–18 living in Gulu" />
        <TargetBeneficiariesField control={control} name={f('targetBeneficiaries')} />
        <DistrictsMultiField control={control} name={f('districtsServed')} label="Districts where this service is offered" />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField control={control} name={f('availability')} label="Current availability" options={AVAILABILITY.map((a) => ({ value: a.value, label: a.label }))} />
          <TextField control={control} name={f('capacity')} label="Places available" optional inputMode="numeric" placeholder="If known" />
        </div>
        <TextareaField control={control} name={f('applicationInstructions')} label="How to apply or make contact" rows={2} maxLength={600} placeholder="e.g. Visit our office on weekdays with a letter from the LC1 chairperson" />
        <TextareaField control={control} name={f('referralRequirements')} label="Referral requirements" optional rows={2} maxLength={600} placeholder="e.g. Referral from a health centre is required" />
      </div>
    </div>
  );
}

function TargetBeneficiariesField<T extends FieldValues>({ control, name }: { control: Control<T>; name: FieldPath<T> }) {
  return (
    <FormField control={control} name={name} render={({ field }) => {
      const values: string[] = field.value ?? [];
      const toggle = (v: string) => field.onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
      return (
        <FormItem>
          <FormLabel>Target beneficiaries</FormLabel>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Target beneficiaries">
            {TARGET_BENEFICIARIES.map((b) => {
              const on = values.includes(b);
              return (
                <button key={b} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(b)}
                  className={cn('inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm ring-1 transition-colors', on ? 'bg-forest-600 text-white ring-forest-600' : 'bg-white text-forest-900 ring-cream-300 hover:ring-forest-300')}>
                  {on && <Check className="size-3.5" />}{b}
                </button>
              );
            })}
          </div>
          <FormMessage />
        </FormItem>
      );
    }} />
  );
}
