import { useEffect, useId, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { BeneficiaryFilter, DistrictFilter, ServiceCategorySelector, UrgencyFilter } from './Filters';
import { cn } from '@/lib/utils';
import type { BeneficiaryGroup, SearchUrgency, ServiceCategoryKey } from '@/types/directory';

export interface SupportSearchValues {
  search?: string;
  category?: ServiceCategoryKey;
  district?: string;
  beneficiary?: BeneficiaryGroup;
  urgency?: SearchUrgency;
}

export const KEYWORD_MIN = 2;
export const KEYWORD_MAX = 100;

/** Contact details a visitor may leave so the matching organisations can get back to them. */
export interface SupportContact { name?: string; phone?: string; email?: string; message?: string }

const PHONE = /^[+\d][\d\s()-]{5,}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Checks the contact section. Returns field errors; empty when it can be sent (or was left blank). */
export function contactErrors(c: SupportContact, consent: boolean): Partial<Record<'phone' | 'email' | 'consent', string>> {
  const e: Partial<Record<'phone' | 'email' | 'consent', string>> = {};
  if (!c.phone && !c.email) e.phone = 'Give a phone number or an email address so they can reach you.';
  if (c.phone && !PHONE.test(c.phone)) e.phone = 'Enter a valid phone number.';
  if (c.email && !EMAIL.test(c.email)) e.email = 'Enter a valid email address.';
  if (!consent) e.consent = 'Tick the box to let the organisations contact you.';
  return e;
}

/** Checks the keyword; returns an error message, or null when it can be searched. */
export function keywordError(keyword: string): string | null {
  const k = keyword.trim();
  if (k.length > 0 && k.length < KEYWORD_MIN) return `Enter at least ${KEYWORD_MIN} characters, or leave this empty.`;
  if (k.length > KEYWORD_MAX) return `Use ${KEYWORD_MAX} characters or fewer.`;
  return null;
}

/**
 * Find Support form: keyword, category, district and, unless `preferences` is false, who the support
 * is for and how soon it is needed. Every field is optional. Used on the landing page, the Find Support
 * page and (without preferences) the map. Submitting only searches: it never creates a report.
 */
export function FindSupportSearch({ initial, onSearch, onContact, variant = 'hero', preferences = true, className }: {
  initial?: SupportSearchValues; onSearch: (v: SupportSearchValues) => void; variant?: 'hero' | 'bar'; preferences?: boolean; className?: string;
  /**
   * When given, the form offers an optional contact section. On submit with contact details filled
   * in, this is called once with them; it resolves true when they were sent (the fields then clear).
   */
  onContact?: (contact: SupportContact, search: SupportSearchValues) => Promise<boolean>;
}) {
  const id = useId();
  const [search, setSearch] = useState(initial?.search ?? '');
  const [category, setCategory] = useState(initial?.category);
  const [district, setDistrict] = useState(initial?.district);
  const [beneficiary, setBeneficiary] = useState(initial?.beneficiary);
  const [urgency, setUrgency] = useState(initial?.urgency);
  const [error, setError] = useState<string | null>(null);
  const [contact, setContact] = useState<SupportContact>({});
  const [consent, setConsent] = useState(false);
  const [contactProblems, setContactProblems] = useState<ReturnType<typeof contactErrors>>({});
  const [sending, setSending] = useState(false);
  const setField = (k: keyof SupportContact) => (e: React.ChangeEvent<HTMLInputElement>) => setContact((c) => ({ ...c, [k]: e.target.value }));

  // Follow outside changes (e.g. the visitor clears filters elsewhere on the page).
  useEffect(() => {
    setSearch(initial?.search ?? '');
    setCategory(initial?.category);
    setDistrict(initial?.district);
    setBeneficiary(initial?.beneficiary);
    setUrgency(initial?.urgency);
    setError(null);
  }, [initial?.search, initial?.category, initial?.district, initial?.beneficiary, initial?.urgency]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = keywordError(search);
    setError(problem);
    const trimmed: SupportContact = {
      name: contact.name?.trim() || undefined, phone: contact.phone?.trim() || undefined,
      email: contact.email?.trim() || undefined, message: contact.message?.trim() || undefined,
    };
    const wantsContact = !!onContact && (Object.values(trimmed).some(Boolean) || consent);
    const problems = wantsContact ? contactErrors(trimmed, consent) : {};
    setContactProblems(problems);
    if (problem || Object.keys(problems).length) return;
    const values: SupportSearchValues = { search: search.trim() || undefined, category, district, ...(preferences && { beneficiary, urgency }) };
    onSearch(values);
    if (wantsContact && onContact) {
      setSending(true);
      try {
        if (await onContact(trimmed, values)) { setContact({}); setConsent(false); }
      } finally {
        setSending(false);
      }
    }
  };

  const hero = variant === 'hero';
  const labelClass = cn('mb-1.5 block text-xs font-semibold text-ink-muted', hero ? 'px-1' : 'sr-only');
  return (
    <form
      role="search"
      aria-label="Find support"
      noValidate
      onSubmit={(e) => void submit(e)}
      className={cn(
        'grid gap-3',
        hero && 'rounded-xl bg-white p-3 shadow-overlay ring-1 ring-mist-300 sm:p-4',
        preferences
          ? 'sm:grid-cols-2 lg:grid-cols-6 lg:gap-2'
          : hero ? 'lg:grid-cols-[1.5fr_1fr_1fr_auto] lg:gap-2' : 'lg:grid-cols-[1.6fr_1fr_1fr_auto]',
        className,
      )}
    >
      <div className={cn(preferences && 'sm:col-span-2')}>
        <label htmlFor={`${id}-q`} className={labelClass}>What do you need?</label>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-subtle" />
          <Input id={`${id}-q`} type="search" value={search} maxLength={KEYWORD_MAX}
            onChange={(e) => { setSearch(e.target.value); if (error) setError(keywordError(e.target.value)); }}
            aria-invalid={!!error} aria-describedby={error ? `${id}-q-error` : undefined}
            placeholder="Service or organisation, e.g. school fees" className="pl-10" />
        </div>
        {error && <p id={`${id}-q-error`} role="alert" className="mt-1 px-1 text-xs text-destructive">{error}</p>}
      </div>
      <div className={cn(preferences && 'lg:col-span-2')}>
        <label htmlFor={`${id}-c`} className={labelClass}>Support category</label>
        <ServiceCategorySelector id={`${id}-c`} value={category} onChange={setCategory} />
      </div>
      <div className={cn(preferences && 'lg:col-span-2')}>
        <label htmlFor={`${id}-d`} className={labelClass}>District</label>
        <DistrictFilter id={`${id}-d`} value={district} onChange={setDistrict} />
      </div>
      {preferences && (
        <>
          <div className="lg:col-span-2">
            <label htmlFor={`${id}-b`} className={labelClass}>Who is it for?</label>
            <BeneficiaryFilter id={`${id}-b`} value={beneficiary} onChange={setBeneficiary} />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor={`${id}-u`} className={labelClass}>How soon?</label>
            <UrgencyFilter id={`${id}-u`} value={urgency} onChange={setUrgency} />
          </div>
        </>
      )}
      <Button type="submit" size={hero ? 'lg' : 'default'} disabled={sending} className={cn('h-auto min-h-11 w-full whitespace-normal sm:w-auto', hero && 'sm:self-end lg:px-6', preferences && 'sm:col-span-2 sm:self-end')}>
        {sending ? <Loader2 className="animate-spin" /> : <Search />} {preferences ? 'Find available support' : 'Find organisations'}
      </Button>
      {onContact && (
        <fieldset className="grid gap-3 border-t border-mist-200 pt-3 sm:col-span-2 sm:grid-cols-2 lg:col-span-6 lg:grid-cols-4 lg:gap-2">
          <legend className="float-left mb-1 w-full px-1 text-xs font-semibold text-ink-muted sm:col-span-2 lg:col-span-4">
            Want organisations to contact you? <span className="font-normal text-ink-subtle">(optional)</span>
          </legend>
          <div>
            <label htmlFor={`${id}-cn`} className={labelClass}>Your name</label>
            <Input id={`${id}-cn`} value={contact.name ?? ''} onChange={setField('name')} maxLength={120} autoComplete="name" />
          </div>
          <div>
            <label htmlFor={`${id}-cp`} className={labelClass}>Phone</label>
            <Input id={`${id}-cp`} type="tel" value={contact.phone ?? ''} onChange={setField('phone')} maxLength={30} autoComplete="tel"
              aria-invalid={!!contactProblems.phone} aria-describedby={contactProblems.phone ? `${id}-cp-error` : undefined} placeholder="+256 7…" />
            {contactProblems.phone && <p id={`${id}-cp-error`} role="alert" className="mt-1 px-1 text-xs text-destructive">{contactProblems.phone}</p>}
          </div>
          <div>
            <label htmlFor={`${id}-ce`} className={labelClass}>Email</label>
            <Input id={`${id}-ce`} type="email" value={contact.email ?? ''} onChange={setField('email')} maxLength={200} autoComplete="email"
              aria-invalid={!!contactProblems.email} aria-describedby={contactProblems.email ? `${id}-ce-error` : undefined} />
            {contactProblems.email && <p id={`${id}-ce-error`} role="alert" className="mt-1 px-1 text-xs text-destructive">{contactProblems.email}</p>}
          </div>
          <div>
            <label htmlFor={`${id}-cm`} className={labelClass}>Short message</label>
            <Input id={`${id}-cm`} value={contact.message ?? ''} onChange={setField('message')} maxLength={500} placeholder="e.g. best time to call" />
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <label className="flex items-start gap-2 px-1 text-xs text-ink-muted">
              <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" aria-invalid={!!contactProblems.consent} />
              <span>I agree that the organisations matching my search (up to 25) may contact me using these details. This is not a report to Mirembe.</span>
            </label>
            {contactProblems.consent && <p role="alert" className="mt-1 px-1 text-xs text-destructive">{contactProblems.consent}</p>}
          </div>
        </fieldset>
      )}
    </form>
  );
}
