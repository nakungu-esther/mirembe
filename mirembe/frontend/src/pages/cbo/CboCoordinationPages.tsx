import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Activity, ArrowLeft, ArrowRight, Check, CheckCircle2, HandHeart, Layers, Mail, MapPin, Phone, Search, Send, Sparkles, Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Progress } from '@/components/ui/progress';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable, Pagination } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { districtOptions } from '@/components/forms/fields';
import { RefLink } from '@/components/requests/RequestParts';
import { CATEGORIES, categoryLabel } from '@/constants/categories';
import { INTERVENTION_STATUS, REFERRAL_STATUS, REQUEST_STATUS, URGENCY } from '@/constants/status';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { cboReferralService, cboService } from '@/services/cboService';
import { ApiError } from '@/services/api';
import { cn } from '@/lib/utils';
import type { CboInterventionListItem, EligibleNgo, InterventionStatus, SupportCategory, SupportRequestDetail, SupportRequestStatus } from '@/types/api';
import { formatNumber, formatRelative, pluralize } from '@/utils/format';
import { cboKeys } from './CboCasesPages';

const DISPATCHABLE: SupportRequestStatus[] = ['OPEN', 'DISPATCHED', 'PARTIALLY_ACCEPTED', 'ACCEPTED', 'IN_PROGRESS', 'UNRESOLVED', 'ESCALATED'];

// ---------------------------------------------------------------- Multi-NGO referral wizard
export function CboReferralWizardPage() {
  const [params, setParams] = useSearchParams();
  const requestId = params.get('request') ?? '';
  const [selected, setSelected] = useState<string[]>([]);
  const [step, setStep] = useState<2 | 3>(2);
  const [done, setDone] = useState<{ dispatched: number; names: string[] } | null>(null);

  const request = useQuery({ queryKey: [...cboKeys.requests, requestId], queryFn: () => cboService.getSupportRequest(requestId), enabled: !!requestId });
  const current = !requestId ? 1 : done ? 4 : step;

  return (
    <>
      <PageHeader title="New multi-NGO referral" description="Send one support request to several NGOs at once. Each answers independently." />
      <Stepper current={current} />
      {!requestId ? (
        <ChooseRequest onChoose={(id) => { setSelected([]); setStep(2); setDone(null); setParams({ request: id }); }} />
      ) : request.isLoading ? <PageSkeleton /> : request.error || !request.data ? (
        <SectionCard><ErrorState error={request.error} title={request.error instanceof ApiError && request.error.isNotFound ? 'Support request not found' : undefined} onRetry={() => void request.refetch()} /></SectionCard>
      ) : done ? (
        <Dispatched request={request.data} result={done} />
      ) : step === 2 ? (
        <ChooseNgos request={request.data} selected={selected} setSelected={setSelected} onBack={() => setParams({})} onNext={() => setStep(3)} />
      ) : (
        <Review request={request.data} selected={selected} onBack={() => setStep(2)} onDone={setDone} />
      )}
    </>
  );
}

function Stepper({ current }: { current: number }) {
  const steps = ['Support request', 'Choose NGOs', 'Review and send'];
  return (
    <ol className="mb-6 flex items-center gap-2 overflow-x-auto rounded-2xl border border-cream-300 bg-white p-2 shadow-card">
      {steps.map((s, i) => {
        const n = i + 1;
        const done = current > n;
        const active = current === n;
        return (
          <li key={s} className="flex flex-1 items-center gap-2">
            <span className={cn('flex flex-1 items-center gap-2.5 rounded-xl px-3 py-2 text-sm whitespace-nowrap', active && 'bg-forest-50')}>
              <span className={cn('tabular grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold', done ? 'bg-forest-600 text-white' : active ? 'bg-ember-400 text-forest-950' : 'bg-cream-200 text-ink-subtle')}>{done ? <Check className="size-3.5" /> : n}</span>
              <span className={cn('font-medium', active || done ? 'text-forest-900' : 'text-ink-subtle')}>{s}</span>
            </span>
            {n < steps.length && <span className="hidden h-px w-6 shrink-0 bg-cream-300 sm:block" />}
          </li>
        );
      })}
    </ol>
  );
}

function ChooseRequest({ onChoose }: { onChoose: (id: string) => void }) {
  const q = useQuery({
    queryKey: [...cboKeys.requests, 'dispatchable'],
    queryFn: () => cboService.listSupportRequests({ status: DISPATCHABLE, pageSize: 50, sortBy: 'updatedAt', sortOrder: 'desc' }),
  });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error) return <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard>;
  const items = q.data?.data ?? [];
  if (items.length === 0) {
    return <SectionCard><EmptyState icon={Layers} title="No open support requests" description="Create a support request from a verified case first."
      action={<Button asChild><Link to="/cbo/create-support-request">New support request</Link></Button>} /></SectionCard>;
  }
  return (
    <SectionCard title="Which request do you want to send?" flush>
      <ul className="divide-y divide-cream-200">
        {items.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onChoose(r.id)} className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-forest-50/50 sm:px-6">
              <CategoryTag category={r.category} short className="hidden w-32 shrink-0 sm:inline-flex" />
              <span className="min-w-0 flex-1">
                <span className="tabular block text-xs font-semibold text-ink-subtle">{r.referenceNumber}</span>
                <span className="block truncate font-medium text-forest-900">{r.title}</span>
                <span className="block text-xs text-ink-muted">{r.referrals.length ? `Already sent to ${pluralize(r.referrals.length, 'NGO')}` : 'Not sent yet'}</span>
              </span>
              <StatusBadge meta={REQUEST_STATUS[r.status]} size="sm" />
              <ArrowRight className="size-4 text-ink-subtle" />
            </button>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

function RequestSummary({ request }: { request: SupportRequestDetail }) {
  return (
    <SectionCard title="Request" className="xl:sticky xl:top-24">
      <p className="tabular text-xs font-semibold text-ink-subtle">{request.referenceNumber}</p>
      <p className="mt-1 font-semibold text-forest-900">{request.title}</p>
      <div className="mt-3 space-y-2 text-sm text-ink-muted">
        <CategoryTag category={request.category} />
        <p className="flex items-center gap-1.5"><MapPin className="size-3.5" />{request.community}, {request.district}</p>
        <p className="flex items-center gap-1.5"><Users className="size-3.5" />{pluralize(request.peopleAffected, 'person', 'people')}</p>
        <StatusBadge meta={{ ...URGENCY[request.urgency], label: `${URGENCY[request.urgency].label} urgency` }} size="sm" />
      </div>
      {request.requiredServices.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-1.5">{request.requiredServices.map((s) => <li key={s} className="rounded-full bg-forest-50 px-2 py-0.5 text-xs font-medium text-forest-800 ring-1 ring-forest-100">{s}</li>)}</ul>
      )}
      {request.referrals.length > 0 && <p className="mt-4 border-t border-cream-200 pt-3 text-xs text-ink-muted">Already sent to {request.referrals.map((r) => r.ngo.name).join(', ')}.</p>}
    </SectionCard>
  );
}

function ChooseNgos({ request, selected, setSelected, onBack, onNext }: {
  request: SupportRequestDetail; selected: string[]; setSelected: (s: string[]) => void; onBack: () => void; onNext: () => void;
}) {
  const [category, setCategory] = useState<SupportCategory | ''>('');
  const [includeFull, setIncludeFull] = useState(false);
  const q = useQuery({
    queryKey: [...cboKeys.ngos, 'eligible', request.id, category, includeFull],
    queryFn: () => cboService.eligibleNgos({ supportRequestId: request.id, category: category || undefined, availableOnly: !includeFull }),
  });
  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const available = (q.data ?? []).filter((n) => !n.alreadyReferred);
  const asked = (q.data ?? []).filter((n) => n.alreadyReferred);

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 rounded-2xl border border-cream-300 bg-white p-4 shadow-card md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-ink-muted">Matching on</span>
            <select value={category} onChange={(e) => setCategory(e.target.value as SupportCategory | '')} className="h-9 rounded-lg border border-input bg-white px-2.5 text-sm" aria-label="Category">
              <option value="">{categoryLabel(request.category)} (request)</option>
              {CATEGORIES.filter((c) => c.value !== request.category).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
            <span className="text-ink-muted">in {request.district}</span>
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-muted"><Switch checked={includeFull} onCheckedChange={setIncludeFull} /> Include NGOs with no capacity</label>
        </div>

        {q.isLoading ? <div className="grid gap-3 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-36 animate-pulse rounded-2xl bg-white" />)}</div> : q.error ? (
          <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard>
        ) : available.length === 0 ? (
          <SectionCard><EmptyState icon={HandHeart} title="No eligible NGOs found" description="No verified NGO offering this support is available. Try another category, include NGOs with no capacity, or check the NGO directory." /></SectionCard>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {available.map((n) => <NgoCard key={n.id} ngo={n} selected={selected.includes(n.id)} onToggle={() => toggle(n.id)} />)}
          </ul>
        )}
        {asked.length > 0 && (
          <p className="text-sm text-ink-muted">Already asked: {asked.map((n) => `${n.name} (${n.referralStatus ? REFERRAL_STATUS[n.referralStatus].label.toLowerCase() : 'sent'})`).join(', ')}. An NGO cannot be asked twice for the same request.</p>
        )}
      </div>
      <div className="space-y-4">
        <RequestSummary request={request} />
        <div className="sticky bottom-4 rounded-2xl bg-forest-800 p-4 text-cream-100 shadow-overlay xl:static">
          <p className="text-sm"><span className="tabular text-2xl font-bold text-white">{selected.length}</span> {selected.length === 1 ? 'NGO' : 'NGOs'} selected</p>
          <div className="mt-3 flex gap-2">
            <Button variant="on-dark" size="sm" onClick={onBack}><ArrowLeft /> Back</Button>
            <Button variant="accent" size="sm" className="flex-1" disabled={selected.length === 0} onClick={onNext}>Review <ArrowRight /></Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function NgoCard({ ngo, selected, onToggle }: { ngo: EligibleNgo; selected: boolean; onToggle: () => void }) {
  return (
    <li>
      <label className={cn('flex h-full cursor-pointer flex-col rounded-2xl border bg-white p-4 shadow-card transition-all', selected ? 'border-forest-500 ring-4 ring-forest-500/10' : 'border-cream-300 hover:border-forest-200')}>
        <span className="flex items-start gap-3">
          <Checkbox checked={selected} onCheckedChange={onToggle} className="mt-1" aria-label={`Select ${ngo.name}`} />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-forest-900">{ngo.name}{ngo.type === 'REHABILITATION_CENTRE' && <span className="ml-2 rounded bg-ember-50 px-1.5 py-0.5 align-middle text-[10.5px] font-semibold text-ember-800 ring-1 ring-ember-100">Rehabilitation centre</span>}</span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1"><MapPin className="size-3" />{ngo.district}</span>
              <span className={cn(ngo.availableCapacity === 0 && 'text-red-700')}>Capacity {formatNumber(ngo.availableCapacity)}</span>
            </span>
          </span>
          {ngo.servesDistrict && <span className="shrink-0 rounded-full bg-forest-50 px-2 py-0.5 text-[10.5px] font-semibold text-forest-700 ring-1 ring-forest-100">Serves area</span>}
        </span>
        {ngo.reasons.length > 0 && (
          <span className="mt-3 flex items-start gap-1.5 text-xs text-forest-700"><Sparkles className="mt-0.5 size-3 shrink-0" />{ngo.reasons.join(' · ')}</span>
        )}
        <span className="mt-3 flex flex-wrap gap-1">
          {ngo.services.slice(0, 4).map((s) => <span key={s.id} className="rounded-md bg-cream-100 px-1.5 py-0.5 text-[11px] text-ink-muted ring-1 ring-cream-300">{s.name}</span>)}
          {ngo.services.length > 4 && <span className="text-[11px] text-ink-subtle">+{ngo.services.length - 4} more</span>}
        </span>
        {ngo.eligibilityCriteria && <span className="mt-2 line-clamp-2 text-xs text-ink-subtle">Eligibility: {ngo.eligibilityCriteria}</span>}
      </label>
    </li>
  );
}

function Review({ request, selected, onBack, onDone }: { request: SupportRequestDetail; selected: string[]; onBack: () => void; onDone: (r: { dispatched: number; names: string[] }) => void }) {
  const [confirming, setConfirming] = useState(false);
  const eligible = useQuery({
    queryKey: [...cboKeys.ngos, 'eligible', request.id, '', true],
    queryFn: () => cboService.eligibleNgos({ supportRequestId: request.id, availableOnly: false }),
  });
  const names = useMemo(() => selected.map((id) => eligible.data?.find((n) => n.id === id)?.name ?? 'Selected NGO'), [selected, eligible.data]);
  const dispatch = useActionMutation({
    mutationFn: () => cboReferralService.dispatch(request.id, selected),
    success: (r) => `Sent to ${pluralize(r.dispatched, 'NGO')}`,
    invalidate: [cboKeys.requests, cboKeys.dashboard, cboKeys.ngos],
    onSuccess: (r) => { setConfirming(false); onDone({ dispatched: r.dispatched, names }); },
    onError: () => { setConfirming(false); },
  });
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
      <SectionCard title="Review and send" description="Each NGO receives its own referral and answers independently.">
        <ul className="divide-y divide-cream-200 rounded-xl border border-cream-200">
          {names.map((n, i) => (
            <li key={selected[i]} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className="grid size-8 place-items-center rounded-lg bg-forest-50 text-forest-600"><HandHeart className="size-4" /></span>
              <span className="flex-1 font-medium text-forest-900">{n}</span>
              <StatusBadge meta={{ label: 'Will be sent', tone: 'neutral' }} size="sm" />
            </li>
          ))}
        </ul>
        <div className="mt-5 rounded-xl bg-cream-50 p-4 text-sm text-ink-muted ring-1 ring-cream-200">
          They have <strong className="text-forest-900">{request.responseWindowHours} hours</strong> to answer. If none accepts in that time, the request is flagged as unresolved and the administrator is alerted.
          NGOs see the request details and your contact details, but not the reporter’s identity.
        </div>
        <div className="mt-6 flex justify-between gap-2">
          <Button variant="outline" onClick={onBack} disabled={dispatch.isPending}><ArrowLeft /> Change NGOs</Button>
          <Button variant="accent" onClick={() => setConfirming(true)} disabled={dispatch.isPending}><Send /> Send to {pluralize(selected.length, 'NGO')}</Button>
        </div>
      </SectionCard>
      <RequestSummary request={request} />
      <ConfirmDialog open={confirming} onOpenChange={setConfirming} pending={dispatch.isPending} tone="accent" onConfirm={() => dispatch.mutate()}
        title={`Send ${request.referenceNumber} to ${pluralize(selected.length, 'NGO')}?`} description="Each NGO is notified immediately. This cannot be undone." confirmLabel="Send referrals" />
    </div>
  );
}

function Dispatched({ request, result }: { request: SupportRequestDetail; result: { dispatched: number; names: string[] } }) {
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-cream-300 bg-white p-8 text-center shadow-raised sm:p-10">
      <span className="mx-auto grid size-14 place-items-center rounded-full bg-forest-50 text-forest-600 ring-8 ring-forest-50/50"><CheckCircle2 className="size-7" /></span>
      <h2 className="mt-5 text-xl font-bold text-forest-900">Referrals sent</h2>
      <p className="mt-2 text-ink-muted">{request.referenceNumber} was sent to {pluralize(result.dispatched, 'NGO')}: {result.names.join(', ')}. You will be notified as each one answers.</p>
      <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
        <Button asChild><Link to={`/cbo/support-requests/${request.id}`}>Track responses <ArrowRight /></Link></Button>
        <Button asChild variant="outline"><Link to="/cbo/referral-tracking">All referrals</Link></Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Referral tracking
const TRACKED: SupportRequestStatus[] = ['DISPATCHED', 'PARTIALLY_ACCEPTED', 'ACCEPTED', 'IN_PROGRESS', 'UNRESOLVED', 'ESCALATED', 'RESOLVED'];

export function CboReferralTrackingPage() {
  const list = useListState(['status'] as const, { pageSize: 10 });
  const q = useQuery({
    queryKey: [...cboKeys.requests, 'tracking', list.page, list.search, list.filters],
    queryFn: () => cboService.listSupportRequests({ page: list.page, pageSize: list.pageSize, search: list.search || undefined, status: list.filters.status ? [list.filters.status as SupportRequestStatus] : TRACKED, sortBy: 'updatedAt', sortOrder: 'desc' }),
    placeholderData: (prev) => prev,
  });
  return (
    <>
      <PageHeader title="Referral tracking" description="Every NGO you have asked, and how each one answered." actions={<Button asChild><Link to="/cbo/referral-tracking/new"><Layers /> New multi-NGO referral</Link></Button>} />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search reference or title' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[{ key: 'status', label: 'Statuses', value: list.filters.status, options: TRACKED.map((s) => ({ value: s, label: REQUEST_STATUS[s].label })), onChange: (v) => list.setFilter('status', v) }]} />
      {q.isLoading ? <PageSkeleton /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : !q.data?.data.length ? (
        <SectionCard><EmptyState icon={Send} title={list.hasFilters ? 'Nothing matches' : 'No referrals sent yet'} description={list.hasFilters ? 'Try a different filter.' : 'Send a support request to NGOs to start tracking their answers.'} /></SectionCard>
      ) : (
        <div className="space-y-3">
          {q.data.data.map((r) => (
            <article key={r.id} className={cn('rounded-2xl border bg-white p-5 shadow-card', r.status === 'UNRESOLVED' ? 'border-red-200' : 'border-cream-300')}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <RefLink to={`/cbo/support-requests/${r.id}`}>{r.referenceNumber}</RefLink>
                  <p className="truncate font-medium text-forest-900">{r.title}</p>
                  <p className="text-xs text-ink-subtle">{categoryLabel(r.category)} · {r.community} · updated {formatRelative(r.updatedAt)}</p>
                </div>
                <StatusBadge meta={REQUEST_STATUS[r.status]} />
              </div>
              <ul className="mt-4 flex flex-wrap gap-2">
                {r.referrals.map((ref) => (
                  <li key={ref.id} className="flex items-center gap-2 rounded-lg bg-cream-50 py-1.5 pr-2 pl-3 text-sm ring-1 ring-cream-200">
                    <span className="text-forest-900">{ref.ngo.name}</span>
                    <StatusBadge meta={REFERRAL_STATUS[ref.status]} size="sm" />
                    {ref.intervention && <span className="tabular text-xs text-ink-muted">{ref.intervention.progress}%</span>}
                  </li>
                ))}
              </ul>
            </article>
          ))}
          {q.data.meta.totalPages > 1 && <div className="overflow-hidden rounded-2xl border border-cream-300 bg-white"><Pagination meta={q.data.meta} onPageChange={list.setPage} /></div>}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Interventions
export function CboInterventionsPage() {
  const list = useListState(['status'] as const);
  const q = useQuery({
    queryKey: [...cboKeys.interventions, list.page, list.filters],
    queryFn: () => cboService.interventions({ page: list.page, pageSize: list.pageSize, status: list.filters.status ? [list.filters.status as InterventionStatus] : undefined }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<CboInterventionListItem, unknown>[]>(() => [
    { header: 'Support', cell: ({ row }) => <div className="max-w-72 min-w-0"><p className="truncate font-medium text-forest-900">{row.original.assistanceProvided}</p><p className="text-xs text-ink-subtle">{row.original.ngo.name}</p></div> },
    { header: 'Request', cell: ({ row }) => <div className="min-w-0"><RefLink to={`/cbo/support-requests/${row.original.referral.supportRequest.id}`}>{row.original.referral.supportRequest.referenceNumber}</RefLink><p className="hidden max-w-56 truncate text-xs text-ink-subtle lg:block">{row.original.referral.supportRequest.title}</p></div> },
    { header: 'Progress', meta: { className: 'hidden md:table-cell w-48' }, cell: ({ row }) => <div className="flex items-center gap-2"><Progress value={row.original.progress} className="h-1.5" /><span className="tabular w-9 text-right text-xs font-semibold">{row.original.progress}%</span></div> },
    { header: 'Latest update', meta: { className: 'hidden xl:table-cell' }, cell: ({ row }) => <span className="line-clamp-1 max-w-72 text-xs text-ink-muted">{row.original.updates[0]?.note ?? '—'}</span> },
    { header: 'Updated', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatRelative(row.original.updatedAt)}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={INTERVENTION_STATUS[row.original.status]} size="sm" /> },
  ], []);
  return (
    <>
      <PageHeader title="Interventions" description="Support NGOs are delivering on your requests." />
      <TableToolbar hasFilters={list.hasFilters} onClear={list.clear}
        filters={[{ key: 'status', label: 'Statuses', value: list.filters.status, options: Object.entries(INTERVENTION_STATUS).map(([v, m]) => ({ value: v, label: m.label })), onChange: (v) => list.setFilter('status', v) }]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(i) => `/cbo/support-requests/${i.referral.supportRequest.id}`}
        empty={<EmptyState icon={Activity} title="No interventions yet" description="When an NGO accepts a referral and starts work, it appears here." />} />
    </>
  );
}

// ---------------------------------------------------------------- NGO directory
export function CboNgoDirectoryPage() {
  const list = useListState(['category', 'district', 'available'] as const, { pageSize: 12 });
  const q = useQuery({
    queryKey: [...cboKeys.ngos, 'directory', list.page, list.search, list.filters],
    queryFn: () => cboService.ngoDirectory({
      page: list.page, pageSize: list.pageSize, search: list.search || undefined, category: (list.filters.category || undefined) as SupportCategory | undefined,
      district: list.filters.district || undefined, availableOnly: list.filters.available === 'true',
    }),
    placeholderData: (prev) => prev,
  });
  return (
    <>
      <PageHeader title="Provider directory" description="Verified NGOs and rehabilitation centres, the support they offer and where they work." />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search providers' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[
          { key: 'category', label: 'Services', value: list.filters.category, options: CATEGORIES.map((c) => ({ value: c.value, label: c.label })), onChange: (v) => list.setFilter('category', v) },
          { key: 'district', label: 'Districts', value: list.filters.district, options: districtOptions, onChange: (v) => list.setFilter('district', v) },
          { key: 'available', label: 'Capacity', value: list.filters.available, options: [{ value: 'true', label: 'Has capacity now' }], onChange: (v) => list.setFilter('available', v) },
        ]} />
      {q.isLoading ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-52 animate-pulse rounded-2xl bg-white" />)}</div>
        : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard>
        : !q.data?.data.length ? <SectionCard><EmptyState icon={Search} title="No providers found" description={list.hasFilters ? 'Try a different filter.' : 'No NGOs or rehabilitation centres have been verified yet.'} /></SectionCard>
        : (
          <>
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {q.data.data.map((n) => (
                <li key={n.id} className="flex flex-col rounded-2xl border border-cream-300 bg-white p-5 shadow-card">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><p className="font-semibold text-forest-900">{n.name}</p><p className="text-[11px] font-semibold tracking-wide text-ink-subtle uppercase">{n.type === 'REHABILITATION_CENTRE' ? 'Rehabilitation centre' : 'NGO'}</p><p className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted"><MapPin className="size-3" />{n.district}{n.districtsServed.length > 0 && ` · serves ${n.districtsServed.length} districts`}</p></div>
                    <span className={cn('tabular shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', n.availableCapacity > 0 ? 'bg-forest-50 text-forest-700 ring-forest-100' : 'bg-cream-100 text-ink-subtle ring-cream-300')}>{n.availableCapacity > 0 ? `${formatNumber(n.availableCapacity)} capacity` : 'Full'}</span>
                  </div>
                  {n.description && <p className="mt-3 line-clamp-2 text-sm text-ink-muted">{n.description}</p>}
                  <ul className="mt-3 flex flex-wrap gap-1.5">{n.services.map((s) => <li key={s.id} className="rounded-md bg-cream-100 px-2 py-0.5 text-xs text-forest-900 ring-1 ring-cream-300" title={categoryLabel(s.category)}>{s.name}</li>)}</ul>
                  <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 border-t border-cream-200 pt-3 text-xs text-ink-muted [&:not(:first-child)]:mt-4">
                    <a href={`mailto:${n.email}`} className="inline-flex items-center gap-1 hover:text-forest-700"><Mail className="size-3" />{n.email}</a>
                    {n.phone && <span className="inline-flex items-center gap-1"><Phone className="size-3" />{n.phone}</span>}
                  </div>
                </li>
              ))}
            </ul>
            {q.data.meta.totalPages > 1 && <div className="mt-4 overflow-hidden rounded-2xl border border-cream-300 bg-white"><Pagination meta={q.data.meta} onPageChange={list.setPage} /></div>}
          </>
        )}
      <p className="mt-6 text-xs text-ink-subtle">Capacity is set by each organisation and shows how many more cases it can take on. Rehabilitation centres’ exact locations are never shown.</p>
    </>
  );
}

