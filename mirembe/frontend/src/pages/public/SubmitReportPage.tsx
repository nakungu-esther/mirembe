import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Check, CheckCircle2, Copy, Loader2, Lock, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { DistrictField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import { CATEGORIES } from '@/constants/categories';
import { reportService } from '@/services/reportService';
import { errorMessage } from '@/services/api';
import { useActionMutation } from '@/hooks/useActionMutation';
import { cn } from '@/lib/utils';
import type { SubmitReportResponse, SupportCategory } from '@/types/api';
import { formatDateTime } from '@/utils/format';

const schema = z.object({
  category: z.string().min(1, 'Choose the kind of help needed'),
  district: z.string().min(2, 'Choose a district'),
  community: z.string().trim().min(2, 'Community or location is required').max(120),
  peopleAffected: z.string().trim().regex(/^\d+$/, 'Enter a number').refine((v) => Number(v) >= 1 && Number(v) <= 100000, 'Between 1 and 100,000'),
  description: z.string().trim().min(20, 'Please describe the situation in at least 20 characters').max(2000),
  reporterName: z.string().trim().max(120),
  reporterContact: z.string().trim().max(120),
  website: z.string(),
});
type Values = z.infer<typeof schema>;

const isCategory = (v: string | null): v is SupportCategory => !!v && CATEGORIES.some((c) => c.value === v);

export function SubmitReportPage() {
  const [params] = useSearchParams();
  const initial = params.get('category');
  const [submitted, setSubmitted] = useState<SubmitReportResponse | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { category: isCategory(initial) ? initial : '', district: '', community: '', peopleAffected: '1', description: '', reporterName: '', reporterContact: '', website: '' },
  });

  const submit = useActionMutation({
    mutationFn: (v: Values) =>
      reportService.submit({
        category: v.category as SupportCategory,
        district: v.district,
        community: v.community,
        peopleAffected: Number(v.peopleAffected),
        description: v.description,
        reporterName: v.reporterName || undefined,
        reporterContact: v.reporterContact || undefined,
        website: v.website || undefined,
      }),
    onSuccess: (res) => {
      setSubmitted(res);
      window.scrollTo({ top: 0 });
    },
    onError: (err) => {
      setFormError(applyServerErrors(form, err) ? null : errorMessage(err));
      return true;
    },
  });

  if (submitted) return <Confirmation result={submitted} onAnother={() => { form.reset(); setSubmitted(null); }} />;

  return (
    <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 md:py-16">
      <div className="grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div>
          <p className="eyebrow">Report a community need</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-forest-800 sm:text-4xl">Tell us what is happening</h1>
          <p className="mt-3 max-w-xl text-ink-muted">An administrator reviews every report and passes it to a community organisation nearby. You do not need an account.</p>

          <Form {...form}>
            <form onSubmit={form.handleSubmit((v) => { setFormError(null); submit.mutate(v); })} noValidate className="mt-10 space-y-10">
              <Section n={1} title="What kind of help is needed?">
                <FormField control={form.control} name="category" render={({ field }) => (
                  <FormItem>
                    <FormLabel className="sr-only">Category</FormLabel>
                    <div role="radiogroup" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {CATEGORIES.map((c) => {
                        const on = field.value === c.value;
                        return (
                          <button key={c.value} type="button" role="radio" aria-checked={on} onClick={() => field.onChange(c.value)}
                            className={cn('flex items-center gap-3 rounded-xl border bg-white p-3 text-left text-sm font-medium transition-all',
                              on ? 'border-forest-500 bg-forest-50/60 text-forest-900 ring-4 ring-forest-500/10' : 'border-cream-300 text-ink-muted hover:border-forest-200 hover:text-forest-900')}>
                            <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', on ? 'bg-forest-600 text-white' : 'bg-cream-100 text-forest-600')}><c.icon className="size-4" /></span>
                            <span className="leading-tight">{c.short}</span>
                            {on && <Check className="ml-auto size-4 text-forest-600" />}
                          </button>
                        );
                      })}
                    </div>
                    <FormMessage />
                  </FormItem>
                )} />
              </Section>

              <Section n={2} title="Where is it?">
                <div className="grid gap-5 sm:grid-cols-2">
                  <DistrictField control={form.control} name="district" label="District" />
                  <TextField control={form.control} name="community" label="Community, village or area" placeholder="e.g. Kisenyi II, Rubaga" />
                </div>
              </Section>

              <Section n={3} title="Describe the situation">
                <div className="space-y-5">
                  <TextareaField control={form.control} name="description" label="What is happening and what help is needed?" rows={6} maxLength={2000}
                    placeholder="Who is affected, what they need, and anything that makes it urgent." description="Please do not include anyone's full name here." />
                  <TextField control={form.control} name="peopleAffected" label="How many people are affected?" inputMode="numeric" className="sm:w-56" />
                </div>
              </Section>

              <Section n={4} title="Your details" hint="Optional. Only the people handling the case can see them.">
                <div className="grid gap-5 sm:grid-cols-2">
                  <TextField control={form.control} name="reporterName" label="Your name" optional autoComplete="name" />
                  <TextField control={form.control} name="reporterContact" label="Phone or email" optional autoComplete="tel" />
                </div>
              </Section>

              {/* Honeypot: hidden from people, filled by bots. */}
              <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <FormField control={form.control} name="website" render={({ field }) => (
                  <FormItem><FormLabel>Website</FormLabel><FormControl><input tabIndex={-1} autoComplete="off" {...field} /></FormControl></FormItem>
                )} />
              </div>

              {formError && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-100">{formError}</p>}

              <div className="flex flex-col-reverse gap-3 border-t border-cream-300 pt-6 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-2 text-sm text-ink-muted"><Lock className="size-4 text-forest-500" /> Your report is sent securely.</p>
                <Button type="submit" size="lg" disabled={submit.isPending}>
                  {submit.isPending ? <><Loader2 className="animate-spin" /> Submitting…</> : <>Submit report <ArrowRight /></>}
                </Button>
              </div>
            </form>
          </Form>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-cream-300 bg-white p-6 shadow-card">
            <h2 className="font-semibold">What happens next</h2>
            <ol className="mt-4 space-y-4 text-sm">
              {['You receive a reference number.', 'An administrator reviews the report.', 'A local organisation verifies the need.', 'NGOs are asked to help.'].map((t, i) => (
                <li key={t} className="flex gap-3"><span className="tabular grid size-6 shrink-0 place-items-center rounded-full bg-forest-50 text-xs font-semibold text-forest-700">{i + 1}</span><span className="text-ink-muted">{t}</span></li>
              ))}
            </ol>
          </div>
          <div className="rounded-2xl bg-ember-50 p-5 text-sm text-ember-800 ring-1 ring-ember-100">
            <p className="font-semibold">In an emergency</p>
            <p className="mt-1">If someone is in immediate danger, contact the police or emergency services first.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="flex items-center gap-3">
        <span className="tabular grid size-7 place-items-center rounded-full bg-forest-600 text-xs font-bold text-white">{n}</span>
        <span className="text-lg font-semibold text-forest-900">{title}</span>
      </legend>
      {hint && <p className="mt-1 ml-10 text-sm text-ink-muted">{hint}</p>}
      <div className="mt-5">{children}</div>
    </fieldset>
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
    <div className="mx-auto max-w-2xl px-5 py-16 sm:px-8 md:py-24">
      <div className="animate-fade-up rounded-3xl border border-cream-300 bg-white p-8 text-center shadow-raised sm:p-12">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-forest-50 text-forest-600 ring-8 ring-forest-50/50"><CheckCircle2 className="size-8" /></span>
        <h1 className="mt-6 text-2xl font-bold tracking-tight sm:text-3xl">Thank you. Your report was received.</h1>
        <p className="mt-2 text-ink-muted">Submitted {formatDateTime(result.submittedAt)}. Keep this reference number to follow its progress.</p>
        <div className="mx-auto mt-8 flex max-w-sm items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-forest-200 bg-forest-50/50 py-4 pr-3 pl-6">
          <span className="tabular text-2xl font-bold tracking-wider text-forest-800">{result.referenceNumber}</span>
          <Button variant="outline" size="sm" onClick={copy}>{copied ? <><Check /> Copied</> : <><Copy /> Copy</>}</Button>
        </div>
        <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild><Link to={`/track?ref=${result.referenceNumber}`}><Search /> Track this report</Link></Button>
          <Button variant="outline" onClick={onAnother}>Report another need</Button>
        </div>
      </div>
    </div>
  );
}
