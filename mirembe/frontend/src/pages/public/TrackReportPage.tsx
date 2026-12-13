import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Check, FileQuestion, Loader2, MapPin, Search, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CategoryTag } from '@/components/common/CategoryTag';
import { ErrorState } from '@/components/common/ErrorState';
import { reportService } from '@/services/reportService';
import { ApiError } from '@/services/api';
import { cn } from '@/lib/utils';
import { formatDate, formatRelative } from '@/utils/format';

/** The stages the API reports, in order. "Closed" (rejected) is shown separately. */
const STAGES = ['Received', 'Under review', 'With a local organisation', 'Need confirmed', 'Support being arranged', 'Support delivered'];
const PATTERN = /^MIR-\d{4}-\d{5,}$/;

export function TrackReportPage() {
  const [params, setParams] = useSearchParams();
  const ref = (params.get('ref') ?? '').toUpperCase();
  const code = params.get('code') ?? '';
  const [text, setText] = useState(ref);
  const [codeText, setCodeText] = useState(code);
  const [formatError, setFormatError] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ['track', ref, code],
    queryFn: () => reportService.track(ref, code || undefined),
    enabled: PATTERN.test(ref),
    retry: false,
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim().toUpperCase();
    if (!PATTERN.test(value)) {
      setFormatError('Reference numbers look like MIR-2026-00001.');
      return;
    }
    setFormatError(null);
    setParams({ ref: value, ...(codeText.trim() ? { code: codeText.trim().toUpperCase() } : {}) });
  };

  const notFound = q.error instanceof ApiError && q.error.isNotFound;

  return (
    <div className="mx-auto max-w-3xl px-5 py-14 sm:px-8 md:py-14">
      <div className="text-center">
        <p className="eyebrow">Track a report</p>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-ink sm:text-[2rem] sm:leading-tight">Where is my report?</h1>
        <p className="mt-3 text-ink-muted">Enter the reference number and the tracking code from the confirmation. Reports made before tracking codes existed can still be checked with the reference alone.</p>
      </div>

      <form onSubmit={onSubmit} className="mx-auto mt-8 flex max-w-lg flex-col gap-2" noValidate>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-subtle" />
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="MIR-2026-00001" aria-label="Reference number" aria-invalid={!!formatError}
              className="tabular h-12 pl-10 text-base tracking-wide uppercase" autoFocus={!ref} />
          </div>
          <Input value={codeText} onChange={(e) => setCodeText(e.target.value)} placeholder="Tracking code" aria-label="Tracking code" className="h-12 uppercase tracking-wider sm:w-40" />
          <Button type="submit" size="lg" className="h-12" disabled={q.isFetching}>{q.isFetching ? <Loader2 className="animate-spin" /> : 'Track'}</Button>
        </div>
      </form>
      {formatError && <p role="alert" className="mt-2 text-center text-sm text-red-700">{formatError}</p>}

      <div className="mt-10">
        {q.isFetching && !q.data ? (
          <div className="h-64 animate-pulse rounded-2xl bg-white/70" />
        ) : notFound ? (
          <div className="surface p-8 text-center">
            <FileQuestion className="mx-auto size-10 text-ink-subtle" />
            <h2 className="mt-4 font-semibold">No report found for {ref}</h2>
            <p className="mt-1 text-sm text-ink-muted">Check the reference and the tracking code. A wrong code looks the same as an unknown report.</p>
          </div>
        ) : q.error ? (
          <div className="rounded-2xl border border-mist-300 bg-white shadow-card"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></div>
        ) : q.data ? (
          <Result data={q.data} />
        ) : null}
      </div>

      {!ref && (
        <p className="mt-6 text-center text-sm text-ink-muted">Don’t have a reference number? <Link to="/report" className="font-semibold text-brand-700 hover:underline">Report a need</Link></p>
      )}
    </div>
  );
}

function Result({ data }: { data: NonNullable<Awaited<ReturnType<typeof reportService.track>>> }) {
  const closed = data.stage === 'Closed';
  const current = STAGES.indexOf(data.stage);
  return (
    <article className="surface animate-fade-up overflow-hidden shadow-raised">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-mist-200 bg-mist-50 px-6 py-5 sm:px-8">
        <div>
          <p className="text-xs font-medium tracking-wide text-ink-subtle uppercase">Reference</p>
          <p className="tabular mt-0.5 text-xl font-bold tracking-wide text-brand-800">{data.referenceNumber}</p>
        </div>
        <div className="text-right text-sm text-ink-muted">
          <p>Submitted {formatDate(data.submittedAt)}</p>
          <p>Updated {formatRelative(data.lastUpdatedAt)}</p>
        </div>
      </header>
      <div className="px-6 py-6 sm:px-8">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-muted">
          <CategoryTag category={data.category} />
          <span>{data.district}</span>
        </div>
        {data.name && <p className="mt-4 text-sm text-ink">This report is for <span className="font-semibold">{data.name}</span>.</p>}
        <div className={cn('mt-6 rounded-2xl p-5', closed ? 'bg-mist-100 ring-1 ring-mist-300' : 'bg-brand-50 ring-1 ring-brand-100')}>
          <p className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Current stage</p>
          <p className={cn('mt-1 text-lg font-semibold', closed ? 'text-ink' : 'text-brand-800')}>{data.stage}</p>
          <p className="mt-1 text-sm text-ink-muted">{data.description}</p>
        </div>
        {closed ? (
          <div className="mt-6 flex items-center gap-3 text-sm text-ink-muted">
            <XCircle className="size-5 text-ink-subtle" /> This report was closed. <Link to="/report" className="font-semibold text-brand-700 hover:underline">Submit a new report <ArrowRight className="inline size-3.5" /></Link>
          </div>
        ) : (
          <ol className="mt-8 space-y-0">
            {STAGES.map((s, i) => {
              const done = i < current || (i === current && i === STAGES.length - 1);
              const active = i === current && !done;
              return (
                <li key={s} className="relative flex gap-4 pb-6 last:pb-0">
                  {i < STAGES.length - 1 && <span aria-hidden className={cn('absolute top-7 left-[13px] h-[calc(100%-1.25rem)] w-0.5', i < current ? 'bg-brand-500' : 'bg-mist-300')} />}
                  <span className={cn('relative z-10 grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ring-4 ring-white',
                    done ? 'bg-brand-600 text-white' : active ? 'bg-white text-brand-700 ring-2 ring-brand-600' : 'bg-mist-200 text-ink-subtle')}>
                    {done ? <Check className="size-3.5" /> : i + 1}
                  </span>
                  <span className={cn('pt-1 text-sm', done || active ? 'font-semibold text-ink' : 'text-ink-subtle')}>
                    {s}{active && <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-800 ring-1 ring-brand-100">Now</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        {(data.acceptedBy?.length ?? 0) > 0 && (
          <div className="mt-8 rounded-2xl border border-mist-200 bg-white p-5">
            <p className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">Who accepted</p>
            <ul className="mt-3 space-y-4">
              {data.acceptedBy!.map((org) => (
                <li key={org.id ?? org.name}>
                  <p className="font-semibold text-ink">{org.name}</p>
                  <p className="mt-1 flex items-start gap-1.5 text-sm text-ink-muted">
                    <MapPin className="mt-0.5 size-3.5 shrink-0" />
                    <span>{org.address ? `${org.address}, ${org.district}` : `Based in ${org.district}`}</span>
                  </p>
                  {org.id && (
                    <Link to={`/organisations/${org.id}`} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
                      Where to find them <ArrowRight className="size-3.5" />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
}
