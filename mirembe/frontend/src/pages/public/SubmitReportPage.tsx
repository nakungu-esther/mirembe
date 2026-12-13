import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Check, CheckCircle2, Copy, Loader2, Lock, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { DistrictField, SelectField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import { Checkbox } from '@/components/ui/checkbox';
import { URGENCY } from '@/constants/status';
import { CATEGORIES } from '@/constants/categories';
import i18n from '@/i18n';
import { reportService, type SubmitReportInput } from '@/services/reportService';
import { api, ApiError, errorMessage, paged } from '@/services/api';
import { saveWaitingReport } from '@/offline/outbox';
import { useOnline } from '@/components/offline/OfflineBar';
import { useActionMutation } from '@/hooks/useActionMutation';
import { cn } from '@/lib/utils';
import type { Paged, SubmitReportResponse, SupportCategory } from '@/types/api';
import type { PublicOrganisationSummary } from '@/types/directory';
import { formatDateTime } from '@/utils/format';

const schema = z.object({
  categories: z.array(z.string()).min(1, 'Choose the kind of help needed').max(5, 'Choose at most five kinds of help'),
  district: z.string().min(2, 'Choose a district'),
  subcounty: z.string().trim().max(80),
  community: z.string().trim().min(2, 'Community or location is required').max(120),
  peopleAffected: z.string().trim().regex(/^\d+$/, 'Enter a number').refine((v) => Number(v) >= 1 && Number(v) <= 100000, 'Between 1 and 100,000'),
  urgency: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  description: z.string().trim().min(20, 'Please describe the situation in at least 20 characters').max(2000),
  reporterName: z.string().trim().max(120),
  reporterContact: z.string().trim().max(120),
  consent: z.boolean().refine((value) => value, 'Consent is required before this report can be shared with organisations that may help'),
  cboIds: z.array(z.string()).max(5, 'Choose at most five community organisations'),
  website: z.string(),
});
type Values = z.infer<typeof schema>;

const isCategory = (v: string | null): v is SupportCategory => !!v && CATEGORIES.some((c) => c.value === v);

export function SubmitReportPage() {
  const online = useOnline();
  const [params] = useSearchParams();
  const initial = params.get('category');
  const [submitted, setSubmitted] = useState<SubmitReportResponse | null>(null);
  const [savedOffline, setSavedOffline] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { categories: isCategory(initial) ? [initial] : [], district: '', subcounty: '', community: '', peopleAffected: '1', urgency: 'MEDIUM', description: '', reporterName: '', reporterContact: '', consent: false, cboIds: [], website: '' },
  });

  const cbos = useQuery({
    queryKey: ['report-cbos'],
    queryFn: async () => paged(await api.get<Paged<PublicOrganisationSummary>>('/directory/organizations', { params: { type: 'CBO', pageSize: 50 } })),
  });
  useEffect(() => {
    if (!cbos.data) return;
    const listed = new Set(cbos.data.data.map((cbo) => cbo.id));
    const chosen = form.getValues('cboIds').filter((id) => listed.has(id));
    if (chosen.length !== form.getValues('cboIds').length) form.setValue('cboIds', chosen);
  }, [cbos.data, form]);

  const submit = useActionMutation({
    mutationFn: async (v: Values) => {
      const input: SubmitReportInput = {
        categories: v.categories.filter(isCategory),
        district: v.district,
        subcounty: v.subcounty || undefined,
        community: v.community,
        peopleAffected: Number(v.peopleAffected),
        urgency: v.urgency,
        description: v.description,
        reporterName: v.reporterName || undefined,
        reporterContact: v.reporterContact || undefined,
        consent: true,
        cboIds: v.cboIds.length ? v.cboIds : undefined,
        language: (i18n.language ?? 'en').split('-')[0],
        website: v.website || undefined,
      };
      if (!navigator.onLine) {
        await saveWaitingReport(input);
        return null;
      }
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 8_000);
      try {
        return await reportService.submit(input, controller.signal);
      } catch (err) {
        const aborted = controller.signal.aborted || (err instanceof Error && err.name === 'CanceledError');
        if (aborted || (err instanceof ApiError && err.isNetwork)) {
          await saveWaitingReport(input);
          return null;
        }
        throw err;
      } finally {
        window.clearTimeout(timer);
      }
    },
    onSuccess: (res) => {
      if (!res) {
        setSavedOffline(true);
        window.scrollTo({ top: 0 });
        return;
      }
      setSubmitted(res);
      window.scrollTo({ top: 0 });
    },
    onError: (err) => {
      setFormError(applyServerErrors(form, err) ? null : errorMessage(err));
      return true;
    },
  });

  if (savedOffline) return <SavedOnPhone onAnother={() => { form.reset(); setSavedOffline(false); }} />;
  if (submitted) return <Confirmation result={submitted} onAnother={() => { form.reset(); setSubmitted(null); }} />;

  return (
    <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 md:py-12">
      <div className="grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div>
          <p className="eyebrow">Report a community need</p>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-ink sm:text-[2rem] sm:leading-tight">Tell us what is happening</h1>
          <p className="mt-3 max-w-xl text-ink-muted">Choose the community organisations that should receive this report. They do not have to be based in your district. They receive it straight away. An administrator still confirms the need before any NGO is asked. You do not need an account.</p>

          <Form {...form}>
            <form onSubmit={form.handleSubmit((v) => { setFormError(null); submit.mutate(v); })} noValidate className="surface mt-8 space-y-8 p-5 sm:p-6">
              <FormField control={form.control} name="categories" render={({ field }) => (
                <FormItem>
                  <FormLabel>What kind of help is needed?</FormLabel>
                  <p className="text-sm text-ink-muted">Choose every kind that applies, up to five.</p>
                  <div role="group" className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 sm:grid-cols-3">
                    {CATEGORIES.map((c) => {
                      const on = field.value.includes(c.value);
                      return (
                        <button key={c.value} type="button" aria-pressed={on} onClick={() => {
                          const next = on ? field.value.filter((id) => id !== c.value) : [...field.value, c.value].slice(0, 5);
                          field.onChange(next);
                        }}
                          className={cn('flex items-center gap-3 rounded-xl border bg-white p-3 text-left text-sm font-medium shadow-card transition-all',
                            on ? 'border-brand-500 bg-brand-50/60 text-ink ring-4 ring-brand-500/10' : 'border-mist-300 text-ink-muted hover:border-brand-200 hover:text-ink')}>
                          <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', on ? 'bg-brand-600 text-white' : 'bg-mist-100 text-brand-600')}><c.icon className="size-4" /></span>
                          <span className="leading-tight">{c.short}</span>
                          {on && <Check className="ml-auto size-4 text-brand-600" />}
                        </button>
                      );
                    })}
                  </div>
                  <FormMessage />
                </FormItem>
              )} />

              <div className="grid gap-5 sm:grid-cols-2">
                <DistrictField control={form.control} name="district" label="District" />
                <TextField control={form.control} name="subcounty" label="Subcounty" optional />
              </div>

              <FormField control={form.control} name="cboIds" render={({ field }) => {
                const listed = [...(cbos.data?.data ?? [])].sort((a, b) => a.name.localeCompare(b.name));
                const chosen = listed.filter((cbo) => field.value.includes(cbo.id));
                return (
                <FormItem>
                  <FormLabel>Select CBO</FormLabel>
                  <p className="text-sm text-ink-muted">Choose up to five community organisations. They do not have to be in your district. The administrator receives the report automatically.</p>
                  {cbos.isError ? <p className="text-sm text-red-800">The community organisations could not be loaded. You can still submit, and the administrator will choose.</p> : listed.length === 0 && !cbos.isLoading ? <p className="text-sm text-ink-subtle">No verified community organisation is listed yet. The administrator will choose.</p> : (
                    <FormControl>
                      <select
                        className="h-10 w-full rounded-lg border border-input bg-white px-3 text-sm text-ink shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-brand-600/15 disabled:cursor-not-allowed disabled:opacity-50"
                        value=""
                        disabled={cbos.isLoading || field.value.length >= 5}
                        onChange={(event) => {
                          const id = event.target.value;
                          if (!id || field.value.includes(id) || field.value.length >= 5) return;
                          field.onChange([...field.value, id]);
                        }}
                      >
                        <option value="">{cbos.isLoading ? 'Looking for community organisations…' : 'Select CBO'}</option>
                        {listed.map((cbo) => (
                          <option key={cbo.id} value={cbo.id} disabled={field.value.includes(cbo.id)}>
                            {cbo.name} · {cbo.district}
                          </option>
                        ))}
                      </select>
                    </FormControl>
                  )}
                  {chosen.length > 0 && (
                    <ul className="space-y-1 text-sm text-ink">
                      {chosen.map((cbo) => (
                        <li key={cbo.id} className="flex items-center justify-between gap-3 rounded-lg border border-mist-300 bg-white px-3 py-2">
                          <span>{cbo.name} · {cbo.district}</span>
                          <button type="button" className="text-xs font-medium text-brand-700" onClick={() => field.onChange(field.value.filter((id) => id !== cbo.id))}>Remove</button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <FormMessage />
                </FormItem>
                );
              }} />

              <div className="grid gap-5 sm:grid-cols-2">
                <TextField control={form.control} name="community" label="Parish, community or village" placeholder="e.g. Kisenyi II, Rubaga" />
                <SelectField control={form.control} name="urgency" label="How urgent is it?" options={(Object.keys(URGENCY) as (keyof typeof URGENCY)[]).map((value) => ({ value, label: URGENCY[value].label }))} />
              </div>

              <div className="space-y-5">
                <TextareaField control={form.control} name="description" label="What is happening and what help is needed?" rows={6} maxLength={2000}
                  placeholder="Who is affected, what they need, and anything that makes it urgent." description="Please do not include anyone's full name here." />
                <TextField control={form.control} name="peopleAffected" label="How many people are affected?" inputMode="numeric" className="sm:w-56" />
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <TextField control={form.control} name="reporterName" label="Your name" optional autoComplete="name" />
                <TextField control={form.control} name="reporterContact" label="Phone or email" optional autoComplete="tel" />
              </div>
              <FormField control={form.control} name="consent" render={({ field }) => (
                <FormItem>
                  <div className="flex items-start gap-2">
                    <FormControl><Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} className="mt-0.5" /></FormControl>
                    <FormLabel className="font-normal">I agree that this report may be shared with the community organisation and service providers asked to help. It is not verified until an administrator reviews it.</FormLabel>
                  </div>
                  <FormMessage />
                </FormItem>
              )} />

              {/* Honeypot: hidden from people, filled by bots. */}
              <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <FormField control={form.control} name="website" render={({ field }) => (
                  <FormItem><FormLabel>Website</FormLabel><FormControl><input tabIndex={-1} autoComplete="off" {...field} /></FormControl></FormItem>
                )} />
              </div>

              {formError && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-100">{formError}</p>}

              <div className="flex flex-col-reverse gap-3 border-t border-mist-300 pt-6 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-2 text-sm text-ink-muted"><Lock className="size-4 text-brand-500" /> {online ? 'Your report is sent securely.' : 'No connection. The report stays on this phone and sends when there is one.'}</p>
                <Button type="submit" size="lg" disabled={submit.isPending}>
                  {submit.isPending ? <><Loader2 className="animate-spin" /> Submitting…</> : <>Submit report <ArrowRight /></>}
                </Button>
              </div>
            </form>
          </Form>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="surface p-6">
            <h2 className="font-semibold">What happens next</h2>
            <ol className="mt-4 space-y-4 text-sm">
              {['You receive a reference number.', 'The community organisations you chose are notified.', 'An administrator confirms the need.', 'The organisation that accepts can then send it to an NGO or a rehabilitation centre, depending on the help needed.'].map((t, i) => (
                <li key={t} className="flex gap-3"><span className="tabular grid size-6 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{i + 1}</span><span className="text-ink-muted">{t}</span></li>
              ))}
            </ol>
          </div>
          <div className="rounded-2xl bg-amber-50 p-5 text-sm text-amber-800 ring-1 ring-amber-100">
            <p className="font-semibold">In an emergency</p>
            <p className="mt-1">If someone is in immediate danger, contact the police or emergency services first.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function SavedOnPhone({ onAnother }: { onAnother: () => void }) {
  return (
    <div className="mx-auto max-w-2xl px-5 py-12 sm:px-8 md:py-24">
      <div className="surface p-8 sm:p-12">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Saved on this phone</h1>
        <p className="mt-3 text-ink-muted">There is no connection, so this report has not been sent. It stays on this phone and sends the next time Mirembe is opened with a connection. There is no reference number until the server receives it. Keep this phone, and open Mirembe again when you have data.</p>
        <div className="mt-8">
          <Button variant="outline" onClick={onAnother}>Write another report</Button>
        </div>
      </div>
    </div>
  );
}

function Confirmation({ result, onAnother }: { result: SubmitReportResponse; onAnother: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.referenceNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy. Please write the number down.');
    }
  };
  return (
    <div className="mx-auto max-w-2xl px-5 py-12 sm:px-8 md:py-24">
      <div className="surface animate-fade-up p-8 text-center shadow-raised sm:p-12">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-brand-50 text-brand-600 ring-8 ring-brand-50/50"><CheckCircle2 className="size-8" /></span>
        <h1 className="mt-6 text-2xl font-bold tracking-tight sm:text-3xl">Thank you. Your report was received.</h1>
        <p className="mt-2 text-ink-muted">Submitted {formatDateTime(result.submittedAt)}. Keep the reference number and the tracking code. Both are needed to follow progress, and the code is not shown again.</p>
        <div className="mx-auto mt-8 flex max-w-sm items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50/50 py-4 pr-3 pl-6">
          <span className="tabular text-2xl font-bold tracking-wider text-brand-800">{result.referenceNumber}</span>
          <Button variant="outline" size="sm" onClick={copy}>{copied ? <><Check /> Copied</> : <><Copy /> Copy</>}</Button>
        </div>
        <p className="mt-4 text-sm text-ink-muted">Tracking code <span className="font-semibold tracking-wider text-ink">{result.trackingCode}</span></p>
        <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild><Link to={`/track?ref=${result.referenceNumber}&code=${result.trackingCode}`}><Search /> Track this report</Link></Button>
          <Button variant="outline" onClick={onAnother}>Report another need</Button>
        </div>
      </div>
    </div>
  );
}
