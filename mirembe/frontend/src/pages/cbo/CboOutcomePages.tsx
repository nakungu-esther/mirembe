// CBO pages built on its own reports and support requests: verified cases, case outcomes and
// escalations. The API returns only the signed-in CBO's records.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, FileCheck2, Plus, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { DataTable } from '@/components/tables/DataTable';
import { RefLink } from '@/components/requests/RequestParts';
import { REPORT_STATUS, REQUEST_STATUS } from '@/constants/status';
import { useListState } from '@/hooks/useListState';
import { cboService } from '@/services/cboService';
import type { ReportListItem, SupportRequestListItem, SupportRequestStatus, UnresolvedReason } from '@/types/api';
import { formatDate, formatNumber, formatRelative } from '@/utils/format';

const UNRESOLVED_REASON: Record<UnresolvedReason, string> = {
  ALL_DECLINED: 'Every organisation declined',
  NO_RESPONSE: 'No answer within the response window',
  INTERVENTIONS_UNSUCCESSFUL: 'Support was not successful',
};

// ---------------------------------------------------------------- Verified cases
export function CboVerifiedCasesPage() {
  const list = useListState([] as const);
  const q = useQuery({
    queryKey: ['cbo', 'reports', 'verified', list.page, list.search],
    queryFn: () => cboService.listReports({ status: ['VERIFIED', 'CONVERTED_TO_SUPPORT_REQUEST'], page: list.page, pageSize: list.pageSize, search: list.search || undefined, sortBy: 'updatedAt', sortOrder: 'desc' }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<ReportListItem, unknown>[]>(() => [
    { header: 'Reference', cell: ({ row }) => <RefLink to={`/cbo/assigned-reports/${row.original.id}`}>{row.original.referenceNumber}</RefLink> },
    { header: 'Need', cell: ({ row }) => <CategoryTag category={row.original.category} short /> },
    { header: 'Location', cell: ({ row }) => <div><p className="text-forest-900">{row.original.community}</p><p className="text-xs text-ink-subtle">{row.original.district}</p></div> },
    { header: 'People', meta: { className: 'hidden md:table-cell text-right' }, cell: ({ row }) => <span className="tabular">{formatNumber(row.original.peopleAffected)}</span> },
    { header: 'Updated', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatRelative(row.original.updatedAt)}</span> },
    { header: 'Next step', cell: ({ row }) => row.original.status === 'VERIFIED'
      ? <Button asChild size="sm" variant="accent"><Link to={`/cbo/create-support-request?report=${row.original.id}`}><Plus /> Support request</Link></Button>
      : <StatusBadge meta={REPORT_STATUS[row.original.status]} size="sm" /> },
  ], []);
  return (
    <>
      <PageHeader title="Verified cases" description="Reports you confirmed in person. Turn each into a support request so NGOs and rehabilitation centres can be asked to help." />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => `/cbo/assigned-reports/${r.id}`}
        empty={<EmptyState icon={FileCheck2} title="No verified cases yet" description="Cases appear here once you record a verification on an assigned report." action={<Button asChild variant="outline"><Link to="/cbo/assigned-reports">Assigned reports</Link></Button>} />} />
    </>
  );
}

// ---------------------------------------------------------------- Shared request table
function RequestTable({ statuses, columns, empty, queryKey }: {
  statuses: SupportRequestStatus[]; columns: ColumnDef<SupportRequestListItem, unknown>[]; empty: React.ReactNode; queryKey: string;
}) {
  const list = useListState([] as const);
  const q = useQuery({
    queryKey: ['cbo', 'support-requests', queryKey, list.page],
    queryFn: () => cboService.listSupportRequests({ status: statuses, page: list.page, pageSize: list.pageSize, sortBy: 'updatedAt', sortOrder: 'desc' }),
    placeholderData: (prev) => prev,
  });
  return (
    <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
      rowHref={(r) => `/cbo/support-requests/${r.id}`} empty={empty} />
  );
}

const refColumn: ColumnDef<SupportRequestListItem, unknown> = {
  header: 'Request', cell: ({ row }) => <div className="max-w-72 min-w-0"><RefLink to={`/cbo/support-requests/${row.original.id}`}>{row.original.referenceNumber}</RefLink><p className="truncate text-xs text-ink-muted">{row.original.title}</p></div>,
};

// ---------------------------------------------------------------- Case outcomes
export function CboCaseOutcomesPage() {
  const columns = useMemo<ColumnDef<SupportRequestListItem, unknown>[]>(() => [
    refColumn,
    { header: 'Need', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <CategoryTag category={row.original.category} short /> },
    { header: 'Outcome', cell: ({ row }) => <p className="line-clamp-2 max-w-96 text-sm text-forest-900">{row.original.outcomeSummary ?? '—'}</p> },
    { header: 'Confirmed', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{row.original.outcomeConfirmedAt ? formatDate(row.original.outcomeConfirmedAt) : '—'}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={REQUEST_STATUS[row.original.status]} size="sm" /> },
  ], []);
  return (
    <>
      <PageHeader title="Case outcomes" description="Requests whose outcome you confirmed with the household, with the summary you recorded." />
      <RequestTable queryKey="outcomes" statuses={['RESOLVED', 'CLOSED']} columns={columns}
        empty={<EmptyState icon={Trophy} title="No outcomes recorded yet" description="When an organisation completes its support, confirm the outcome from the support request." action={<Button asChild variant="outline"><Link to="/cbo/support-requests">Support requests</Link></Button>} />} />
    </>
  );
}

// ---------------------------------------------------------------- Escalations
export function CboEscalationsPage() {
  const columns = useMemo<ColumnDef<SupportRequestListItem, unknown>[]>(() => [
    refColumn,
    { header: 'Why', cell: ({ row }) => <span className="text-sm text-ink-muted">{row.original.unresolvedReason ? UNRESOLVED_REASON[row.original.unresolvedReason] : '—'}</span> },
    { header: 'Since', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatRelative(row.original.escalatedAt ?? row.original.unresolvedAt)}</span> },
    { header: 'Administrator', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <p className="line-clamp-2 max-w-80 text-sm text-ink-muted">{row.original.escalationNotes ?? (row.original.status === 'ESCALATED' ? 'Escalated' : 'Not yet escalated')}</p> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={REQUEST_STATUS[row.original.status]} size="sm" /> },
  ], []);
  return (
    <>
      <PageHeader title="Escalations" description="Requests no organisation could take on. The administrator is alerted and may escalate them; you can also ask other organisations from the request." />
      <RequestTable queryKey="escalations" statuses={['UNRESOLVED', 'ESCALATED']} columns={columns}
        empty={<EmptyState icon={AlertTriangle} title="Nothing unresolved" description="Requests appear here when every organisation declines, nobody answers in time, or support is unsuccessful." />} />
    </>
  );
}
