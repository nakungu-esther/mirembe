import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Ban, Building2, CheckCircle2, ClipboardCheck, Eye, Inbox, Loader2, MapPin, Phone, User, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { DetailList } from '@/components/common/DetailList';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { districtOptions } from '@/components/forms/fields';
import { Note, RefLink } from '@/components/requests/RequestParts';
import { CATEGORIES, categoryLabel } from '@/constants/categories';
import { languageByCode } from '@/i18n/languages';
import { REFERRAL_STATUS, REPORT_STATUS, REQUEST_STATUS, URGENCY, VERIFICATION_STATUS } from '@/constants/status';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { adminService } from '@/services/adminService';
import { ApiError } from '@/services/api';
import { cn } from '@/lib/utils';
import type { Organization, ReportDetail, ReportListItem, ReportStatus, SupportCategory } from '@/types/api';
import { formatDate, formatDateTime, formatNumber, formatRelative, pluralize } from '@/utils/format';
import { adminKeys } from './AdminPlatformPages';

function useReportColumns(): ColumnDef<ReportListItem, unknown>[] {
  return useMemo(() => [
    { header: 'Reference', cell: ({ row }) => <RefLink to={`/admin/reports/${row.original.id}`}>{row.original.referenceNumber}</RefLink> },
    { header: 'Need', cell: ({ row }) => <CategoryTag category={row.original.category} short /> },
    { header: 'Location', cell: ({ row }) => <div className="min-w-0"><p className="truncate text-ink">{row.original.community}</p><p className="text-xs text-ink-subtle">{row.original.district}</p></div> },
    { header: 'People', meta: { className: 'hidden md:table-cell text-right' }, cell: ({ row }) => <span className="tabular">{formatNumber(row.original.peopleAffected)}</span> },
    { header: 'CBO', meta: { className: 'hidden xl:table-cell' }, cell: ({ row }) => row.original.assignedCbo
      ? <Link to={`/admin/organisations/${row.original.assignedCbo.id}`} className="hover:underline" onClick={(e) => e.stopPropagation()}>{row.original.assignedCbo.name}</Link>
      : <span className="text-ink-subtle">—</span> },
    { header: 'Received', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <span className="whitespace-nowrap text-ink-muted" title={formatDateTime(row.original.createdAt)}>{formatRelative(row.original.createdAt)}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={REPORT_STATUS[row.original.status]} size="sm" /> },
  ], []);
}

// ---------------------------------------------------------------- All reports
export function AdminReportsPage() {
  const list = useListState(['status', 'category', 'district', 'assignedCboId'] as const);
  const columns = useReportColumns();
  const q = useQuery({
    queryKey: [...adminKeys.reports, list.page, list.search, list.filters],
    queryFn: () => adminService.listReports({
      page: list.page, pageSize: list.pageSize, search: list.search || undefined,
      status: (list.filters.status || undefined) as ReportStatus | undefined, category: (list.filters.category || undefined) as SupportCategory | undefined, district: list.filters.district || undefined,
      assignedCboId: list.filters.assignedCboId || undefined,
    }),
    placeholderData: (prev) => prev,
  });
  return (
    <>
      <PageHeader title="Incoming reports" description="Every community report, from first submission to a support request." />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search reference, community or text' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[
          { key: 'status', label: 'Statuses', value: list.filters.status, options: Object.entries(REPORT_STATUS).map(([v, m]) => ({ value: v, label: m.label })), onChange: (v) => list.setFilter('status', v) },
          { key: 'category', label: 'Categories', value: list.filters.category, options: CATEGORIES.map((c) => ({ value: c.value, label: c.label })), onChange: (v) => list.setFilter('category', v) },
          { key: 'district', label: 'Districts', value: list.filters.district, options: districtOptions, onChange: (v) => list.setFilter('district', v) },
        ]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => `/admin/reports/${r.id}`}
        empty={<EmptyState icon={Inbox} title={list.hasFilters ? 'No reports match' : 'No reports yet'} description={list.hasFilters ? 'Try a different search or filter.' : 'Reports submitted by the public appear here.'} />} />
    </>
  );
}

// ---------------------------------------------------------------- Assignment queue
export function AdminAssignQueuePage() {
  const list = useListState([] as const);
  const columns = useReportColumns();
  const q = useQuery({
    queryKey: [...adminKeys.reports, 'queue', list.page, list.search],
    queryFn: () => adminService.listReports({ status: 'UNDER_REVIEW', page: list.page, pageSize: list.pageSize, search: list.search || undefined, sortBy: 'createdAt', sortOrder: 'asc' }),
    placeholderData: (prev) => prev,
  });
  const waiting = useQuery({ queryKey: [...adminKeys.reports, 'submitted-count'], queryFn: () => adminService.listReports({ status: 'SUBMITTED', pageSize: 1 }) });
  return (
    <>
      <PageHeader title="Assign reports" description="Reviewed reports waiting for a CBO. Oldest first." />
      {!!waiting.data?.meta.total && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-100">
          <span>{pluralize(waiting.data.meta.total, 'new report')} still need a first review before they can be assigned.</span>
          <Button asChild size="xs" variant="outline"><Link to="/admin/reports?status=SUBMITTED">Review them</Link></Button>
        </div>
      )}
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search reference or community' }} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => `/admin/reports/${r.id}`}
        empty={<EmptyState icon={ClipboardCheck} title="Nothing to assign" description="Reports appear here once you start reviewing them." />} />
    </>
  );
}

// ---------------------------------------------------------------- Report detail
export function AdminReportDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: [...adminKeys.reports, id], queryFn: () => adminService.getReport(id) });
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [notes, setNotes] = useState('');
  const invalidate = [adminKeys.reports, adminKeys.dashboard];
  const verify = useActionMutation({
    mutationFn: () => adminService.verifyReport(id, notes),
    success: 'Report verified', successDescription: 'The assigned CBO can now create a support request from it.',
    invalidate, onSuccess: () => { setVerifying(false); setNotes(''); },
  });

  const startReview = useActionMutation({ mutationFn: () => adminService.reviewReport(id, { action: 'START_REVIEW' }), success: 'Report is now under review', invalidate });
  const reject = useActionMutation({
    mutationFn: () => adminService.reviewReport(id, { action: 'REJECT', reason }),
    success: 'Report rejected', invalidate, onSuccess: () => { setRejecting(false); setReason(''); },
  });

  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Report not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const r = q.data;
  const canReject = r.status === 'SUBMITTED' || r.status === 'UNDER_REVIEW';
  // Only administrators verify reports; CBOs act on verified reports.
  const canVerify = !r.verifiedAt && (r.status === 'UNDER_REVIEW' || r.status === 'ASSIGNED');

  return (
    <>
      <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular text-sm font-semibold text-ink-subtle">{r.referenceNumber}</span>
            <StatusBadge meta={REPORT_STATUS[r.status]} />
            {r.urgency && <StatusBadge meta={URGENCY[r.urgency]} />}
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-[28px]">{(r.categories?.length ? r.categories : [r.category]).map((item) => categoryLabel(item)).join(', ')} in {r.community}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted"><MapPin className="size-4" /> {[r.subcounty, `${r.district} district`].filter(Boolean).join(', ')} · {pluralize(r.peopleAffected, 'person', 'people')} affected · received {formatDateTime(r.createdAt)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canReject && <Button variant="destructive-outline" onClick={() => setRejecting(true)}><Ban /> Reject</Button>}
          {canVerify && <Button variant="outline" onClick={() => setVerifying(true)}><CheckCircle2 /> Verify report</Button>}
          {r.status === 'SUBMITTED' && <Button onClick={() => startReview.mutate()} disabled={startReview.isPending}>{startReview.isPending ? <Loader2 className="animate-spin" /> : <Eye />} Start review</Button>}
        </div>
      </header>

      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_24rem]">
        <div className="space-y-6">
          <SectionCard title="What was reported">
            <p className="text-[15px] leading-relaxed whitespace-pre-line text-ink">{r.description}</p>
            <DetailList className="mt-6 border-t border-mist-200 pt-5" columns={3} items={[
              { label: 'People affected', value: formatNumber(r.peopleAffected) },
              { label: 'Consent to share', value: r.consentToShare ? 'Given' : 'Not recorded' },
              { label: 'Submitted language', value: languageByCode(r.submittedLanguage).endonym },
              { label: 'Reporter', value: r.reporterName ? <span className="inline-flex items-center gap-1.5"><User className="size-3.5 text-ink-subtle" />{r.reporterName}</span> : 'Anonymous' },
              { label: 'Contact', value: r.reporterContact ? <span className="inline-flex items-center gap-1.5"><Phone className="size-3.5 text-ink-subtle" />{r.reporterContact}</span> : null },
            ]} />
          </SectionCard>

          {r.status === 'REJECTED' && r.rejectionReason && (
            <SectionCard title="Rejected"><Note tone="danger" label={`By ${r.reviewedBy?.fullName ?? 'an administrator'} · ${formatDate(r.reviewedAt)}`}>{r.rejectionReason}</Note></SectionCard>
          )}

          <SectionCard title="Verification" description="Administrators verify reports before a CBO can request support for them.">
            {r.verifiedAt
              ? <Note tone="success" label={`By ${r.verifiedBy?.fullName ?? 'an administrator'} · ${formatDate(r.verifiedAt)}`}>{r.verificationNotes}</Note>
              : <p className="text-sm text-ink-muted">Not verified yet.{r.status === 'SUBMITTED' && ' Start the review first.'}</p>}
          </SectionCard>

          {(r.recipients?.length ?? 0) > 0 && (
            <SectionCard title="Community organisations" description="The same report was sent to the administrator and to these organisations.">
              <ul className="divide-y divide-mist-200">
                {r.recipients!.map((row) => (
                  <li key={row.organizationId} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <Link to={`/admin/organisations/${row.organization.id}`} className="font-medium text-brand-700 hover:underline">{row.organization.name}</Link>
                    {row.acceptedAt
                      ? <span className="text-emerald-800">Accepted {formatDate(row.acceptedAt)}</span>
                      : <span className="text-ink-subtle">Not accepted yet</span>}
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}

          {r.verifications.length > 0 && (
            <SectionCard title="Earlier field verifications" description="Recorded by the CBO before verification moved to administrators. Kept as history.">
              <ol className="space-y-4">
                {r.verifications.map((v) => (
                  <li key={v.id} className="rounded-xl border border-mist-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge meta={VERIFICATION_STATUS[v.status]} size="sm" />
                      <span className="text-xs text-ink-subtle">{formatDate(v.verificationDate)}{v.verifiedBy && ` · ${v.verifiedBy.fullName}`}</span>
                    </div>
                    <p className="mt-2 text-sm whitespace-pre-line text-ink">{v.findings}</p>
                    {v.followUpNotes && <p className="mt-2 text-sm text-ink-muted">Follow-up: {v.followUpNotes}</p>}
                  </li>
                ))}
              </ol>
            </SectionCard>
          )}

          {r.supportRequest && (
            <SectionCard title="Support request">
              <Link to={`/admin/support-requests/${r.supportRequest.id}`} className="flex items-center justify-between gap-4 rounded-xl border border-mist-200 p-4 transition-colors hover:border-brand-200 hover:bg-brand-50/40">
                <div><p className="tabular text-sm font-semibold text-brand-700">{r.supportRequest.referenceNumber}</p><p className="text-sm text-ink">{r.supportRequest.title}</p></div>
                <StatusBadge meta={REQUEST_STATUS[r.supportRequest.status]} size="sm" />
              </Link>
              {(r.supportRequest.referrals?.length ?? 0) > 0 && (
                <ul className="mt-3 divide-y divide-mist-200">
                  {r.supportRequest.referrals!.map((ref) => (
                    <li key={ref.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <Link to={`/admin/organisations/${ref.ngo.id}`} className="font-medium text-brand-700 hover:underline">{ref.ngo.name}</Link>
                      <StatusBadge meta={REFERRAL_STATUS[ref.status]} size="sm" />
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          )}
        </div>

        <div className="space-y-6">
          {(r.status === 'UNDER_REVIEW' || r.status === 'ASSIGNED') && <AssignPanel report={r} />}
          {r.status === 'SUBMITTED' && (
            <div className="rounded-xl bg-amber-50 p-5 text-sm text-amber-800 ring-1 ring-amber-100">
              <p className="font-semibold">Next step: review</p>
              <p className="mt-1">Start the review to confirm the report is genuine. You can then assign it to a CBO, or reject it with a reason.</p>
            </div>
          )}
          <SectionCard title="History">
            <DetailList columns={1} items={[
              { label: 'Received', value: formatDateTime(r.createdAt) },
              { label: 'Reviewed', value: r.reviewedAt ? `${formatDateTime(r.reviewedAt)}${r.reviewedBy ? ` by ${r.reviewedBy.fullName}` : ''}` : null },
              { label: 'Assigned', value: r.assignedAt ? `${formatDateTime(r.assignedAt)}${r.assignedBy ? ` by ${r.assignedBy.fullName}` : ''}` : null },
              { label: 'Review notes', value: r.reviewNotes },
            ]} />
          </SectionCard>
        </div>
      </div>

      <ConfirmDialog open={verifying} onOpenChange={setVerifying} pending={verify.isPending} confirmDisabled={notes.trim().length < 10}
        title="Verify this report?" description="Record how you confirmed the report is genuine. The assigned CBO sees these notes." confirmLabel="Verify report" onConfirm={() => verify.mutate()}>
        <div className="space-y-2">
          <Label htmlFor="verify-notes">Verification notes</Label>
          <Textarea id="verify-notes" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} />
          <p className="text-xs text-ink-subtle">At least 10 characters.</p>
        </div>
      </ConfirmDialog>

      <ConfirmDialog open={rejecting} onOpenChange={setRejecting} tone="destructive" pending={reject.isPending} confirmDisabled={reason.trim().length < 5}
        title="Reject this report?" description="The reporter will see that the report was closed. Give the reason for your records." confirmLabel="Reject report" onConfirm={() => reject.mutate()}>
        <div className="space-y-2">
          <Label htmlFor="reject-reason">Reason</Label>
          <Textarea id="reject-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="e.g. Duplicate of MIR-2026-00012" />
          <p className="text-xs text-ink-subtle">At least 5 characters.</p>
        </div>
      </ConfirmDialog>
    </>
  );
}

function AssignPanel({ report }: { report: ReportDetail }) {
  const [cboId, setCboId] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [confirming, setConfirming] = useState(false);
  const cbos = useQuery({
    queryKey: [...adminKeys.orgs, 'verified-cbos'],
    queryFn: () => adminService.listOrganizations({ type: 'CBO', status: 'VERIFIED', pageSize: 100, sortBy: 'name', sortOrder: 'asc' }),
  });
  const assign = useActionMutation({
    mutationFn: () => adminService.assignReport(report.id, cboId!, notes || undefined),
    success: (r) => `Assigned to ${r.assignedCbo?.name ?? 'the CBO'}`,
    successDescription: 'The CBO has been notified.',
    invalidate: [adminKeys.reports, adminKeys.dashboard],
    onSuccess: () => { setConfirming(false); setCboId(null); setNotes(''); },
  });

  // CBOs based in or serving the report's district first.
  const sorted = useMemo(() => {
    const local = (o: Organization) => o.district === report.district || o.districtsServed.includes(report.district);
    return [...(cbos.data?.data ?? [])].sort((a, b) => Number(local(b)) - Number(local(a)));
  }, [cbos.data, report.district]);
  const chosen = sorted.find((c) => c.id === cboId);
  const reassign = report.status === 'ASSIGNED';

  return (
    <SectionCard title={reassign ? 'Reassign to another CBO' : 'Assign to a CBO'} description={reassign ? `Currently with ${report.assignedCbo?.name}` : 'Only verified CBOs are listed. Local ones first.'}>
      {cbos.isLoading ? <div className="h-40 animate-pulse rounded-xl bg-mist-100" /> : cbos.error ? <ErrorState error={cbos.error} onRetry={() => void cbos.refetch()} /> : sorted.length === 0 ? (
        <EmptyState compact icon={Building2} title="No verified CBOs" description={<>Verify a CBO first in <Link to="/admin/verification" className="font-semibold text-brand-700">Verification</Link>.</>} />
      ) : (
        <>
          <ul role="radiogroup" className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {sorted.map((c) => {
              const on = c.id === cboId;
              const current = c.id === report.assignedCbo?.id;
              const local = c.district === report.district || c.districtsServed.includes(report.district);
              return (
                <li key={c.id}>
                  <button type="button" role="radio" aria-checked={on} disabled={current} onClick={() => setCboId(c.id)}
                    className={cn('w-full rounded-xl border p-3 text-left transition-all disabled:opacity-50', on ? 'border-brand-500 bg-brand-50/50 ring-4 ring-brand-500/10' : 'border-mist-300 hover:border-brand-200')}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink">{c.name}</span>
                      {on && <CheckCircle2 className="size-4 text-brand-600" />}
                    </span>
                    <span className="mt-0.5 flex items-center gap-2 text-xs text-ink-muted">
                      <MapPin className="size-3" /> {c.district}
                      {local && <span className="rounded-full bg-brand-50 px-1.5 py-px text-[10.5px] font-semibold text-brand-700 ring-1 ring-brand-100">Serves {report.district}</span>}
                      {current && <span>· current</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 space-y-2">
            <Label htmlFor="assign-notes">Notes for the CBO <span className="font-normal text-ink-subtle">(optional)</span></Label>
            <Textarea id="assign-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} />
          </div>
          <Button className="mt-4 w-full" disabled={!cboId} onClick={() => setConfirming(true)}><Users /> {reassign ? 'Reassign' : 'Assign'} report</Button>
        </>
      )}
      <ConfirmDialog open={confirming} onOpenChange={setConfirming} pending={assign.isPending} onConfirm={() => assign.mutate()}
        title={`${reassign ? 'Reassign' : 'Assign'} to ${chosen?.name ?? 'this CBO'}?`} description="The CBO will be notified and asked to verify the case." confirmLabel={reassign ? 'Reassign' : 'Assign'} />
    </SectionCard>
  );
}
