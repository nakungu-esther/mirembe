import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, ArrowRight, CheckCircle2, HandHeart, MapPin, Network, Send, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import {
  RefLink, ReferralBoard, ReferralTally, RequestDetails, RequestHeader, RequestTimeline, UnresolvedBanner,
} from '@/components/requests/RequestParts';
import { CATEGORIES, categoryLabel } from '@/constants/categories';
import { REFERRAL_STATUS, REQUEST_STATUS, UNRESOLVED_REASON, URGENCY } from '@/constants/status';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { adminService } from '@/services/adminService';
import { ApiError } from '@/services/api';
import { cn } from '@/lib/utils';
import type { ReferralSummary, SupportCategory, SupportRequestDetail, SupportRequestListItem, SupportRequestStatus, UnresolvedRequest, Urgency } from '@/types/api';
import { formatRelative, pluralize } from '@/utils/format';
import { adminKeys } from './AdminPlatformPages';

/** Small dots, one per NGO, coloured by its answer. */
export function ReferralDots({ referrals }: { referrals: ReferralSummary[] }) {
  if (referrals.length === 0) return <span className="text-xs text-ink-subtle">Not sent</span>;
  const tone = { PENDING: 'bg-amber-400', ACCEPTED: 'bg-emerald-600', DECLINED: 'bg-red-500', MORE_INFORMATION_REQUIRED: 'bg-brand-400', CANCELLED: 'bg-mist-300' } as const;
  return (
    <span className="flex items-center gap-2">
      <span className="flex -space-x-0.5">{referrals.map((r) => <span key={r.id} title={`${r.ngo.name}: ${REFERRAL_STATUS[r.status].label}`} className={cn('size-2.5 rounded-full ring-2 ring-white', tone[r.status])} />)}</span>
      <span className="tabular text-xs text-ink-muted">{referrals.filter((r) => r.status === 'ACCEPTED').length}/{referrals.length} accepted</span>
    </span>
  );
}

function useRequestColumns(base: string): ColumnDef<SupportRequestListItem, unknown>[] {
  return useMemo(() => [
    { header: 'Request', cell: ({ row }) => (
      <div className="min-w-0 max-w-72">
        <RefLink to={`${base}/${row.original.id}`}>{row.original.referenceNumber}</RefLink>
        <p className="truncate text-xs text-ink-muted">{row.original.title}</p>
      </div>
    ) },
    { header: 'Need', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <CategoryTag category={row.original.category} short /> },
    { header: 'CBO', meta: { className: 'hidden xl:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{row.original.cbo.name}</span> },
    { header: 'Urgency', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <StatusBadge meta={URGENCY[row.original.urgency]} size="sm" /> },
    { header: 'NGO answers', cell: ({ row }) => <ReferralDots referrals={row.original.referrals} /> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={REQUEST_STATUS[row.original.status]} size="sm" /> },
  ], [base]);
}

// ---------------------------------------------------------------- Support requests and referrals
export function AdminSupportRequestsPage() {
  const list = useListState(['status', 'category', 'urgency', 'cboId'] as const);
  const columns = useRequestColumns('/admin/support-requests');
  const q = useQuery({
    queryKey: [...adminKeys.requests, list.page, list.search, list.filters],
    queryFn: () => adminService.listSupportRequests({
      page: list.page, pageSize: list.pageSize, search: list.search || undefined,
      status: list.filters.status ? [list.filters.status as SupportRequestStatus] : undefined,
      category: (list.filters.category || undefined) as SupportCategory | undefined, urgency: (list.filters.urgency || undefined) as Urgency | undefined,
      cboId: list.filters.cboId || undefined,
    }),
    placeholderData: (prev) => prev,
  });
  return (
    <>
      <PageHeader title="Support requests" description="Every support request on the platform and how each NGO or rehabilitation centre has answered its referral." />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search reference or title' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[
          { key: 'status', label: 'Statuses', value: list.filters.status, options: Object.entries(REQUEST_STATUS).filter(([k]) => k !== 'DRAFT').map(([v, m]) => ({ value: v, label: m.label })), onChange: (v) => list.setFilter('status', v) },
          { key: 'category', label: 'Categories', value: list.filters.category, options: CATEGORIES.map((c) => ({ value: c.value, label: c.label })), onChange: (v) => list.setFilter('category', v) },
          { key: 'urgency', label: 'Urgencies', value: list.filters.urgency, options: Object.entries(URGENCY).map(([v, m]) => ({ value: v, label: m.label })), onChange: (v) => list.setFilter('urgency', v) },
        ]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => `/admin/support-requests/${r.id}`}
        getRowClassName={(r) => (r.status === 'UNRESOLVED' ? 'bg-red-50/40' : undefined)}
        empty={<EmptyState icon={Network} title={list.hasFilters ? 'No requests match' : 'No support requests yet'} description={list.hasFilters ? 'Try a different filter.' : 'CBOs create support requests from verified cases.'} />} />
    </>
  );
}

// ---------------------------------------------------------------- Escalations
export function AdminEscalationsPage() {
  const list = useListState([] as const);
  const columns = useRequestColumns('/admin/support-requests');
  const q = useQuery({
    queryKey: [...adminKeys.requests, 'escalated', list.page, list.search],
    queryFn: () => adminService.listSupportRequests({ escalated: true, page: list.page, pageSize: list.pageSize, search: list.search || undefined }),
    placeholderData: (prev) => prev,
  });
  return (
    <>
      <PageHeader title="Escalations" description="Requests you escalated, including those where help was later found." />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search reference or title' }} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => `/admin/support-requests/${r.id}`}
        empty={<EmptyState icon={Send} title="No escalations" description="Unresolved requests you escalate appear here." />} />
    </>
  );
}

// ---------------------------------------------------------------- Unresolved
export function AdminUnresolvedPage() {
  const q = useQuery({ queryKey: adminKeys.unresolved, queryFn: adminService.unresolved });
  const [items, open, escalated] = useMemo(() => {
    const all = q.data ?? [];
    return [all, all.filter((r) => r.status === 'UNRESOLVED'), all.filter((r) => r.status === 'ESCALATED')];
  }, [q.data]);
  return (
    <>
      <PageHeader title="Unresolved requests" description="No request is left behind. These need someone to step in." />
      {q.isLoading ? <PageSkeleton /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : items.length === 0 ? (
        <SectionCard><EmptyState icon={CheckCircle2} title="Nothing is unresolved" description="Every support request has at least one NGO working on it, or is still within its response window." /></SectionCard>
      ) : (
        <div className="space-y-6">
          <UnresolvedGroup title="Waiting for escalation" items={open} empty="None waiting." />
          <UnresolvedGroup title="Escalated, still looking for help" items={escalated} empty="None escalated." />
        </div>
      )}
    </>
  );
}

function UnresolvedGroup({ title, items, empty }: { title: string; items: UnresolvedRequest[]; empty: string }) {
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold tracking-wide text-ink-subtle uppercase">{title} <span className="tabular rounded-full bg-mist-200 px-2 py-0.5 text-xs text-ink-muted">{items.length}</span></h2>
      {items.length === 0 ? <p className="text-sm text-ink-muted">{empty}</p> : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {items.map((r) => (
            <li key={r.id}>
              <Link to={`/admin/support-requests/${r.id}`} className="group block rounded-xl border border-red-200 bg-white p-5 shadow-card transition-shadow hover:shadow-raised">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="tabular text-xs font-semibold text-ink-subtle">{r.referenceNumber} · {r.cbo.name}</p>
                    <p className="mt-1 truncate font-semibold text-ink">{r.title}</p>
                  </div>
                  <StatusBadge meta={REQUEST_STATUS[r.status]} size="sm" />
                </div>
                <p className="mt-3 flex items-center gap-2 text-sm text-red-800"><AlertTriangle className="size-4 shrink-0" />{r.unresolvedReason ? UNRESOLVED_REASON[r.unresolvedReason] : 'No NGO has accepted'}</p>
                <div className="mt-4 flex items-center justify-between gap-3 border-t border-mist-200 pt-3 text-xs text-ink-muted">
                  <span className="flex items-center gap-1.5"><MapPin className="size-3" />{r.community}, {r.district} · {categoryLabel(r.category)}</span>
                  <span>{r.unresolvedAt ? `Flagged ${formatRelative(r.unresolvedAt)}` : ''}</span>
                </div>
                <div className="mt-3 flex items-center justify-between"><ReferralDots referrals={r.referrals} /><ArrowRight className="size-4 text-ink-subtle transition-transform group-hover:translate-x-0.5" /></div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- Request detail (admin)
export function AdminSupportRequestPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: [...adminKeys.requests, id], queryFn: () => adminService.getSupportRequest(id) });
  const [escalating, setEscalating] = useState(false);
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Support request not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const r = q.data;
  return (
    <>
      <RequestHeader request={r} actions={<>
        <Button asChild variant="outline"><Link to={`/admin/organisations/${r.cbo.id}`}>{r.cbo.name}</Link></Button>
        <Button asChild variant="outline"><Link to={`/admin/reports/${r.report.id}`}>View report {r.report.referenceNumber}</Link></Button>
      </>} />
      <UnresolvedBanner request={r}>
        {r.status === 'UNRESOLVED' && <Button variant="destructive" onClick={() => setEscalating(true)}><Send /> Escalate</Button>}
      </UnresolvedBanner>
      {r.status === 'ESCALATED' && <AlternativeNgos request={r} />}
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <SectionCard title="NGO responses" description="Each NGO answers independently.">
            <ReferralTally referrals={r.referrals} />
            <div className="mt-4"><ReferralBoard referrals={r.referrals} ngoHref={(id) => `/admin/organisations/${id}`} /></div>
          </SectionCard>
          <RequestDetails request={r} showReporter reportTo={`/admin/reports/${r.report.id}`} />
        </div>
        <RequestTimeline request={r} />
      </div>
      {escalating && <EscalateDialog request={r} onClose={() => setEscalating(false)} />}
    </>
  );
}

function useAlternatives(id: string, enabled: boolean) {
  return useQuery({ queryKey: [...adminKeys.requests, id, 'alternatives'], queryFn: () => adminService.alternativeNgos(id), enabled });
}

function NgoPicker({ id, selected, onToggle }: { id: string; selected: string[]; onToggle: (ngoId: string) => void }) {
  const alt = useAlternatives(id, true);
  if (alt.isLoading) return <div className="h-32 animate-pulse rounded-xl bg-mist-100" />;
  if (alt.error) return <ErrorState error={alt.error} onRetry={() => void alt.refetch()} />;
  const options = (alt.data ?? []).filter((n) => !n.alreadyReferred);
  if (options.length === 0) return <EmptyState compact icon={HandHeart} title="No other eligible NGOs" description="Every verified NGO offering this support has already been asked, or has no capacity." />;
  return (
    <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
      {options.map((n) => (
        <li key={n.id}>
          <label className={cn('flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors', selected.includes(n.id) ? 'border-brand-500 bg-brand-50/50' : 'border-mist-300 hover:border-brand-200')}>
            <Checkbox checked={selected.includes(n.id)} onCheckedChange={() => onToggle(n.id)} className="mt-0.5" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">{n.name}</span>
              <span className="block text-xs text-ink-muted">{n.district} · capacity {n.availableCapacity}</span>
              {n.reasons.length > 0 && <span className="mt-1 block text-xs text-brand-700">{n.reasons.join(' · ')}</span>}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

function EscalateDialog({ request, onClose }: { request: SupportRequestDetail; onClose: () => void }) {
  const [notes, setNotes] = useState('');
  const [ngoIds, setNgoIds] = useState<string[]>([]);
  const toggle = (id: string) => setNgoIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const escalate = useActionMutation({
    mutationFn: () => adminService.escalate(request.id, notes, ngoIds),
    success: 'Request escalated',
    successDescription: () => (ngoIds.length ? `Sent to ${pluralize(ngoIds.length, 'more NGO')}. The CBO has been notified.` : 'The CBO has been notified.'),
    invalidate: [adminKeys.requests, adminKeys.unresolved, adminKeys.dashboard],
    onSuccess: onClose,
  });
  return (
    <ConfirmDialog open onOpenChange={(o) => !o && onClose()} tone="destructive" pending={escalate.isPending} confirmDisabled={notes.trim().length < 10}
      title={`Escalate ${request.referenceNumber}`} description="Record what you are doing about it. You can also send the request to NGOs that have not been asked yet." confirmLabel="Escalate" onConfirm={() => escalate.mutate()}>
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="esc-notes">Escalation note</Label>
          <Textarea id="esc-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="e.g. Called the district health office; sending to two more NGOs." />
          <p className="text-xs text-ink-subtle">At least 10 characters. The CBO sees this note.</p>
        </div>
        <div className="space-y-2">
          <Label>Also send to <span className="font-normal text-ink-subtle">(optional)</span></Label>
          <NgoPicker id={request.id} selected={ngoIds} onToggle={toggle} />
        </div>
      </div>
    </ConfirmDialog>
  );
}

/**
 * After escalation the API does not let the administrator dispatch again (escalation happens once);
 * the CBO can still send the request to more NGOs. This lists who is still available, read-only.
 */
function AlternativeNgos({ request }: { request: SupportRequestDetail }) {
  const [open, setOpen] = useState(false);
  const alt = useAlternatives(request.id, open);
  const options = (alt.data ?? []).filter((n) => !n.alreadyReferred);
  return (
    <div className="mb-6 surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ShieldCheck className="size-5 text-brand-600" />
          <p className="text-sm text-ink">Eligible NGOs that have not been asked yet. The CBO can send the request to them.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setOpen((o) => !o)}>{open ? 'Hide' : 'Show'} NGOs</Button>
      </div>
      {open && (
        <div className="mt-4">
          {alt.isLoading ? <div className="h-24 animate-pulse rounded-xl bg-mist-100" /> : alt.error ? <ErrorState error={alt.error} onRetry={() => void alt.refetch()} /> : options.length === 0 ? (
            <p className="text-sm text-ink-muted">No other verified NGO with capacity offers this support.</p>
          ) : (
            <ul className="grid gap-2 md:grid-cols-2">
              {options.map((n) => (
                <li key={n.id} className="rounded-xl border border-mist-300 p-3 text-sm">
                  <p className="font-semibold text-ink">{n.name}</p>
                  <p className="text-xs text-ink-muted">{n.district} · capacity {n.availableCapacity}{n.phone && ` · ${n.phone}`}</p>
                  {n.reasons.length > 0 && <p className="mt-1 text-xs text-brand-700">{n.reasons.join(' · ')}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
