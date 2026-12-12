// CBO case outcomes and escalations (No Request Left Behind). The API returns only the signed-in
// CBO's records; outcomes are recorded from the support request.
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { DetailList } from '@/components/common/DetailList';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { RefLink } from '@/components/requests/RequestParts';
import { FileList, useCan } from '@/components/cbo/CboParts';
import { ESCALATION_NOTE_KIND, ESCALATION_REASON, OUTCOME_STATUS } from '@/constants/cbo';
import { REQUEST_STATUS, URGENCY } from '@/constants/status';
import { useListState } from '@/hooks/useListState';
import { cboService } from '@/services/cboService';
import { ApiError } from '@/services/api';
import type { CaseOutcome, CaseOutcomeStatus, EscalationItem, EscalationReason } from '@/types/cbo';
import { formatDate, formatDateTime, formatNumber, formatRelative } from '@/utils/format';
import { EscalationNoteDialog } from './CboRequestsPages';

// ---------------------------------------------------------------- Case outcomes
export function CboCaseOutcomesPage() {
  const list = useListState(['status'] as const);
  const q = useQuery({
    queryKey: ['cbo', 'outcomes', list.page, list.search, list.filters],
    queryFn: () => cboService.listOutcomes({ page: list.page, pageSize: list.pageSize, search: list.search || undefined, status: (list.filters.status || undefined) as CaseOutcomeStatus | undefined }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<CaseOutcome, unknown>[]>(() => [
    { header: 'Request', cell: ({ row }) => row.original.supportRequest && <div className="max-w-72 min-w-0"><RefLink to={`/cbo/support-requests/${row.original.supportRequest.id}`}>{row.original.supportRequest.referenceNumber}</RefLink><p className="truncate text-xs text-ink-muted">{row.original.supportRequest.title}</p></div> },
    { header: 'Need', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => row.original.supportRequest && <CategoryTag category={row.original.supportRequest.category} short /> },
    { header: 'Assistance received', cell: ({ row }) => <p className="line-clamp-2 max-w-80 text-sm text-ink">{row.original.assistanceReceived}</p> },
    { header: 'People', meta: { className: 'hidden md:table-cell text-right' }, cell: ({ row }) => <span className="tabular">{formatNumber(row.original.peopleSupported)}</span> },
    { header: 'Recorded', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatDate(row.original.createdAt)}</span> },
    { header: 'Outcome', cell: ({ row }) => <StatusBadge meta={OUTCOME_STATUS[row.original.status]} size="sm" /> },
  ], []);
  return (
    <>
      <PageHeader title="Case outcomes" description="Outcomes you confirmed for your support requests. A request is resolved only when an organisation has completed its support." />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search reference or title' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[{ key: 'status', label: 'Outcomes', value: list.filters.status, options: (Object.keys(OUTCOME_STATUS) as CaseOutcomeStatus[]).map((s) => ({ value: s, label: OUTCOME_STATUS[s].label })), onChange: (v) => list.setFilter('status', v) }]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(o) => `/cbo/case-outcomes/${o.id}`}
        empty={<EmptyState icon={Trophy} title={list.hasFilters ? 'Nothing matches' : 'No outcomes recorded yet'} description="Record an outcome from a support request once you have checked it with the people supported." action={<Button asChild variant="outline"><Link to="/cbo/support-requests">Support requests</Link></Button>} />} />
    </>
  );
}

export function CboCaseOutcomePage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['cbo', 'outcomes', id], queryFn: () => cboService.getOutcome(id) });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Outcome not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const o = q.data;
  return (
    <>
      <PageHeader title={OUTCOME_STATUS[o.status].label} description={o.supportRequest ? `${o.supportRequest.referenceNumber} · ${o.supportRequest.title}` : undefined}
        actions={o.supportRequest && <Button asChild variant="outline"><Link to={`/cbo/support-requests/${o.supportRequest.id}`}>Open the request</Link></Button>} />
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <SectionCard title="Outcome">
          <p className="mb-4 text-sm whitespace-pre-line text-ink">{o.description}</p>
          <DetailList columns={2} items={[
            { label: 'Outcome', value: <StatusBadge meta={OUTCOME_STATUS[o.status]} size="sm" /> },
            { label: 'People supported', value: formatNumber(o.peopleSupported) },
            { label: 'Assistance received', value: o.assistanceReceived, wide: true },
            { label: 'Remaining needs', value: o.remainingNeeds, wide: true },
            { label: 'Follow-up', value: o.followUpRequired ? `Required${o.followUpDate ? ` by ${formatDate(o.followUpDate)}` : ''}` : 'Not required' },
            { label: 'Recorded', value: `${formatDateTime(o.createdAt)}${o.confirmedBy ? ` by ${o.confirmedBy.fullName}` : ''}` },
          ]} />
        </SectionCard>
        <div className="space-y-4">
          <SectionCard title="Intervention">
            {o.intervention ? (
              <DetailList items={[
                { label: 'Organisation', value: o.intervention.ngo.name },
                { label: 'Support', value: o.intervention.assistanceProvided },
                { label: 'Completed', value: o.intervention.completionDate ? formatDate(o.intervention.completionDate) : null },
              ]} />
            ) : <p className="text-sm text-ink-muted">Not linked to an intervention.</p>}
            {o.intervention && <Button asChild size="sm" variant="outline" className="mt-3"><Link to={`/cbo/interventions/${o.intervention.id}`}>Intervention details</Link></Button>}
          </SectionCard>
          <SectionCard title="Evidence"><FileList files={o.files} /></SectionCard>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Escalations
const REASONS = Object.keys(ESCALATION_REASON) as EscalationReason[];

export function CboEscalationsPage() {
  const can = useCan();
  const list = useListState(['reason'] as const);
  const [note, setNote] = useState<{ id: string; kind: 'FOLLOW_UP' | 'ALTERNATIVE_PROVIDER_REQUEST' } | null>(null);
  const reason = (list.filters.reason || undefined) as EscalationReason | undefined;
  const q = useQuery({
    queryKey: ['cbo', 'escalations', list.page, reason],
    queryFn: () => cboService.escalations({ page: list.page, pageSize: list.pageSize, reason }),
    placeholderData: (prev) => prev,
  });
  const counts = q.data?.meta.counts;
  const columns = useMemo<ColumnDef<EscalationItem, unknown>[]>(() => [
    { header: 'Request', cell: ({ row }) => <div className="max-w-72 min-w-0"><RefLink to={`/cbo/support-requests/${row.original.id}`}>{row.original.referenceNumber}</RefLink><p className="truncate text-xs text-ink-muted">{row.original.title}</p></div> },
    { header: 'Why it needs attention', cell: ({ row }) => <ul className="space-y-0.5 text-sm text-ink-muted">{row.original.reasons.map((r) => <li key={r}>{ESCALATION_REASON[r]}</li>)}</ul> },
    { header: 'Urgency', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <StatusBadge meta={URGENCY[row.original.urgency]} size="sm" /> },
    { header: 'Latest note', meta: { className: 'hidden xl:table-cell' }, cell: ({ row }) => row.original.lastNote
      ? <p className="line-clamp-2 max-w-72 text-xs text-ink-muted"><span className="font-medium text-ink">{ESCALATION_NOTE_KIND[row.original.lastNote.kind]}</span> · {formatRelative(row.original.lastNote.createdAt)}<br />{row.original.lastNote.note}</p>
      : <span className="text-xs text-ink-subtle">None yet</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={REQUEST_STATUS[row.original.status]} size="sm" /> },
    ...(can('CASES_MANAGE') ? [{
      id: 'actions', header: '', cell: ({ row }: { row: { original: EscalationItem } }) => (
        <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          <Button size="xs" variant="outline" onClick={() => setNote({ id: row.original.id, kind: 'FOLLOW_UP' })}>Follow-up note</Button>
          <Button size="xs" variant="outline" onClick={() => setNote({ id: row.original.id, kind: 'ALTERNATIVE_PROVIDER_REQUEST' })}>Ask for alternatives</Button>
        </div>
      ),
    } as ColumnDef<EscalationItem, unknown>] : []),
  ], [can]);
  return (
    <>
      <PageHeader title="Escalations" description="Requests that have not been resolved. Nothing here is closed automatically: each stays until you record an outcome." />
      <TableToolbar hasFilters={list.hasFilters} onClear={list.clear}
        filters={[{ key: 'reason', label: 'Reasons', value: list.filters.reason, options: REASONS.map((r) => ({ value: r, label: `${ESCALATION_REASON[r]}${counts ? ` (${counts[r]})` : ''}` })), onChange: (v) => list.setFilter('reason', v) }]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => `/cbo/support-requests/${r.id}`}
        empty={<EmptyState icon={AlertTriangle} title={list.hasFilters ? 'Nothing matches' : 'Nothing needs escalation'} description="Requests appear here when every organisation declines, nobody answers in time, an intervention fails or runs late, or the administrator escalates one." />} />
      {note && <EscalationNoteDialog requestId={note.id} kind={note.kind} onClose={() => setNote(null)} />}
    </>
  );
}
