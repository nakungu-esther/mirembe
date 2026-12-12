// /admin/compliance — reports CBOs have submitted to Mirembe for review. Drafts are never shown.
// Mirembe stores and tracks these documents; it does not file them with any government authority.
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DetailList } from '@/components/common/DetailList';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { FileList, History } from '@/components/cbo/CboParts';
import { COMPLIANCE_NOTICE, COMPLIANCE_STATUS, COMPLIANCE_TYPE, actionLabel } from '@/constants/cbo';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { api, cleanParams, data, paged } from '@/services/api';
import { ApiError } from '@/services/api';
import type { ApiData, ListParams, Paged } from '@/types/api';
import type { ComplianceReport, ComplianceReportStatus, ComplianceReportType } from '@/types/cbo';
import { formatDate, formatDateTime } from '@/utils/format';

type ReviewStatus = 'UNDER_REVIEW' | 'ACCEPTED' | 'CHANGES_REQUESTED';
const adminComplianceService = {
  list: async (f?: ListParams & { type?: ComplianceReportType; status?: ComplianceReportStatus }) =>
    paged(await api.get<Paged<ComplianceReport>>('/admin/compliance-reports', { params: cleanParams(f) })),
  get: async (id: string) => data(await api.get<ApiData<ComplianceReport>>(`/admin/compliance-reports/${id}`)),
  review: async (id: string, status: ReviewStatus, note?: string) =>
    data(await api.patch<ApiData<ComplianceReport>>(`/admin/compliance-reports/${id}/review`, { status, note })),
};
const keys = ['admin', 'compliance'] as const;
const money = (v: string | null | undefined) => (v == null ? null : `UGX ${Number(v).toLocaleString()}`);
const REVIEWABLE: ComplianceReportStatus[] = ['SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED', 'CHANGES_REQUESTED'];

export function AdminComplianceReportsPage() {
  const list = useListState(['type', 'status'] as const);
  const q = useQuery({
    queryKey: [...keys, list.page, list.filters],
    queryFn: () => adminComplianceService.list({ page: list.page, pageSize: list.pageSize, type: (list.filters.type || undefined) as ComplianceReportType | undefined, status: (list.filters.status || undefined) as ComplianceReportStatus | undefined }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<ComplianceReport, unknown>[]>(() => [
    { header: 'Report', cell: ({ row }) => <div><Link to={`/admin/compliance/${row.original.id}`} className="font-medium text-ink hover:text-brand-700">{row.original.title}</Link><p className="text-xs text-ink-subtle">{COMPLIANCE_TYPE[row.original.type].label}</p></div> },
    { header: 'CBO', cell: ({ row }) => <span className="text-ink">{row.original.organization.name}</span> },
    { header: 'Period', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatDate(row.original.periodStart)} – {formatDate(row.original.periodEnd)}</span> },
    { header: 'Submitted', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{row.original.submittedAt ? formatDate(row.original.submittedAt) : '—'}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={COMPLIANCE_STATUS[row.original.status]} size="sm" /> },
  ], []);
  return (
    <>
      <PageHeader title="CBO compliance reports" description="Activity and financial reports, work plans and annual returns CBOs have submitted." />
      <p className="mb-4 rounded-lg bg-mist-50 p-3 text-sm text-ink-muted ring-1 ring-mist-200">{COMPLIANCE_NOTICE}</p>
      <TableToolbar hasFilters={list.hasFilters} onClear={list.clear}
        filters={[
          { key: 'type', label: 'Types', value: list.filters.type, options: (Object.keys(COMPLIANCE_TYPE) as ComplianceReportType[]).map((t) => ({ value: t, label: COMPLIANCE_TYPE[t].label })), onChange: (v) => list.setFilter('type', v) },
          { key: 'status', label: 'Statuses', value: list.filters.status, options: REVIEWABLE.map((s) => ({ value: s, label: COMPLIANCE_STATUS[s].label })), onChange: (v) => list.setFilter('status', v) },
        ]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => `/admin/compliance/${r.id}`}
        empty={<EmptyState icon={FileText} title="Nothing submitted" description="Reports appear here when a CBO submits them." />} />
    </>
  );
}

export function AdminComplianceReportPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: [...keys, id], queryFn: () => adminComplianceService.get(id) });
  const [action, setAction] = useState<ReviewStatus | null>(null);
  const [note, setNote] = useState('');
  const review = useActionMutation({
    mutationFn: () => adminComplianceService.review(id, action!, note || undefined),
    success: 'Review recorded', invalidate: [keys], onSuccess: () => { setAction(null); setNote(''); },
  });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Report not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const r = q.data;
  const open = r.status === 'SUBMITTED' || r.status === 'UNDER_REVIEW';
  return (
    <>
      <PageHeader title={r.title} description={`${COMPLIANCE_TYPE[r.type].label} · ${r.organization.name}`}
        actions={<>
          <StatusBadge meta={COMPLIANCE_STATUS[r.status]} />
          {r.status === 'SUBMITTED' && <Button variant="outline" onClick={() => setAction('UNDER_REVIEW')}>Start review</Button>}
          {open && <Button variant="outline" onClick={() => setAction('CHANGES_REQUESTED')}>Request changes</Button>}
          {open && <Button onClick={() => setAction('ACCEPTED')}>Accept</Button>}
        </>} />
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <SectionCard title="Report">
            <DetailList columns={2} items={[
              { label: 'Period', value: `${formatDate(r.periodStart)} – ${formatDate(r.periodEnd)}` },
              { label: 'Submitted', value: r.submittedAt ? formatDateTime(r.submittedAt) : null },
              { label: 'Summary', value: r.summary, wide: true },
              { label: 'Total income', value: money(r.totalIncome) },
              { label: 'Total expenditure', value: money(r.totalExpenditure) },
              { label: 'Budget', value: money(r.budgetAmount) },
              { label: 'Review note', value: r.reviewNote, wide: true },
            ]} />
          </SectionCard>
          <SectionCard title="History"><History items={(r.history ?? []).map((h) => ({ id: h.id, label: actionLabel(h.action), at: h.createdAt, by: h.actor?.fullName }))} /></SectionCard>
        </div>
        <SectionCard title="Documents"><FileList files={r.files} /></SectionCard>
      </div>
      <ConfirmDialog open={!!action} onOpenChange={(o) => !o && setAction(null)} pending={review.isPending}
        confirmDisabled={action === 'CHANGES_REQUESTED' && note.trim().length < 5} onConfirm={() => review.mutate()}
        confirmLabel={action === 'ACCEPTED' ? 'Accept' : action === 'CHANGES_REQUESTED' ? 'Request changes' : 'Start review'}
        title={action === 'ACCEPTED' ? 'Accept this report?' : action === 'CHANGES_REQUESTED' ? 'Request changes?' : 'Start reviewing this report?'}
        description="The CBO is notified.">
        {action !== 'UNDER_REVIEW' && (
          <div className="space-y-2">
            <Label htmlFor="review-note">{action === 'CHANGES_REQUESTED' ? 'What needs to change' : 'Note (optional)'}</Label>
            <Textarea id="review-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}
