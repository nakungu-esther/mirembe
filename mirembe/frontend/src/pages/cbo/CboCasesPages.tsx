import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, ArrowRight, BadgeCheck, Bell, Inbox, Layers, MapPin, Phone, Plus, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton, StatGridSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { DetailList } from '@/components/common/DetailList';
import { MetricStrip, Pipeline } from '@/components/dashboard/Metrics';
import { DashboardTrends } from '@/components/dashboard/Trends';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { DonutChart, TONE_COLOR } from '@/components/charts/Charts';
import { RefLink } from '@/components/requests/RequestParts';
import { History, useCan } from '@/components/cbo/CboParts';
import { actionLabel } from '@/constants/cbo';
import { categoryLabel } from '@/constants/categories';
import { REPORT_STATUS, REQUEST_STATUS, UNRESOLVED_REASON, VERIFICATION_STATUS } from '@/constants/status';
import { useCurrentUser } from '@/contexts/AuthContext';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { cboService } from '@/services/cboService';
import { ApiError } from '@/services/api';
import type { ReportListItem, ReportStatus } from '@/types/api';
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
  const can = useCan();
  const q = useQuery({ queryKey: cboKeys.dashboard, queryFn: () => cboService.dashboard() });
  return (
    <>
      <PageHeader eyebrow={user.organization?.name} title="Dashboard" description="Reports the administrator has assigned and verified, your support requests, and what NGOs have answered."
        actions={can('CASES_MANAGE') && <>
          <Button asChild variant="outline"><Link to="/cbo/assigned-reports"><Plus /> Support request</Link></Button>
          <Button asChild><Link to="/cbo/create-direct-referral"><Layers /> Create direct referral</Link></Button>
        </>} />
      {q.isLoading ? <StatGridSkeleton count={4} /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : q.data && (() => {
        const d = q.data;
        const s = d.stats;
        return (
          <div className="space-y-5">
            {d.unresolved.length > 0 && (
              <section className="rounded-xl border border-red-200 bg-red-50/60" aria-labelledby="unresolved-title">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-red-100 px-4 py-2.5 sm:px-5">
                  <h2 id="unresolved-title" className="flex items-center gap-2 text-sm font-semibold text-red-900"><AlertTriangle className="size-4" /> {pluralize(d.unresolved.length, 'request')} without an NGO</h2>
                  <Button asChild variant="ghost" size="sm" className="text-red-800 hover:bg-red-100 hover:text-red-900"><Link to="/cbo/escalations">Open escalations <ArrowRight /></Link></Button>
                </header>
                <ul className="divide-y divide-red-100">
                  {d.unresolved.map((r) => (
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
              { label: 'Assigned reports', tone: 'orchid', value: s.assignedReports, to: '/cbo/assigned-reports', hint: `${formatNumber(s.awaitingVerification)} awaiting administrator verification` },
              { label: 'Verified, no request yet', tone: 'purple', value: s.readyForRequest, to: '/cbo/assigned-reports?ready=true', attention: true },
              { label: 'Open cases', tone: 'violet', value: s.openCases, to: '/cbo/support-requests', hint: `of ${formatNumber(s.supportRequests)} support requests` },
              { label: 'Pending NGO responses', tone: 'plum', value: s.pendingNgoResponses, to: '/cbo/referral-tracking?status=PENDING', attention: true },
            ]} summary={
              <Link to="/cbo/referral-tracking?status=ACCEPTED" className="inline-flex min-h-9 items-center gap-2 rounded-md text-xs font-semibold text-brand-700 underline-offset-4 hover:underline">
                <span>Accepted referrals</span> <span className="tabular font-normal">{formatNumber(s.acceptedReferrals)}</span> <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
            } />

            <MetricStrip title="Delivery and follow-up" items={[
              { label: 'Active interventions', value: s.activeInterventions, to: '/cbo/interventions' },
              { label: 'Completed outcomes', value: s.completedOutcomes, to: '/cbo/case-outcomes' },
              { label: 'Unresolved escalations', value: s.unresolvedEscalations, to: '/cbo/escalations' },
              { label: 'Overdue actions', value: s.overdueActions, to: '/cbo/escalations?reason=OVERDUE' },
              ...(s.pendingMembership !== null ? [{ label: 'Pending membership applications', value: s.pendingMembership, to: '/cbo/membership/pending' }] : []),
            ]} />

            <div className="grid items-start gap-5 *:min-w-0 xl:grid-cols-2">
              <SectionCard title="Outstanding NGO responses" flush action={<Button asChild variant="ghost" size="sm"><Link to="/cbo/referral-tracking?status=PENDING">All <ArrowRight /></Link></Button>}>
                {d.outstandingResponses.length === 0 ? <EmptyState compact icon={Inbox} title="No answers outstanding" description="Every NGO you referred to has answered." /> : (
                  <ul className="divide-y divide-mist-200">
                    {d.outstandingResponses.map((r) => {
                      const late = r.supportRequest.responseDeadline && new Date(r.supportRequest.responseDeadline) < new Date();
                      return (
                        <li key={r.id}>
                          <Link to={`/cbo/referral-tracking/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-brand-50/60 sm:px-5">
                            <span className="min-w-0"><span className="block truncate font-medium text-ink">{r.ngo.name}</span><span className="block text-xs text-ink-muted">{r.supportRequest.referenceNumber} · sent {formatRelative(r.createdAt)}</span></span>
                            <span className={late ? 'shrink-0 text-xs font-semibold text-red-700' : 'shrink-0 text-xs text-ink-subtle'}>{r.supportRequest.responseDeadline ? `${late ? 'Overdue since' : 'Due'} ${formatDate(r.supportRequest.responseDeadline)}` : ''}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </SectionCard>
              <SectionCard title="Pending follow-ups and overdue actions" flush>
                {d.pendingFollowUps.length === 0 && d.overdue.interventions.length === 0 && d.overdue.responses === 0 ? <EmptyState compact icon={Bell} title="Nothing overdue" description="Follow-up dates and overdue interventions appear here." /> : (
                  <ul className="divide-y divide-mist-200">
                    {d.overdue.responses > 0 && (
                      <li><Link to="/cbo/escalations?reason=NO_RESPONSE" className="flex justify-between gap-3 px-4 py-2.5 text-sm hover:bg-brand-50/60 sm:px-5"><span className="text-ink">{pluralize(d.overdue.responses, 'referral')} past the response deadline</span><ArrowRight className="size-4 text-ink-subtle" /></Link></li>
                    )}
                    {d.overdue.interventions.map((i) => (
                      <li key={i.id}><Link to={`/cbo/interventions/${i.id}`} className="flex justify-between gap-3 px-4 py-2.5 text-sm hover:bg-brand-50/60 sm:px-5"><span className="min-w-0 text-ink">{i.referral.supportRequest.referenceNumber} · {i.ngo.name}</span><span className="shrink-0 text-xs font-semibold text-red-700">Expected {i.expectedCompletionDate ? formatDate(i.expectedCompletionDate) : ''}</span></Link></li>
                    ))}
                    {d.pendingFollowUps.map((f) => {
                      const late = f.followUpDate && new Date(f.followUpDate) < new Date();
                      return (
                        <li key={f.id}><Link to={`/cbo/support-requests/${f.supportRequest.id}`} className="flex justify-between gap-3 px-4 py-2.5 text-sm hover:bg-brand-50/60 sm:px-5"><span className="min-w-0 truncate text-ink">Follow up {f.supportRequest.referenceNumber} · {f.supportRequest.title}</span><span className={late ? 'shrink-0 text-xs font-semibold text-red-700' : 'shrink-0 text-xs text-ink-subtle'}>{f.followUpDate ? formatDate(f.followUpDate) : ''}</span></Link></li>
                      );
                    })}
                  </ul>
                )}
              </SectionCard>
            </div>

            <DashboardTrends queryKey={[...cboKeys.dashboard, 'analytics']} load={cboService.analytics} variant="reports" analyticsPath="/cbo/community-trends" />

            <div className="grid items-start gap-5 *:min-w-0 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <SectionCard title="Recent activity" flush action={<Button asChild variant="ghost" size="sm"><Link to="/cbo/notifications">Notifications <ArrowRight /></Link></Button>}>
                {d.recentActivity.length === 0 && d.recentUpdates.length === 0 ? <EmptyState compact icon={Bell} title="No activity yet" description="What your colleagues do and what NGOs answer appears here." /> : (
                  <ul className="divide-y divide-mist-200">
                    {d.recentUpdates.slice(0, 4).map((n) => {
                      const body = (
                        <>
                          <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? 'bg-mist-300' : 'bg-brand-500'}`} />
                          <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-ink">{n.title}</span><span className="block text-[13px] text-ink-muted">{n.message}</span></span>
                          <span className="shrink-0 text-xs text-ink-subtle">{formatRelative(n.createdAt)}</span>
                        </>
                      );
                      return <li key={n.id}>{n.link ? <Link to={n.link} className="flex gap-3 px-4 py-2.5 hover:bg-brand-50/60 sm:px-5">{body}</Link> : <div className="flex gap-3 px-4 py-2.5 sm:px-5">{body}</div>}</li>;
                    })}
                    {d.recentActivity.map((a) => (
                      <li key={a.id} className="flex gap-3 px-4 py-2.5 sm:px-5">
                        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-mist-300" />
                        <span className="min-w-0 flex-1 text-sm text-ink">{actionLabel(a.action)}<span className="block text-[13px] text-ink-muted">{a.actor?.fullName}</span></span>
                        <span className="shrink-0 text-xs text-ink-subtle">{formatRelative(a.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </SectionCard>
              <SectionCard title="Your support requests" action={<Button asChild variant="ghost" size="sm"><Link to="/cbo/support-requests">View <ArrowRight /></Link></Button>}>
                <DonutChart data={d.requestsByStatus.map((r) => ({ label: REQUEST_STATUS[r.key].label, value: r.count, color: TONE_COLOR[REQUEST_STATUS[r.key].tone] }))} centerLabel="requests" emptyMessage="No support requests yet" />
              </SectionCard>
            </div>
          </div>
        );
      })()}
    </>
  );
}

// ---------------------------------------------------------------- Reports
/** Reports assigned by the administrator. Read-only: administrators verify reports, CBOs never do. */
export function CboReportsPage() {
  const list = useListState(['status', 'ready'] as const);
  const status = (list.filters.status || undefined) as ReportStatus | undefined;
  const ready = list.filters.ready === '' ? undefined : list.filters.ready === 'true';
  const q = useQuery({
    queryKey: [...cboKeys.reports, list.page, list.search, status, ready],
    queryFn: () => cboService.listReports({ page: list.page, pageSize: list.pageSize, search: list.search || undefined, status, ready }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<ReportListItem, unknown>[]>(() => [
    { header: 'Reference', cell: ({ row }) => <RefLink to={`/cbo/assigned-reports/${row.original.id}`}>{row.original.referenceNumber}</RefLink> },
    { header: 'Need', cell: ({ row }) => <CategoryTag category={row.original.category} short /> },
    { header: 'Location', cell: ({ row }) => <div><p className="text-ink">{row.original.community}</p><p className="text-xs text-ink-subtle">{row.original.district}</p></div> },
    { header: 'People', meta: { className: 'hidden md:table-cell text-right' }, cell: ({ row }) => <span className="tabular">{formatNumber(row.original.peopleAffected)}</span> },
    { header: 'Assigned', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatRelative(row.original.assignedAt)}</span> },
    { header: 'Verification', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => row.original.verifiedAt || row.original.status === 'VERIFIED' || row.original.status === 'CONVERTED_TO_SUPPORT_REQUEST'
      ? <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><BadgeCheck className="size-3.5" /> Verified</span>
      : <span className="text-xs text-ink-subtle">Awaiting administrator</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={REPORT_STATUS[row.original.status]} size="sm" /> },
  ], []);
  const statuses: ReportStatus[] = ['ASSIGNED', 'VERIFIED', 'CONVERTED_TO_SUPPORT_REQUEST'];
  return (
    <>
      <PageHeader title="Assigned reports" description="Reports sent to your organisation. Accept one, then create a support request and send it to NGOs." />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search reference or community' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[
          { key: 'status', label: 'Statuses', value: list.filters.status, options: statuses.map((s) => ({ value: s, label: REPORT_STATUS[s].label })), onChange: (v) => list.setFilter('status', v) },
          { key: 'ready', label: 'Verification', value: list.filters.ready, options: [{ value: 'true', label: 'Verified, ready for a request' }, { value: 'false', label: 'Awaiting administrator verification' }], onChange: (v) => list.setFilter('ready', v) },
        ]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => `/cbo/assigned-reports/${r.id}`}
        empty={<EmptyState icon={Inbox} title={list.hasFilters ? 'No reports match' : 'No reports assigned yet'} description={list.hasFilters ? 'Try a different filter.' : 'The administrator will assign reports from your area.'} />} />
    </>
  );
}

// ---------------------------------------------------------------- Report detail
export function CboReportDetailPage() {
  const { id = '' } = useParams();
  const can = useCan();
  const user = useCurrentUser();
  const q = useQuery({ queryKey: [...cboKeys.reports, id], queryFn: () => cboService.getReport(id) });
  const accept = useActionMutation({
    mutationFn: () => cboService.acceptReport(id),
    success: 'Report accepted',
    successDescription: 'The administrator can see that your organisation accepted it.',
    invalidate: [cboKeys.reports, cboKeys.dashboard],
  });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Report not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const r = q.data;
  const verified = !!r.verifiedAt || r.status === 'VERIFIED' || r.status === 'CONVERTED_TO_SUPPORT_REQUEST';
  const acceptedBy = r.recipients?.find((row) => row.acceptedAt);
  const acceptedByMe = acceptedBy?.organizationId === user.organization?.id;

  return (
    <>
      <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular text-sm font-semibold text-ink-subtle">{r.referenceNumber}</span>
            <StatusBadge meta={REPORT_STATUS[r.status]} />
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-[28px]">{(r.categories?.length ? r.categories : [r.category]).map((item) => categoryLabel(item)).join(', ')} in {r.community}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted"><MapPin className="size-4" />{[r.subcounty, r.district].filter(Boolean).join(', ')} · {pluralize(r.peopleAffected, 'person', 'people')}{r.urgency ? ` · ${r.urgency.toLowerCase()} urgency` : ''} · assigned {formatRelative(r.assignedAt)}</p>
        </div>
        {(acceptedByMe || r.readyForRequest) && !r.supportRequest && can('CASES_MANAGE') && (
          <Button asChild variant="accent"><Link to={`/cbo/create-support-request?report=${r.id}`}><Plus /> Create support request</Link></Button>
        )}
        {!acceptedBy && r.status !== 'REJECTED' && r.status !== 'CONVERTED_TO_SUPPORT_REQUEST' && can('CASES_MANAGE') && (
          <Button onClick={() => accept.mutate()} disabled={accept.isPending}>{accept.isPending ? 'Accepting…' : 'Accept this report'}</Button>
        )}
        {r.supportRequest && <Button asChild variant="outline"><Link to={`/cbo/support-requests/${r.supportRequest.id}`}>Open {r.supportRequest.referenceNumber} <ArrowRight /></Link></Button>}
      </header>

      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_26rem]">
        <div className="space-y-6">
          {r.supportRequest && (
            <SectionCard title="Support request" description="This request belongs only to this report.">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="tabular text-sm font-semibold text-brand-700">{r.supportRequest.referenceNumber}</p>
                  <p className="font-medium text-ink">{r.supportRequest.title}</p>
                </div>
                <StatusBadge meta={REQUEST_STATUS[r.supportRequest.status]} />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm"><Link to={`/cbo/support-requests/${r.supportRequest.id}`}>Open the request</Link></Button>
                {can('CASES_MANAGE') && <Button asChild size="sm"><Link to={`/cbo/referral-tracking/new?request=${r.supportRequest.id}`}>Send to NGOs</Link></Button>}
              </div>
            </SectionCard>
          )}
          <SectionCard title="What was reported">
            <p className="text-[15px] leading-relaxed whitespace-pre-line text-ink">{r.description}</p>
            <DetailList className="mt-6 border-t border-mist-200 pt-5" columns={3} items={[
              { label: 'Received', value: formatDate(r.createdAt) },
              { label: 'Reporter', value: r.reporterName ? <span className="inline-flex items-center gap-1.5"><User className="size-3.5 text-ink-subtle" />{r.reporterName}</span> : 'Anonymous' },
              { label: 'Contact', value: r.reporterContact ? <span className="inline-flex items-center gap-1.5"><Phone className="size-3.5 text-ink-subtle" />{r.reporterContact}</span> : null },
              ...(r.reviewNotes ? [{ label: 'Notes from the administrator', value: r.reviewNotes, wide: true }] : []),
            ]} />
          </SectionCard>
          {r.verifications.length > 0 && (
            <SectionCard title="Earlier field verifications" description="Recorded by your organisation before verification moved to administrators. Kept as history.">
              <ol className="space-y-3">
                {r.verifications.map((v) => (
                  <li key={v.id} className="rounded-xl border border-mist-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge meta={VERIFICATION_STATUS[v.status]} size="sm" />
                      <span className="text-xs text-ink-subtle">Visited {formatDate(v.verificationDate)}{v.verifiedBy && ` · ${v.verifiedBy.fullName}`} · recorded {formatDateTime(v.createdAt)}</span>
                    </div>
                    <p className="mt-2 text-sm whitespace-pre-line text-ink">{v.findings}</p>
                    {v.followUpNotes && <p className="mt-2 text-sm text-ink-muted">Follow-up: {v.followUpNotes}</p>}
                  </li>
                ))}
              </ol>
            </SectionCard>
          )}
        </div>
        <div className="space-y-4">
          <SectionCard title="Verification">
            {acceptedBy && !acceptedByMe && <p className="mb-3 text-sm text-ink">This report was accepted by {acceptedBy.organization.name}.</p>}
            {acceptedByMe && <p className="mb-3 text-sm font-medium text-emerald-800">Your organisation accepted this report. You can create a support request and send it to NGOs.</p>}
            {verified ? (
              <div className="space-y-2 text-sm">
                <p className="inline-flex items-center gap-1.5 font-semibold text-emerald-700"><BadgeCheck className="size-4" /> Verified by the administrator{r.verifiedAt ? ` on ${formatDate(r.verifiedAt)}` : ''}</p>
                {r.verificationNotes && <p className="whitespace-pre-line text-ink">{r.verificationNotes}</p>}
                {r.supportRequest ? <p className="text-ink-muted">A support request has been created from this report.</p> : can('CASES_MANAGE') ? <p className="text-ink-muted">Create a support request, then choose the NGOs to ask.</p> : null}
              </div>
            ) : (
              <p className="text-sm text-ink-muted">{acceptedByMe ? 'The administrator has not verified this report yet. You can still create the support request and send it.' : 'Accept this report to create a support request and send it to NGOs.'}</p>
            )}
            {acceptedByMe && !r.supportRequest && can('CASES_MANAGE') && (
              <Button asChild className="mt-4" variant="accent"><Link to={`/cbo/create-support-request?report=${r.id}`}><Plus /> Create support request</Link></Button>
            )}
          </SectionCard>
          <SectionCard title="History">
            <History items={(r.history ?? []).map((h) => ({ id: h.id, label: h.label, at: h.at }))} />
          </SectionCard>
        </div>
      </div>
    </>
  );
}
