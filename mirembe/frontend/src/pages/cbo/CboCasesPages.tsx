import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Archive, ArchiveRestore, AlertTriangle, ArrowRight, BadgeCheck, Bell, CalendarDays, ClipboardList, History, Inbox, Layers, Loader2, MapPin, Pencil, Phone, Plus, ShieldOff, Trash2, User, Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton, StatGridSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { DetailList } from '@/components/common/DetailList';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { MetricStrip, Pipeline } from '@/components/dashboard/Metrics';
import { DashboardTrends } from '@/components/dashboard/Trends';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableActions } from '@/components/tables/TableActions';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { DonutChart, TONE_COLOR } from '@/components/charts/Charts';
import { DistrictField, SelectField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import { RefLink } from '@/components/requests/RequestParts';
import { CATEGORIES, categoryInfo } from '@/constants/categories';
import { REPORT_STATUS, REQUEST_STATUS, UNRESOLVED_REASON, VERIFICATION_STATUS } from '@/constants/status';
import { useCurrentUser } from '@/contexts/AuthContext';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { cboService } from '@/services/cboService';
import { ApiError } from '@/services/api';
import type { CaseVerificationStatus, CboReportVisibility, ReportDetail, ReportListItem, ReportStatus } from '@/types/api';
import { formatDate, formatDateTime, formatNumber, formatRelative, pluralize } from '@/utils/format';

export const cboKeys = {
  all: ['cbo'] as const,
  dashboard: ['cbo', 'dashboard'] as const,
  reports: ['cbo', 'reports'] as const,
  requests: ['cbo', 'support-requests'] as const,
  interventions: ['cbo', 'interventions'] as const,
  ngos: ['cbo', 'ngos'] as const,
};

// ---------------------------------------------------------------- Overview
/** The coordination hub: where every case is in the journey from report to support. */
export function CboOverviewPage() {
  const user = useCurrentUser();
  const q = useQuery({ queryKey: cboKeys.dashboard, queryFn: cboService.dashboard });
  return (
    <>
      <PageHeader eyebrow={user.organization?.name} title="Dashboard" description="Verify cases from your community, turn them into support requests, and follow NGO answers."
        actions={<>
          <Button asChild variant="outline"><Link to="/cbo/create-support-request"><Plus /> Support request</Link></Button>
          <Button asChild><Link to="/cbo/referral-tracking/new"><Layers /> New referral</Link></Button>
        </>} />
      {q.isLoading ? <StatGridSkeleton count={4} /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : q.data && (() => {
        const s = q.data.stats;
        return (
          <div className="space-y-5">
            {q.data.unresolved.length > 0 && (
              <section className="rounded-xl border border-red-200 bg-red-50/60" aria-labelledby="unresolved-title">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-red-100 px-4 py-2.5 sm:px-5">
                  <h2 id="unresolved-title" className="flex items-center gap-2 text-sm font-semibold text-red-900"><AlertTriangle className="size-4" /> {pluralize(q.data.unresolved.length, 'request')} without an NGO</h2>
                  <Button asChild variant="ghost" size="sm" className="text-red-800 hover:bg-red-100 hover:text-red-900"><Link to="/cbo/escalations">Open escalations <ArrowRight /></Link></Button>
                </header>
                <ul className="divide-y divide-red-100">
                  {q.data.unresolved.map((r) => (
                    <li key={r.id}>
                      <Link to={`/cbo/support-requests/${r.id}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-4 py-2.5 text-sm hover:bg-red-50 sm:px-5">
                        <span className="min-w-0 text-ink"><span className="tabular font-semibold">{r.referenceNumber}</span> · {r.title}</span>
                        <span className="text-xs text-red-800">{r.unresolvedReason ? UNRESOLVED_REASON[r.unresolvedReason] : ''}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <Pipeline title="Your cases" description="Select a step to see the cases in it." stages={[
              { label: 'Reports to verify', tone: 'orchid', value: s.pendingVerification, to: '/cbo/assigned-reports?status=ASSIGNED', hint: `${formatNumber(s.assignedReports)} assigned in total`, attention: true },
              { label: 'Verified, no request yet', tone: 'purple', value: s.verifiedCases, to: '/cbo/verified-cases', attention: true },
              { label: 'Active support requests', tone: 'violet', value: s.activeRequests, to: '/cbo/support-requests' },
              { label: 'Waiting for NGO answers', tone: 'plum', value: s.pendingResponses, to: '/cbo/referral-tracking' },
            ]} summary={
              <Link to="/cbo/interventions" className="inline-flex min-h-9 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md text-xs text-brand-700 underline-offset-4 hover:underline">
                <span className="font-semibold">Accepted by NGOs</span>
                <span className="tabular">{formatNumber(s.acceptedReferrals)} of {formatNumber(s.totalReferrals)} referrals</span>
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
            } />

            <MetricStrip title="Outcomes" items={[
              { label: 'Declined referrals', value: s.declinedReferrals, to: '/cbo/referral-tracking?status=DECLINED' },
              { label: 'Interventions in progress', value: s.interventionsInProgress, to: '/cbo/interventions' },
              { label: 'Completed cases', value: s.completedCases, to: '/cbo/case-outcomes' },
              { label: 'Unresolved', value: s.unresolvedRequests, to: '/cbo/escalations' },
            ]} />

            <DashboardTrends queryKey={[...cboKeys.dashboard, 'analytics']} load={cboService.analytics} variant="reports" analyticsPath="/cbo/reports" />

            <div className="grid items-start gap-5 *:min-w-0 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <SectionCard title="Latest updates" flush action={<Button asChild variant="ghost" size="sm"><Link to="/cbo/notifications">All <ArrowRight /></Link></Button>}>
                {q.data.recentUpdates.length === 0 ? <EmptyState compact icon={Bell} title="No updates yet" description="NGO answers and progress reports on your referrals appear here." /> : (
                  <ul className="divide-y divide-mist-200">
                    {q.data.recentUpdates.map((n) => {
                      const body = (
                        <>
                          <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? 'bg-mist-300' : 'bg-brand-500'}`} />
                          <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-ink">{n.title}</span><span className="block text-[13px] text-ink-muted">{n.message}</span></span>
                          <span className="shrink-0 text-xs text-ink-subtle">{formatRelative(n.createdAt)}</span>
                        </>
                      );
                      return <li key={n.id}>{n.link ? <Link to={n.link} className="flex gap-3 px-4 py-2.5 hover:bg-brand-50/60 sm:px-5">{body}</Link> : <div className="flex gap-3 px-4 py-2.5 sm:px-5">{body}</div>}</li>;
                    })}
                  </ul>
                )}
              </SectionCard>
              <SectionCard title="Your support requests" action={<Button asChild variant="ghost" size="sm"><Link to="/cbo/support-requests">View <ArrowRight /></Link></Button>}>
                <DonutChart data={q.data.requestsByStatus.map((r) => ({ label: REQUEST_STATUS[r.key].label, value: r.count, color: TONE_COLOR[REQUEST_STATUS[r.key].tone] }))} centerLabel="requests" emptyMessage="No support requests yet" />
              </SectionCard>
            </div>
          </div>
        );
      })()}
    </>
  );
}

// ---------------------------------------------------------------- Reports
/** /cbo/case-verification — reports still waiting for the CBO to verify them. */
export function CboCaseVerificationPage() {
  return <CboReportsPage verificationOnly />;
}

export function CboReportsPage({ verificationOnly = false }: { verificationOnly?: boolean }) {
  const list = useListState(['status', 'visibility'] as const);
  const archived = !verificationOnly && list.filters.visibility === 'ARCHIVED';
  const visibility = archived ? 'ARCHIVED' : 'ACTIVE';
  const status = verificationOnly ? 'ASSIGNED' : ((list.filters.status || undefined) as ReportStatus | undefined);
  const q = useQuery({
    queryKey: [...cboKeys.reports, list.page, list.search, status, visibility],
    queryFn: () => cboService.listReports({ page: list.page, pageSize: list.pageSize, search: list.search || undefined, status, visibility }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<ReportListItem, unknown>[]>(() => [
    { header: 'Reference', cell: ({ row }) => <RefLink to={`/cbo/assigned-reports/${row.original.id}`}>{row.original.referenceNumber}</RefLink> },
    { header: 'Need', cell: ({ row }) => <CategoryTag category={row.original.category} short /> },
    { header: 'Location', cell: ({ row }) => <div><p className="text-ink">{row.original.community}</p><p className="text-xs text-ink-subtle">{row.original.district}</p></div> },
    { header: 'People', meta: { className: 'hidden md:table-cell text-right' }, cell: ({ row }) => <span className="tabular">{formatNumber(row.original.peopleAffected)}</span> },
    { header: 'Assigned', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatRelative(row.original.assignedAt)}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={REPORT_STATUS[row.original.status]} size="sm" /> },
  ], []);
  const statuses: ReportStatus[] = ['ASSIGNED', 'VERIFIED', 'CONVERTED_TO_SUPPORT_REQUEST'];
  return (
    <>
      <PageHeader title={verificationOnly ? 'Case verification' : 'Assigned reports'}
        description={verificationOnly ? 'Visit each household or community, then open the report to record what you found.' : 'Review incoming reports and track their verification.'}
        actions={!verificationOnly && <Button variant="outline" onClick={() => list.setFilter('visibility', archived ? '' : 'ARCHIVED')}>
          {archived ? <Inbox /> : <Archive />} {archived ? 'View active reports' : 'View archived reports'}
        </Button>} />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search reference or community' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={verificationOnly ? [] : [{ key: 'status', label: 'Statuses', value: list.filters.status, options: statuses.map((s) => ({ value: s, label: REPORT_STATUS[s].label })), onChange: (v) => list.setFilter('status', v) }]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowActions={(r) => <AssignedReportActions report={r} />}
        rowHref={(r) => `/cbo/assigned-reports/${r.id}`}
        empty={verificationOnly
          ? <EmptyState icon={Inbox} title={list.search ? 'No matching reports waiting for verification' : 'Nothing waiting for verification'} description={list.search ? 'Try another reference or community.' : 'Reports appear here when they are assigned and awaiting verification.'} />
          : <EmptyState icon={Inbox} title={archived ? 'No archived reports match' : list.hasFilters ? 'No reports match' : 'No reports assigned yet'} description={list.hasFilters ? 'Try a different filter.' : 'The administrator will assign reports from your area.'} />} />
    </>
  );
}

const visibilityLabels = {
  ACTIVE: { title: 'Restore report?', button: 'Restore', success: 'Report restored', description: 'Return the report to the active assignment queue.' },
  ARCHIVED: { title: 'Archive report?', button: 'Archive', success: 'Report archived', description: 'Move the report out of the active queue. You can restore it from Archived reports.' },
  REMOVED: { title: 'Delete from assigned reports?', button: 'Delete from queue', success: 'Report deleted from the queue', description: 'Remove the report from your organisation’s queue. The original community submission stays available to administrators and public tracking.' },
} as const;

function AssignedReportActions({ report }: { report: ReportListItem }) {
  const [pending, setPending] = useState<CboReportVisibility | null>(null);
  const action = useActionMutation({
    mutationFn: (visibility: CboReportVisibility) => cboService.setReportVisibility(report.id, visibility),
    success: (_result, visibility) => visibilityLabels[visibility].success,
    invalidate: [cboKeys.reports, cboKeys.dashboard],
    onSuccess: () => setPending(null),
  });
  const detail = `/cbo/assigned-reports/${report.id}`;
  const archived = report.cboVisibility === 'ARCHIVED';
  const assigned = report.status === 'ASSIGNED';
  const verified = report.status === 'VERIFIED';
  const label = pending ? visibilityLabels[pending] : null;
  return (
    <>
      <TableActions view={detail} label={`Actions for ${report.referenceNumber}`}>
        {archived ? (
          <DropdownMenuItem onSelect={() => setPending('ACTIVE')}><ArchiveRestore /> Restore</DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuItem asChild={assigned} disabled={!assigned}>
              {assigned ? <Link to={`${detail}?action=edit`}><Pencil /> Edit</Link> : <><Pencil /> Edit</>}
            </DropdownMenuItem>
            <DropdownMenuItem asChild={assigned || verified} disabled={!assigned && !verified}>
              {verified ? <Link to={`${detail}?action=unverify`}><ShieldOff /> Unverify</Link>
                : assigned ? <Link to={`${detail}?action=verify`}><BadgeCheck /> Verify</Link>
                  : <><BadgeCheck /> Verify</>}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={!assigned && !verified} onSelect={() => setPending('ARCHIVED')}><Archive /> Archive</DropdownMenuItem>
            <DropdownMenuItem disabled={!assigned} variant="destructive" onSelect={() => setPending('REMOVED')}><Trash2 /> Delete</DropdownMenuItem>
          </>
        )}
      </TableActions>
      <ConfirmDialog open={!!label} onOpenChange={(open) => !open && setPending(null)}
        title={label?.title ?? ''} description={label?.description} confirmLabel={label?.button}
        pending={action.isPending} tone={pending === 'REMOVED' ? 'destructive' : 'default'}
        onConfirm={() => pending && action.mutate(pending)} />
    </>
  );
}


// ---------------------------------------------------------------- Report detail + verification
export function CboReportDetailPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const intent = params.get('action');
  const q = useQuery({ queryKey: [...cboKeys.reports, id], queryFn: () => cboService.getReport(id) });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Report not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const r = q.data;
  const archived = r.cboVisibility === 'ARCHIVED';
  const canVerify = !archived && !r.supportRequest && (r.status === 'ASSIGNED' || r.status === 'VERIFIED');
  const mode = intent === 'unverify' && r.status === 'VERIFIED' ? 'unverify' : intent === 'verify' ? 'verify' : undefined;
  if (intent === 'edit' && canVerify && r.status === 'ASSIGNED') return <EditAssignedReport key={r.id} report={r} />;
  const category = categoryInfo(r.category);
  const facts = [
    { label: 'District', value: r.district, icon: MapPin },
    { label: 'People affected', value: formatNumber(r.peopleAffected), icon: Users },
    { label: 'Date assigned', value: formatDate(r.assignedAt), icon: CalendarDays },
  ];

  return (
    <div className="@container space-y-5">
      <header className="overflow-hidden rounded-2xl border border-brand-200 bg-white shadow-card">
        <div className="flex flex-wrap items-end justify-between gap-4 bg-linear-to-br from-brand-600 via-brand-700 to-brand-900 px-4 py-5 text-white sm:px-6 sm:py-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/15"><category.icon aria-hidden="true" className="size-4" /></span>
              <span className="tabular text-xs font-semibold text-brand-100">{r.referenceNumber}</span>
              <StatusBadge size="sm" meta={REPORT_STATUS[r.status]} />
              {archived && <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-semibold">Archived</span>}
            </div>
            <h1 className="mt-3 wrap-anywhere text-xl leading-tight font-bold tracking-tight text-white sm:text-2xl @min-[46rem]:text-[28px]">
              {category.label} need in {r.community}
            </h1>
          </div>
          {canVerify && r.status === 'VERIFIED' && (
            <Button asChild variant="on-dark"><Link to={`/cbo/create-support-request?report=${r.id}`}><Plus /> Create support request</Link></Button>
          )}
          {r.supportRequest && (
            <Button asChild variant="on-dark"><Link to={`/cbo/support-requests/${r.supportRequest.id}`}>Open {r.supportRequest.referenceNumber} <ArrowRight /></Link></Button>
          )}
          {canVerify && r.status === 'ASSIGNED' && !mode && (
            <Button asChild variant="on-dark" className="@min-[46rem]:hidden"><a href="#case-verification"><BadgeCheck /> Record verification</a></Button>
          )}
        </div>
        <dl className="grid grid-cols-1 divide-y divide-brand-100 bg-brand-50/80 @min-[23rem]:grid-cols-3 @min-[23rem]:divide-x @min-[23rem]:divide-y-0">
          {facts.map((fact) => (
            <div key={fact.label} className="flex min-w-0 items-center gap-2.5 px-4 py-2.5 sm:px-5">
              <fact.icon aria-hidden="true" className="size-4 shrink-0 text-brand-600" />
              <div className="min-w-0">
                <dt className="text-[11px] leading-snug font-medium text-ink-muted">{fact.label}</dt>
                <dd className="tabular wrap-anywhere text-sm font-semibold text-ink">{fact.value}</dd>
              </div>
            </div>
          ))}
        </dl>
      </header>

      <div className="grid items-start gap-4 *:min-w-0 @min-[46rem]:grid-cols-[minmax(0,1.35fr)_minmax(19rem,1fr)]">
        <div className="space-y-4">
          <SectionCard title={<span className="flex items-center gap-2"><ClipboardList aria-hidden="true" className="size-4 text-brand-600" /> What was reported</span>}>
            <p className="max-w-prose wrap-anywhere text-[15px] leading-relaxed whitespace-pre-line text-ink">{r.description}</p>
            <DetailList className="mt-4 rounded-xl bg-mist-100/75 p-3.5" columns={2} items={[
              { label: 'Received', value: formatDate(r.createdAt) },
              { label: 'Reporter', value: <span className="inline-flex items-start gap-1.5"><User aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-brand-600" /><span className="wrap-anywhere">{r.reporterName || 'Anonymous'}</span></span> },
              ...(r.reporterContact ? [{ label: 'Contact', value: <span className="inline-flex items-start gap-1.5"><Phone aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-brand-600" /><span className="wrap-anywhere">{r.reporterContact}</span></span>, wide: true }] : []),
            ]} />
            {r.reviewNotes && (
              <div className="mt-4 border-l-2 border-brand-300 pl-3">
                <p className="text-xs font-semibold text-brand-800">Notes from the administrator</p>
                <p className="mt-1 wrap-anywhere text-sm whitespace-pre-line text-ink-muted">{r.reviewNotes}</p>
              </div>
            )}
          </SectionCard>
          <SectionCard title={<span className="flex items-center gap-2"><History aria-hidden="true" className="size-4 text-brand-600" /> Verification history</span>}>
            {r.verifications.length === 0 ? (
              <p className="rounded-lg bg-brand-50/70 px-3.5 py-3 text-sm text-ink-muted">No visits have been recorded yet.</p>
            ) : (
              <ol className="space-y-4 border-l border-brand-200 pl-4">
                {r.verifications.map((visit) => (
                  <li key={visit.id} className="relative">
                    <span aria-hidden="true" className="absolute top-2 -left-[21px] size-2.5 rounded-full bg-brand-500 ring-2 ring-white" />
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <StatusBadge meta={VERIFICATION_STATUS[visit.status]} size="sm" />
                      <span className="text-xs text-ink-muted">Visited {formatDate(visit.verificationDate)}</span>
                    </div>
                    <p className="mt-2 wrap-anywhere text-sm leading-relaxed whitespace-pre-line text-ink">{visit.findings}</p>
                    {visit.followUpNotes && <p className="mt-2 wrap-anywhere text-sm whitespace-pre-line text-ink-muted"><span className="font-medium">Follow-up</span> {visit.followUpNotes}</p>}
                    <p className="mt-2 text-xs text-ink-muted">
                      Recorded {formatDateTime(visit.createdAt)}{visit.verifiedBy && ` by ${visit.verifiedBy.fullName}`}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </SectionCard>
        </div>

        <div id="case-verification" className={mode ? 'order-first scroll-mt-24 @min-[46rem]:order-none' : 'scroll-mt-24'}>
          {canVerify ? <VerifyForm key={mode ?? r.id} report={r} hasPrevious={r.verifications.length > 0} mode={mode} /> : (
            <SectionCard title={<span className="flex items-center gap-2"><BadgeCheck aria-hidden="true" className="size-4 text-brand-600" /> Verification</span>} className="border-brand-200 bg-brand-50/70">
              <p className="text-sm text-ink-muted">{archived ? 'Restore this report from Archived reports before recording a verification.' : r.supportRequest ? 'This case has moved to support requests.' : 'Verification is closed for this report.'}</p>
            </SectionCard>
          )}
        </div>
      </div>
    </div>
  );
}

const editReportSchema = z.object({
  category: z.custom<ReportDetail['category']>((value) => CATEGORIES.some((item) => item.value === value), 'Choose a category'),
  district: z.string().min(1, 'Choose a district'),
  community: z.string().trim().min(2, 'Enter the community').max(120),
  description: z.string().trim().min(20, 'Describe the situation in at least 20 characters').max(2000),
  peopleAffected: z.string().trim().regex(/^\d+$/, 'Enter a whole number').refine((value) => Number(value) >= 1 && Number(value) <= 100000, 'Enter a number from 1 to 100,000'),
});

function EditAssignedReport({ report }: { report: ReportDetail }) {
  const [params, setParams] = useSearchParams();
  const { category, district, community, description, peopleAffected } = report;
  const form = useForm({ resolver: zodResolver(editReportSchema), defaultValues: { category, district, community, description, peopleAffected: String(peopleAffected) } });
  const close = () => {
    const next = new URLSearchParams(params);
    next.delete('action');
    setParams(next, { replace: true });
  };
  const save = useActionMutation({
    mutationFn: (input: z.infer<typeof editReportSchema>) => cboService.editReport(report.id, { ...input, peopleAffected: Number(input.peopleAffected) }),
    success: 'Report updated',
    invalidate: [cboKeys.reports, cboKeys.dashboard],
    onSuccess: close,
    onError: (error) => applyServerErrors(form, error),
  });
  return (
    <>
      <PageHeader eyebrow={report.referenceNumber} title="Edit assigned report" description="Correct the report details before recording your verification." />
      <SectionCard className="max-w-3xl">
        <Form {...form}>
          <form noValidate onSubmit={form.handleSubmit((values) => save.mutate(values))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField control={form.control} name="category" label="Need category" options={CATEGORIES} />
              <DistrictField control={form.control} name="district" label="District" />
              <TextField control={form.control} name="community" label="Community" />
              <TextField control={form.control} name="peopleAffected" label="People affected" type="number" min={1} max={100000} />
            </div>
            <TextareaField control={form.control} name="description" label="Description" rows={5} maxLength={2000} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={save.isPending} onClick={close}>Cancel</Button>
              <Button type="submit" disabled={save.isPending}>Save changes</Button>
            </div>
          </form>
        </Form>
      </SectionCard>
    </>
  );
}


const today = () => new Date().toISOString().slice(0, 10);
const verifySchema = z.object({
  status: z.enum(['VERIFIED', 'NOT_VERIFIED', 'MORE_INFORMATION_REQUIRED', 'PENDING_VERIFICATION'], 'Choose an outcome'),
  findings: z.string().trim().min(10, 'Record what you found in at least 10 characters').max(4000),
  verificationDate: z.string().min(1, 'Enter the date of the visit').refine((d) => d <= today(), 'The date cannot be in the future'),
  followUpNotes: z.string().trim().max(4000),
});
type VerifyValues = z.infer<typeof verifySchema>;

function VerifyForm({ report, hasPrevious, mode }: { report: ReportDetail; hasPrevious: boolean; mode?: 'verify' | 'unverify' }) {
  const outcome = mode === 'unverify' ? 'NOT_VERIFIED' : mode === 'verify' ? 'VERIFIED' : undefined;
  const form = useForm<VerifyValues>({ resolver: zodResolver(verifySchema), defaultValues: { status: outcome, findings: '', verificationDate: today(), followUpNotes: '' } });
  const [confirm, setConfirm] = useState<VerifyValues | null>(null);
  const verify = useActionMutation({
    mutationFn: (v: VerifyValues) => cboService.verifyCase(report.id, { status: v.status, findings: v.findings, verificationDate: v.verificationDate, followUpNotes: v.followUpNotes || undefined }),
    success: (v) => (v.status === 'VERIFIED' ? 'Case verified' : 'Verification recorded'),
    successDescription: (v) => (v.status === 'VERIFIED' ? 'You can now create a support request.' : undefined),
    invalidate: [cboKeys.reports, cboKeys.dashboard],
    onSuccess: () => { setConfirm(null); form.reset({ status: undefined, findings: '', verificationDate: today(), followUpNotes: '' }); },
    onError: (err) => { setConfirm(null); return applyServerErrors(form, err); },
  });
  const statuses: CaseVerificationStatus[] = ['VERIFIED', 'MORE_INFORMATION_REQUIRED', 'NOT_VERIFIED', 'PENDING_VERIFICATION'];
  return (
    <SectionCard
      title={<span className="flex items-center gap-2"><BadgeCheck aria-hidden="true" className="size-4 text-brand-600" />{mode === 'unverify' ? 'Unverify this case' : mode === 'verify' || !hasPrevious ? 'Verify this case' : 'Record a new verification'}</span>}
      description="Record the outcome and findings of your visit."
      className="border-brand-200 [&_header]:bg-brand-50/80"
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit((v) => setConfirm(v))} noValidate className="space-y-4">
          <SelectField control={form.control} name="status" label="Outcome" options={statuses.map((s) => ({ value: s, label: VERIFICATION_STATUS[s].label }))} />
          <TextField control={form.control} name="verificationDate" label="Date of visit" type="date" max={today()} />
          <TextareaField control={form.control} name="findings" label="Findings" rows={5} maxLength={4000} placeholder="Who you met, what you saw, and what support is needed." />
          <TextareaField control={form.control} name="followUpNotes" label="Follow-up notes" optional rows={2} maxLength={4000} />
          <Button type="submit" className="w-full" disabled={verify.isPending}>{verify.isPending ? <Loader2 className="animate-spin" /> : <BadgeCheck />} Save verification</Button>
        </form>
      </Form>
      <ConfirmDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)} pending={verify.isPending} onConfirm={() => confirm && verify.mutate(confirm)}
        title={confirm?.status === 'VERIFIED' ? 'Confirm the need is genuine?' : 'Save this verification?'}
        description={confirm?.status === 'VERIFIED' ? 'The administrator will be told the case is verified, and you can create a support request.' : `The report will be recorded as “${confirm ? VERIFICATION_STATUS[confirm.status].label.toLowerCase() : ''}”.`}
        confirmLabel="Save verification" />
    </SectionCard>
  );
}
