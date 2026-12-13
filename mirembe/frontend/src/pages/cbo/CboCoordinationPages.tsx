import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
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
import type { CboInterventionListItem, EligibleNgo, InterventionStatus, ReferralStatus, SupportCategory, SupportRequestDetail, SupportRequestStatus } from '@/types/api';
import { formatDate, formatDateTime, formatNumber, formatRelative, pluralize } from '@/utils/format';
import { cboKeys } from './CboCasesPages';
import { CancelReferralDialog } from './CboRequestsPages';
import { DetailList } from '@/components/common/DetailList';
import { FileList, History, useCan } from '@/components/cbo/CboParts';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { OUTCOME_STATUS, actionLabel } from '@/constants/cbo';
import type { CboReferralListItem } from '@/types/cbo';

const DISPATCHABLE: SupportRequestStatus[] = ['OPEN', 'DISPATCHED', 'PARTIALLY_ACCEPTED', 'ACCEPTED', 'IN_PROGRESS', 'UNRESOLVED', 'ESCALATED'];

type ProviderKind = 'NGO' | 'REHABILITATION_CENTRE';

function providerLabel(count: number, types: Array<ProviderKind | undefined>) {
  const known = types.filter((type): type is ProviderKind => type === 'NGO' || type === 'REHABILITATION_CENTRE');
  if (known.length > 0 && known.every((type) => type === 'NGO')) return pluralize(count, 'NGO');
  if (known.length > 0 && known.every((type) => type === 'REHABILITATION_CENTRE')) return pluralize(count, 'rehabilitation centre', 'rehabilitation centres');
  return pluralize(count, 'organisation');
}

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
      <PageHeader title="Send the request" description="Choose NGOs or rehabilitation centres for the help this person needs. Each one answers on its own." />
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
  const steps = ['Support request', 'Choose organisations', 'Review and send'];
  return (
    <ol className="mb-6 flex items-center gap-2 overflow-x-auto surface p-2">
      {steps.map((s, i) => {
        const n = i + 1;
        const done = current > n;
        const active = current === n;
        return (
          <li key={s} className="flex flex-1 items-center gap-2">
            <span className={cn('flex flex-1 items-center gap-2.5 rounded-xl px-3 py-2 text-sm whitespace-nowrap', active && 'bg-brand-50')}>
              <span className={cn('tabular grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold', done ? 'bg-brand-600 text-white' : active ? 'bg-white text-brand-700 ring-2 ring-brand-600' : 'bg-mist-200 text-ink-subtle')}>{done ? <Check className="size-3.5" /> : n}</span>
              <span className={cn('font-medium', active || done ? 'text-ink' : 'text-ink-subtle')}>{s}</span>
            </span>
            {n < steps.length && <span className="hidden h-px w-6 shrink-0 bg-mist-300 sm:block" />}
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
      <ul className="divide-y divide-mist-200">
        {items.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onChoose(r.id)} className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-brand-50/50 sm:px-6">
              <CategoryTag category={r.category} short className="hidden w-32 shrink-0 sm:inline-flex" />
              <span className="min-w-0 flex-1">
                <span className="tabular block text-xs font-semibold text-ink-subtle">{r.referenceNumber}</span>
                <span className="block truncate font-medium text-ink">{r.title}</span>
                <span className="block text-xs text-ink-muted">{r.referrals.length ? `Already sent to ${pluralize(r.referrals.length, 'organisation')}` : 'Not sent yet'}</span>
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
      <p className="mt-1 font-semibold text-ink">{request.title}</p>
      <div className="mt-3 space-y-2 text-sm text-ink-muted">
        <CategoryTag category={request.category} />
        <p className="flex items-center gap-1.5"><MapPin className="size-3.5" />{request.community}, {request.district}</p>
        <p className="flex items-center gap-1.5"><Users className="size-3.5" />{pluralize(request.peopleAffected, 'person', 'people')}</p>
        <StatusBadge meta={{ ...URGENCY[request.urgency], label: `${URGENCY[request.urgency].label} urgency` }} size="sm" />
      </div>
      {request.requiredServices.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-1.5">{request.requiredServices.map((s) => <li key={s} className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800 ring-1 ring-brand-100">{s}</li>)}</ul>
      )}
      {request.referrals.length > 0 && <p className="mt-4 border-t border-mist-200 pt-3 text-xs text-ink-muted">Already sent to {request.referrals.map((r) => r.ngo.name).join(', ')}.</p>}
    </SectionCard>
  );
}

function ChooseNgos({ request, selected, setSelected, onBack, onNext }: {
  request: SupportRequestDetail; selected: string[]; setSelected: (s: string[]) => void; onBack: () => void; onNext: () => void;
}) {
  const [category, setCategory] = useState<SupportCategory | ''>('');
  const [includeFull, setIncludeFull] = useState(false);
  const [kind, setKind] = useState<ProviderKind>(request.category === 'REHABILITATION' || request.category === 'COUNSELLING' ? 'REHABILITATION_CENTRE' : 'NGO');
  const q = useQuery({
    queryKey: [...cboKeys.ngos, 'eligible', request.id, category, includeFull],
    queryFn: () => cboService.eligibleNgos({ supportRequestId: request.id, category: category || undefined, availableOnly: !includeFull }),
  });
  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const matching = (q.data ?? []).filter((n) => n.type === kind);
  const available = matching.filter((n) => !n.alreadyReferred);
  const asked = matching.filter((n) => n.alreadyReferred);
  const kindName = kind === 'NGO' ? 'NGOs' : 'rehabilitation centres';

  return (
    <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 surface p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-muted">Send this to</span>
            <Button type="button" size="sm" variant={kind === 'NGO' ? 'default' : 'outline'} onClick={() => setKind('NGO')}>NGOs</Button>
            <Button type="button" size="sm" variant={kind === 'REHABILITATION_CENTRE' ? 'default' : 'outline'} onClick={() => setKind('REHABILITATION_CENTRE')}>Rehabilitation centres</Button>
          </div>
          <p className="text-sm text-ink-muted">Choose the kind of organisation this need requires. An organisation does not have to be based in {request.district}. You can switch and add the other kind before you send.</p>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-ink-muted">Matching on</span>
              <select value={category} onChange={(e) => setCategory(e.target.value as SupportCategory | '')} className="h-9 rounded-lg border border-input bg-white px-2.5 text-sm" aria-label="Category">
                <option value="">{categoryLabel(request.category)} (request)</option>
                {CATEGORIES.filter((c) => c.value !== request.category).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
              <span className="text-ink-muted">in {request.district}</span>
            </div>
            <label className="flex items-center gap-2 text-sm text-ink-muted"><Switch checked={includeFull} onCheckedChange={setIncludeFull} /> Include organisations with no capacity</label>
          </div>
        </div>

        {q.isLoading ? <div className="grid gap-3 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-36 animate-pulse rounded-xl bg-white" />)}</div> : q.error ? (
          <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard>
        ) : available.length === 0 ? (
          <SectionCard><EmptyState icon={HandHeart} title={`No eligible ${kindName} found`} description={kind === 'NGO' ? 'No verified NGO offering this support is available. Try another category, include organisations with no capacity, or switch to rehabilitation centres.' : 'No verified rehabilitation centre offering this support is available. Try another category, include organisations with no capacity, or switch to NGOs.'} /></SectionCard>
        ) : (
          <>
            {available.every((n) => !n.servesDistrict) && <p className="text-sm text-ink">None of these are based in {request.district}. You can still choose one.</p>}
            <ul className="grid gap-3 md:grid-cols-2">
              {available.map((n) => <NgoCard key={n.id} ngo={n} selected={selected.includes(n.id)} onToggle={() => toggle(n.id)} />)}
            </ul>
          </>
        )}
        {asked.length > 0 && (
          <p className="text-sm text-ink-muted">Already asked: {asked.map((n) => `${n.name} (${n.referralStatus ? REFERRAL_STATUS[n.referralStatus].label.toLowerCase() : 'sent'})`).join(', ')}. The same organisation cannot be asked twice for the same request.</p>
        )}
      </div>
      <div className="space-y-4">
        <RequestSummary request={request} />
        <div className="sticky bottom-4 rounded-xl bg-brand-800 p-4 text-mist-100 shadow-overlay xl:static">
          <p className="text-sm"><span className="tabular text-2xl font-bold text-white">{selected.length}</span> selected</p>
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
      <label className={cn('flex h-full cursor-pointer flex-col rounded-xl border bg-white p-4 shadow-card transition-all', selected ? 'border-brand-500 ring-4 ring-brand-500/10' : 'border-mist-300 hover:border-brand-200')}>
        <span className="flex items-start gap-3">
          <Checkbox checked={selected} onCheckedChange={onToggle} className="mt-1" aria-label={`Select ${ngo.name}`} />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-ink">{ngo.name}{ngo.type === 'REHABILITATION_CENTRE' && <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 align-middle text-[10.5px] font-semibold text-amber-800 ring-1 ring-amber-100">Rehabilitation centre</span>}</span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1"><MapPin className="size-3" />{ngo.district}</span>
              <span className={cn(ngo.availableCapacity === 0 && 'text-red-700')}>Capacity {formatNumber(ngo.availableCapacity)}</span>
            </span>
          </span>
          {ngo.servesDistrict && <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-[10.5px] font-semibold text-brand-700 ring-1 ring-brand-100">Serves area</span>}
        </span>
        {ngo.reasons.length > 0 && (
          <span className="mt-3 flex items-start gap-1.5 text-xs text-brand-700"><Sparkles className="mt-0.5 size-3 shrink-0" />{ngo.reasons.join(' · ')}</span>
        )}
        <span className="mt-3 flex flex-wrap gap-1">
          {ngo.services.slice(0, 4).map((s) => <span key={s.id} className="rounded-md bg-mist-100 px-1.5 py-0.5 text-[11px] text-ink-muted ring-1 ring-mist-300">{s.name}</span>)}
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
  const chosen = useMemo(() => selected.map((id) => eligible.data?.find((n) => n.id === id)), [selected, eligible.data]);
  const names = chosen.map((item) => item?.name ?? 'Selected organisation');
  const sentTo = providerLabel(selected.length, chosen.map((item) => item?.type));
  const dispatch = useActionMutation({
    mutationFn: () => cboReferralService.dispatch(request.id, selected),
    success: (r) => `Sent to ${providerLabel(r.dispatched, chosen.map((item) => item?.type))}`,
    invalidate: [cboKeys.requests, cboKeys.dashboard, cboKeys.ngos],
    onSuccess: (r) => { setConfirming(false); onDone({ dispatched: r.dispatched, names }); },
    onError: () => { setConfirming(false); },
  });
  return (
    <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_20rem]">
      <SectionCard title="Review and send" description="Each organisation receives its own referral and answers on its own.">
        <ul className="divide-y divide-mist-200 rounded-xl border border-mist-200">
          {names.map((n, i) => (
            <li key={selected[i]} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className="grid size-8 place-items-center rounded-lg bg-brand-50 text-brand-600"><HandHeart className="size-4" /></span>
              <span className="flex-1 font-medium text-ink">{n}</span>
              <StatusBadge meta={{ label: 'Will be sent', tone: 'neutral' }} size="sm" />
            </li>
          ))}
        </ul>
        <div className="mt-5 rounded-xl bg-mist-50 p-4 text-sm text-ink-muted ring-1 ring-mist-200">
          They have <strong className="text-ink">{request.responseWindowHours} hours</strong> to answer. If none accepts in that time, the request is flagged as unresolved and the administrator is alerted.
          They see the request details and your contact details, but not the reporter’s identity.
        </div>
        <div className="mt-6 flex justify-between gap-2">
          <Button variant="outline" onClick={onBack} disabled={dispatch.isPending}><ArrowLeft /> Change selection</Button>
          <Button variant="accent" onClick={() => setConfirming(true)} disabled={dispatch.isPending}><Send /> Send to {sentTo}</Button>
        </div>
      </SectionCard>
      <RequestSummary request={request} />
      <ConfirmDialog open={confirming} onOpenChange={setConfirming} pending={dispatch.isPending} tone="accent" onConfirm={() => dispatch.mutate()}
        title={`Send ${request.referenceNumber} to ${sentTo}?`} description="Each organisation is notified immediately. This cannot be undone." confirmLabel="Send referrals" />
    </div>
  );
}

function Dispatched({ request, result }: { request: SupportRequestDetail; result: { dispatched: number; names: string[] } }) {
  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-mist-300 bg-white p-8 text-center shadow-raised sm:p-10">
      <span className="mx-auto grid size-14 place-items-center rounded-full bg-brand-50 text-brand-600 ring-8 ring-brand-50/50"><CheckCircle2 className="size-7" /></span>
      <h2 className="mt-5 text-xl font-bold text-ink">Referrals sent</h2>
      <p className="mt-2 text-ink-muted">{request.referenceNumber} was sent to {providerLabel(result.dispatched, [])}: {result.names.join(', ')}. You will be notified as each one answers.</p>
      <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
        <Button asChild><Link to={`/cbo/support-requests/${request.id}`}>Track responses <ArrowRight /></Link></Button>
        <Button asChild variant="outline"><Link to="/cbo/referral-tracking">All referrals</Link></Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Referral tracking
const REFERRAL_STATUSES = Object.keys(REFERRAL_STATUS) as ReferralStatus[];

export function CboReferralTrackingPage() {
  const can = useCan();
  const list = useListState(['status', 'category'] as const);
  const q = useQuery({
    queryKey: ['cbo', 'referrals', list.page, list.search, list.filters],
    queryFn: () => cboReferralService.list({
      page: list.page, pageSize: list.pageSize, search: list.search || undefined,
      status: list.filters.status ? [list.filters.status as ReferralStatus] : undefined, category: (list.filters.category || undefined) as SupportCategory | undefined,
    }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<CboReferralListItem, unknown>[]>(() => [
    { header: 'Request', cell: ({ row }) => <div className="max-w-72 min-w-0"><RefLink to={`/cbo/support-requests/${row.original.supportRequest.id}`}>{row.original.supportRequest.referenceNumber}</RefLink><p className="truncate text-xs text-ink-muted">{row.original.supportRequest.title}</p></div> },
    { header: 'Organisation', cell: ({ row }) => <span className="text-ink">{row.original.ngo.name}</span> },
    { header: 'Sent', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatRelative(row.original.createdAt)}</span> },
    { header: 'Answered', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{row.original.respondedAt ? formatRelative(row.original.respondedAt) : '—'}</span> },
    { header: 'Intervention', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => row.original.intervention ? <span className="tabular text-xs">{INTERVENTION_STATUS[row.original.intervention.status].label} · {row.original.intervention.progress}%</span> : <span className="text-ink-subtle">—</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={REFERRAL_STATUS[row.original.status]} size="sm" /> },
  ], []);
  return (
    <>
      <PageHeader title="Multi-NGO referral tracking" description="Every organisation you have asked, and how each one answered. Only the organisation can accept or decline."
        actions={can('CASES_MANAGE') && <Button asChild><Link to="/cbo/referral-tracking/new"><Layers /> New multi-NGO referral</Link></Button>} />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search reference, title or organisation' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[
          { key: 'status', label: 'Statuses', value: list.filters.status, options: REFERRAL_STATUSES.map((s) => ({ value: s, label: REFERRAL_STATUS[s].label })), onChange: (v) => list.setFilter('status', v) },
          { key: 'category', label: 'Needs', value: list.filters.category, options: CATEGORIES.map((c) => ({ value: c.value, label: c.label })), onChange: (v) => list.setFilter('category', v) },
        ]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => `/cbo/referral-tracking/${r.id}`}
        empty={<EmptyState icon={Send} title={list.hasFilters ? 'Nothing matches' : 'No referrals sent yet'} description={list.hasFilters ? 'Try a different filter.' : 'Send a support request to organisations to start tracking their answers.'} />} />
    </>
  );
}

export function CboReferralDetailPage() {
  const { id = '' } = useParams();
  const can = useCan();
  const q = useQuery({ queryKey: ['cbo', 'referrals', id], queryFn: () => cboReferralService.get(id) });
  const [cancel, setCancel] = useState(false);
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Referral not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const r = q.data;
  const open = r.status === 'PENDING' || r.status === 'MORE_INFORMATION_REQUIRED';
  return (
    <>
      <PageHeader title={`Referral to ${r.ngo.name}`} description={`${r.supportRequest.referenceNumber} · ${r.supportRequest.title}`}
        actions={<>
          <Button asChild variant="outline"><Link to={`/cbo/support-requests/${r.supportRequest.id}`}>Open the request</Link></Button>
          {open && can('CASES_MANAGE') && <Button variant="outline" onClick={() => setCancel(true)}>Withdraw referral</Button>}
        </>} />
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <SectionCard title="Response">
            <DetailList columns={2} items={[
              { label: 'Status', value: <StatusBadge meta={REFERRAL_STATUS[r.status]} size="sm" /> },
              { label: 'Sent', value: `${formatDateTime(r.createdAt)} by ${r.dispatchedBy.fullName}` },
              { label: 'Answered', value: r.respondedAt ? `${formatDateTime(r.respondedAt)}${r.respondedBy ? ` by ${r.respondedBy.fullName}` : ''}` : null },
              { label: 'Response deadline', value: r.supportRequest.responseDeadline ? formatDateTime(r.supportRequest.responseDeadline) : null },
              ...(r.responseNote ? [{ label: 'Note from the organisation', value: r.responseNote, wide: true }] : []),
              ...(r.declineReason ? [{ label: 'Reason for declining', value: r.declineReason, wide: true }] : []),
              ...(r.informationRequest ? [{ label: 'Information requested', value: r.informationRequest, wide: true }] : []),
              ...(r.informationReply ? [{ label: 'Your reply', value: r.informationReply, wide: true }] : []),
              ...(r.cancellationReason ? [{ label: 'Why it was withdrawn', value: r.cancellationReason, wide: true }] : []),
            ]} />
            {r.status === 'MORE_INFORMATION_REQUIRED' && can('CASES_MANAGE') && <p className="mt-4 text-sm text-ink-muted">Reply to the organisation from the <Link className="text-brand-700 underline" to={`/cbo/support-requests/${r.supportRequest.id}`}>support request</Link>.</p>}
          </SectionCard>
          <SectionCard title="Intervention">
            {r.intervention ? (
              <>
                <DetailList columns={2} items={[
                  { label: 'Status', value: <StatusBadge meta={INTERVENTION_STATUS[r.intervention.status]} size="sm" /> },
                  { label: 'Progress', value: `${r.intervention.progress}%` },
                  { label: 'Support', value: r.intervention.assistanceProvided, wide: true },
                  { label: 'Started', value: r.intervention.startDate ? formatDate(r.intervention.startDate) : null },
                  { label: 'Expected completion', value: r.intervention.expectedCompletionDate ? formatDate(r.intervention.expectedCompletionDate) : null },
                ]} />
                <Button asChild size="sm" variant="outline" className="mt-3"><Link to={`/cbo/interventions/${r.intervention.id}`}>Intervention details</Link></Button>
              </>
            ) : <p className="text-sm text-ink-muted">{r.status === 'ACCEPTED' ? 'Accepted. The organisation has not started recording the intervention yet.' : 'No intervention: the organisation has not accepted this referral.'}</p>}
          </SectionCard>
          <SectionCard title="History">
            <History items={r.history.map((h) => ({ id: h.id, label: actionLabel(h.action), at: h.createdAt }))} />
          </SectionCard>
        </div>
        <SectionCard title="Organisation">
          <DetailList items={[
            { label: 'Name', value: r.ngo.name },
            { label: 'District', value: r.ngo.district },
            { label: 'Email', value: <a className="text-brand-700 hover:underline" href={`mailto:${r.ngo.email}`}>{r.ngo.email}</a> },
            { label: 'Phone', value: r.ngo.phone },
          ]} />
          <Button asChild size="sm" variant="outline" className="mt-3"><Link to={`/cbo/ngo-directory/${r.ngo.id}`}>Organisation details</Link></Button>
        </SectionCard>
      </div>
      {cancel && <CancelReferralDialog requestId={r.supportRequest.id} referral={r} onClose={() => { setCancel(false); void q.refetch(); }} />}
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
    { header: 'Support', cell: ({ row }) => <div className="max-w-72 min-w-0"><p className="truncate font-medium text-ink">{row.original.assistanceProvided}</p><p className="text-xs text-ink-subtle">{row.original.ngo.name}</p></div> },
    { header: 'Request', cell: ({ row }) => <div className="min-w-0"><RefLink to={`/cbo/support-requests/${row.original.referral.supportRequest.id}`}>{row.original.referral.supportRequest.referenceNumber}</RefLink><p className="hidden max-w-56 truncate text-xs text-ink-subtle lg:block">{row.original.referral.supportRequest.title}</p></div> },
    { header: 'Progress', meta: { className: 'hidden md:table-cell w-48' }, cell: ({ row }) => <div className="flex items-center gap-2"><Progress value={row.original.progress} className="h-1.5" /><span className="tabular w-9 text-right text-xs font-semibold">{row.original.progress}%</span></div> },
    { header: 'Latest update', meta: { className: 'hidden xl:table-cell' }, cell: ({ row }) => <span className="line-clamp-1 max-w-72 text-xs text-ink-muted">{row.original.updates[0]?.note ?? '—'}</span> },
    { header: 'Updated', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatRelative(row.original.updatedAt)}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={INTERVENTION_STATUS[row.original.status]} size="sm" /> },
  ], []);
  return (
    <>
      <PageHeader title="Intervention tracking" description="Support organisations are delivering on your requests. Only the responsible organisation updates its intervention; you can ask it for an update." />
      <TableToolbar hasFilters={list.hasFilters} onClear={list.clear}
        filters={[{ key: 'status', label: 'Statuses', value: list.filters.status, options: Object.entries(INTERVENTION_STATUS).map(([v, m]) => ({ value: v, label: m.label })), onChange: (v) => list.setFilter('status', v) }]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(i) => `/cbo/interventions/${i.id}`}
        empty={<EmptyState icon={Activity} title="No interventions yet" description="When an NGO accepts a referral and starts work, it appears here." />} />
    </>
  );
}

export function CboInterventionDetailPage() {
  const { id = '' } = useParams();
  const can = useCan();
  const q = useQuery({ queryKey: [...cboKeys.interventions, id], queryFn: () => cboService.getIntervention(id) });
  const [message, setMessage] = useState('');
  const [asking, setAsking] = useState(false);
  const ask = useActionMutation({
    mutationFn: () => cboService.requestInterventionUpdate(id, message),
    success: 'Update requested',
    successDescription: 'The organisation has been notified.',
    invalidate: [[...cboKeys.interventions, id]],
    onSuccess: () => { setAsking(false); setMessage(''); },
  });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Intervention not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const i = q.data;
  const finished = i.status === 'COMPLETED' || i.status === 'UNSUCCESSFUL';
  return (
    <>
      <PageHeader title={i.assistanceProvided} description={`${i.ngo.name} · ${i.referral.supportRequest.referenceNumber}`}
        actions={<>
          <Button asChild variant="outline"><Link to={`/cbo/support-requests/${i.referral.supportRequest.id}`}>Open the request</Link></Button>
          {!finished && can('CASES_MANAGE') && <Button onClick={() => setAsking(true)}>Request an update</Button>}
        </>} />
      {i.updateRequestedAt && <p className="mb-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 ring-1 ring-amber-100">Update requested {formatRelative(i.updateRequestedAt)}{i.updateRequestNote && `: “${i.updateRequestNote}”`}</p>}
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <SectionCard title="Intervention" description="Recorded by the organisation. Read only.">
            <div className="mb-4 flex items-center gap-3"><Progress value={i.progress} className="h-2" /><span className="tabular text-sm font-semibold">{i.progress}%</span></div>
            <DetailList columns={2} items={[
              { label: 'Status', value: <StatusBadge meta={INTERVENTION_STATUS[i.status]} size="sm" /> },
              { label: 'Started', value: i.startDate ? formatDate(i.startDate) : null },
              { label: 'Expected completion', value: i.expectedCompletionDate ? formatDate(i.expectedCompletionDate) : null },
              { label: 'Completed', value: i.completionDate ? formatDate(i.completionDate) : null },
              ...(i.description ? [{ label: 'Description', value: i.description, wide: true }] : []),
              ...(i.challenges ? [{ label: 'Challenges', value: i.challenges, wide: true }] : []),
              ...(i.outcome ? [{ label: 'Organisation’s outcome note', value: i.outcome, wide: true }] : []),
              ...(i.evidenceSummary ? [{ label: 'Evidence summary', value: i.evidenceSummary, wide: true }] : []),
            ]} />
            <div className="mt-4"><p className="mb-2 text-sm font-medium text-ink">Evidence</p><FileList files={i.files} /></div>
          </SectionCard>
          <SectionCard title="Progress updates">
            <History items={i.updates.map((u) => ({ id: u.id, label: <><span className="font-medium">{INTERVENTION_STATUS[u.status].label} · {u.progress}%</span><span className="block whitespace-pre-line text-ink-muted">{u.note}</span></>, at: u.createdAt, by: u.author.fullName }))} />
          </SectionCard>
        </div>
        <div className="space-y-4">
          <SectionCard title="Organisation">
            <DetailList items={[
              { label: 'Name', value: i.ngo.name },
              { label: 'Email', value: <a className="text-brand-700 hover:underline" href={`mailto:${i.ngo.email}`}>{i.ngo.email}</a> },
              { label: 'Phone', value: i.ngo.phone },
            ]} />
          </SectionCard>
          <SectionCard title="Outcomes">
            {i.outcomes.length ? <ul className="space-y-2">{i.outcomes.map((o) => <li key={o.id}><Link to={`/cbo/case-outcomes/${o.id}`} className="flex items-center justify-between gap-2 text-sm"><StatusBadge meta={OUTCOME_STATUS[o.status]} size="sm" /><span className="text-xs text-ink-subtle">{formatDate(o.createdAt)}</span></Link></li>)}</ul>
              : <p className="text-sm text-ink-muted">No outcome recorded for this intervention.</p>}
          </SectionCard>
        </div>
      </div>
      <ConfirmDialog open={asking} onOpenChange={setAsking} pending={ask.isPending} confirmDisabled={message.trim().length < 5} confirmLabel="Send request" onConfirm={() => ask.mutate()}
        title={`Ask ${i.ngo.name} for an update`} description="The organisation is notified. You cannot change its intervention record.">
        <div className="space-y-2">
          <Label htmlFor="update-message">Message</Label>
          <Textarea id="update-message" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} />
        </div>
      </ConfirmDialog>
    </>
  );
}

// ---------------------------------------------------------------- NGO directory
export function CboNgoDirectoryPage() {
  const list = useListState(['category', 'district', 'available', 'eligibility'] as const, { pageSize: 12 });
  const q = useQuery({
    queryKey: [...cboKeys.ngos, 'directory', list.page, list.search, list.filters],
    queryFn: () => cboService.ngoDirectory({
      page: list.page, pageSize: list.pageSize, search: list.search || undefined, category: (list.filters.category || undefined) as SupportCategory | undefined,
      district: list.filters.district || undefined, availableOnly: list.filters.available === 'true', eligibility: list.filters.eligibility || undefined,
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
          { key: 'eligibility', label: 'Eligibility', value: list.filters.eligibility, options: ELIGIBILITY.map((e) => ({ value: e, label: e })), onChange: (v) => list.setFilter('eligibility', v) },
        ]} />
      {q.isLoading ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-52 animate-pulse rounded-xl bg-white" />)}</div>
        : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard>
        : !q.data?.data.length ? <SectionCard><EmptyState icon={Search} title="No providers found" description={list.hasFilters ? 'Try a different filter.' : 'No NGOs or rehabilitation centres have been verified yet.'} /></SectionCard>
        : (
          <>
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {q.data.data.map((n) => (
                <li key={n.id} className="flex flex-col surface p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><Link to={`/cbo/ngo-directory/${n.id}`} className="font-semibold text-ink hover:text-brand-700">{n.name}</Link><p className="text-[11px] font-semibold tracking-wide text-ink-subtle uppercase">{n.type === 'REHABILITATION_CENTRE' ? 'Rehabilitation centre' : 'NGO'}</p><p className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted"><MapPin className="size-3" />{n.district}{n.districtsServed.length > 0 && ` · serves ${n.districtsServed.length} districts`}</p></div>
                    <span className={cn('tabular shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1', n.availableCapacity > 0 ? 'bg-brand-50 text-brand-700 ring-brand-100' : 'bg-mist-100 text-ink-subtle ring-mist-300')}>{n.availableCapacity > 0 ? `${formatNumber(n.availableCapacity)} capacity` : 'Full'}</span>
                  </div>
                  {n.description && <p className="mt-3 line-clamp-2 text-sm text-ink-muted">{n.description}</p>}
                  <ul className="mt-3 flex flex-wrap gap-1.5">{n.services.map((s) => <li key={s.id} className="rounded-md bg-mist-100 px-2 py-0.5 text-xs text-ink ring-1 ring-mist-300" title={categoryLabel(s.category)}>{s.name}</li>)}</ul>
                  <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 border-t border-mist-200 pt-3 text-xs text-ink-muted [&:not(:first-child)]:mt-4">
                    <a href={`mailto:${n.email}`} className="inline-flex items-center gap-1 hover:text-brand-700"><Mail className="size-3" />{n.email}</a>
                    {n.phone && <span className="inline-flex items-center gap-1"><Phone className="size-3" />{n.phone}</span>}
                  </div>
                </li>
              ))}
            </ul>
            {q.data.meta.totalPages > 1 && <div className="mt-4 overflow-hidden surface"><Pagination meta={q.data.meta} onPageChange={list.setPage} /></div>}
          </>
        )}
      <p className="mt-6 text-xs text-ink-subtle">Capacity is set by each organisation and shows how many more cases it can take on. Rehabilitation centres’ exact locations are never shown.</p>
    </>
  );
}


const ELIGIBILITY = ['Children', 'Youth', 'Women', 'Older persons', 'Persons with disabilities', 'Refugees', 'Families'];

export function CboNgoDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: [...cboKeys.ngos, id], queryFn: () => cboService.getNgo(id) });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Organisation not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const n = q.data;
  return (
    <>
      <PageHeader title={n.name} description={n.type === 'REHABILITATION_CENTRE' ? 'Rehabilitation centre' : 'NGO'}
        actions={<Button asChild variant="outline"><Link to="/cbo/ngo-directory"><ArrowLeft /> Directory</Link></Button>} />
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <SectionCard title="About">
            {n.description && <p className="mb-4 text-sm text-ink">{n.description}</p>}
            <DetailList columns={2} items={[
              { label: 'Verification', value: n.verificationStatus === 'VERIFIED' ? 'Verified by Mirembe' : 'Not verified' },
              { label: 'Verified on', value: n.verificationStatus === 'VERIFIED' && n.verifiedAt ? formatDate(n.verifiedAt) : null },
              { label: 'Capacity', value: n.availableCapacity > 0 ? `${formatNumber(n.availableCapacity)} more cases` : 'Full' },
              { label: 'District', value: n.district },
              { label: 'Districts served', value: n.districtsServed.length ? n.districtsServed.join(', ') : null, wide: true },
              { label: 'Communities served', value: n.communitiesServed || null, wide: true },
              { label: 'Operating hours', value: n.operatingHours },
            ]} />
          </SectionCard>
          <SectionCard title="Services">
            {!n.services.length ? <p className="text-sm text-ink-muted">No active services listed.</p> : (
              <ul className="space-y-3">
                {n.services.map((s) => (
                  <li key={s.id} className="rounded-xl border border-mist-200 p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium text-ink">{s.name}</p><CategoryTag category={s.category} short /></div>
                    {s.description && <p className="mt-1 text-ink-muted">{s.description}</p>}
                    <DetailList className="mt-3" columns={2} items={[
                      { label: 'Eligibility', value: s.eligibility },
                      { label: 'Availability', value: s.availability.toLowerCase().replaceAll('_', ' ') },
                      { label: 'Districts', value: s.districtsServed.length ? s.districtsServed.join(', ') : null },
                      { label: 'Subcounties', value: s.subcounties.length ? s.subcounties.join(', ') : null },
                      { label: 'Referral requirements', value: s.referralRequirements },
                      { label: 'How to apply', value: s.applicationInstructions },
                      { label: 'Contact', value: [s.contactPerson, s.contactPhone, s.contactEmail].filter(Boolean).join(' · ') || null },
                    ]} />
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
        <SectionCard title="Contact">
          <DetailList items={[
            { label: 'Email', value: <a className="text-brand-700 hover:underline" href={`mailto:${n.email}`}>{n.email}</a> },
            { label: 'Phone', value: n.phone },
            { label: 'Website', value: n.website },
            { label: 'Address', value: n.type === 'REHABILITATION_CENTRE' ? null : n.address },
          ]} />
        </SectionCard>
      </div>
    </>
  );
}
