import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import {
  AlertTriangle, ArrowRight, BadgeCheck, Bell, ClipboardCheck, Clock, Inbox, Layers, ListChecks, Loader2, MapPin, Phone, Plus, Send, User,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton, StatGridSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { DetailList } from '@/components/common/DetailList';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatCard } from '@/components/dashboard/StatCard';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { DonutChart, TONE_COLOR } from '@/components/charts/Charts';
import { SelectField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import { RefLink } from '@/components/requests/RequestParts';
import { categoryLabel } from '@/constants/categories';
import { REPORT_STATUS, REQUEST_STATUS, UNRESOLVED_REASON, VERIFICATION_STATUS } from '@/constants/status';
import { useCurrentUser } from '@/contexts/AuthContext';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { cboService } from '@/services/cboService';
import { ApiError } from '@/services/api';
import type { CaseVerificationStatus, ReportDetail, ReportListItem, ReportStatus } from '@/types/api';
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
export function CboOverviewPage() {
  const user = useCurrentUser();
  const q = useQuery({ queryKey: cboKeys.dashboard, queryFn: cboService.dashboard });
  return (
    <>
      <PageHeader eyebrow={user.organization?.name} title="Overview" description="Cases to verify, requests in progress, and NGO answers."
        actions={<Button asChild><Link to="/cbo/referral-tracking/new"><Layers /> New multi-NGO referral</Link></Button>} />
      {q.isLoading ? <StatGridSkeleton count={8} /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : q.data && (() => {
        const s = q.data.stats;
        return (
          <div className="space-y-6">
            {q.data.unresolved.length > 0 && (
              <section className="rounded-2xl border border-red-200 bg-gradient-to-r from-red-50 to-white p-5">
                <h2 className="flex items-center gap-2 font-semibold text-red-900"><AlertTriangle className="size-5" /> {pluralize(q.data.unresolved.length, 'request')} without an NGO</h2>
                <ul className="mt-3 divide-y divide-red-100">
                  {q.data.unresolved.map((r) => (
                    <li key={r.id}>
                      <Link to={`/cbo/support-requests/${r.id}`} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm hover:text-forest-700">
                        <span><span className="tabular font-semibold">{r.referenceNumber}</span> · {r.title}</span>
                        <span className="text-xs text-red-800">{r.unresolvedReason ? UNRESOLVED_REASON[r.unresolvedReason] : ''} <ArrowRight className="ml-1 inline size-3.5" /></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
              <StatCard label="Cases to verify" value={s.pendingVerification} icon={ClipboardCheck} tone="ember" to="/cbo/assigned-reports?status=ASSIGNED" hint={`${s.assignedReports} assigned in total`} />
              <StatCard label="Verified, no request yet" value={s.verifiedCases} icon={BadgeCheck} to="/cbo/verified-cases" />
              <StatCard label="Active support requests" value={s.activeRequests} icon={ListChecks} to="/cbo/support-requests" />
              <StatCard label="Unresolved requests" value={s.unresolvedRequests} icon={AlertTriangle} tone="danger" to="/cbo/escalations" />
              <StatCard label="Referrals sent" value={s.totalReferrals} icon={Send} tone="neutral" to="/cbo/referral-tracking" />
              <StatCard label="Accepted by NGOs" value={s.acceptedReferrals} icon={BadgeCheck} to="/cbo/interventions" />
              <StatCard label="Waiting for NGO answers" value={s.pendingResponses} icon={Clock} tone="ember" to="/cbo/referral-tracking" />
            </div>
            <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
              <SectionCard title="Latest updates" flush>
                {q.data.recentUpdates.length === 0 ? <EmptyState compact icon={Bell} title="No updates yet" description="NGO answers and progress reports appear here." /> : (
                  <ul className="divide-y divide-cream-200">
                    {q.data.recentUpdates.map((n) => {
                      const body = (
                        <>
                          <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? 'bg-cream-300' : 'bg-ember-400'}`} />
                          <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-forest-900">{n.title}</span><span className="block text-sm text-ink-muted">{n.message}</span></span>
                          <span className="shrink-0 text-xs text-ink-subtle">{formatRelative(n.createdAt)}</span>
                        </>
                      );
                      return <li key={n.id}>{n.link ? <Link to={n.link} className="flex gap-3 px-5 py-3.5 hover:bg-forest-50/50 sm:px-6">{body}</Link> : <div className="flex gap-3 px-5 py-3.5 sm:px-6">{body}</div>}</li>;
                    })}
                  </ul>
                )}
              </SectionCard>
              <SectionCard title="Your support requests">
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
export function CboReportsPage() {
  const list = useListState(['status'] as const);
  const q = useQuery({
    queryKey: [...cboKeys.reports, list.page, list.search, list.filters],
    queryFn: () => cboService.listReports({ page: list.page, pageSize: list.pageSize, search: list.search || undefined, status: (list.filters.status || undefined) as ReportStatus | undefined }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<ReportListItem, unknown>[]>(() => [
    { header: 'Reference', cell: ({ row }) => <RefLink to={`/cbo/assigned-reports/${row.original.id}`}>{row.original.referenceNumber}</RefLink> },
    { header: 'Need', cell: ({ row }) => <CategoryTag category={row.original.category} short /> },
    { header: 'Location', cell: ({ row }) => <div><p className="text-forest-900">{row.original.community}</p><p className="text-xs text-ink-subtle">{row.original.district}</p></div> },
    { header: 'People', meta: { className: 'hidden md:table-cell text-right' }, cell: ({ row }) => <span className="tabular">{formatNumber(row.original.peopleAffected)}</span> },
    { header: 'Assigned', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatRelative(row.original.assignedAt)}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={REPORT_STATUS[row.original.status]} size="sm" /> },
  ], []);
  const statuses: ReportStatus[] = ['ASSIGNED', 'VERIFIED', 'CONVERTED_TO_SUPPORT_REQUEST'];
  return (
    <>
      <PageHeader title="Assigned reports" description="Reports the administrator has asked you to verify." />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search reference or community' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[{ key: 'status', label: 'Statuses', value: list.filters.status, options: statuses.map((s) => ({ value: s, label: REPORT_STATUS[s].label })), onChange: (v) => list.setFilter('status', v) }]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => `/cbo/assigned-reports/${r.id}`}
        empty={<EmptyState icon={Inbox} title={list.hasFilters ? 'No reports match' : 'No reports assigned yet'} description={list.hasFilters ? 'Try a different filter.' : 'The administrator will assign reports from your area.'} />} />
    </>
  );
}

// ---------------------------------------------------------------- Report detail + verification
export function CboReportDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: [...cboKeys.reports, id], queryFn: () => cboService.getReport(id) });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Report not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const r = q.data;
  const canVerify = r.status === 'ASSIGNED' || r.status === 'VERIFIED';
  const latest = r.verifications[0];

  return (
    <>
      <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular text-sm font-semibold text-ink-subtle">{r.referenceNumber}</span>
            <StatusBadge meta={REPORT_STATUS[r.status]} />
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-forest-900 sm:text-[28px]">{categoryLabel(r.category)} need in {r.community}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted"><MapPin className="size-4" />{r.district} · {pluralize(r.peopleAffected, 'person', 'people')} · assigned {formatRelative(r.assignedAt)}</p>
        </div>
        {r.status === 'VERIFIED' && !r.supportRequest && (
          <Button asChild variant="accent"><Link to={`/cbo/create-support-request?report=${r.id}`}><Plus /> Create support request</Link></Button>
        )}
        {r.supportRequest && <Button asChild variant="outline"><Link to={`/cbo/support-requests/${r.supportRequest.id}`}>Open {r.supportRequest.referenceNumber} <ArrowRight /></Link></Button>}
      </header>

      <div className="grid gap-6 xl:grid-cols-[1fr_26rem]">
        <div className="space-y-6">
          <SectionCard title="What was reported">
            <p className="text-[15px] leading-relaxed whitespace-pre-line text-forest-900">{r.description}</p>
            <DetailList className="mt-6 border-t border-cream-200 pt-5" columns={3} items={[
              { label: 'Received', value: formatDate(r.createdAt) },
              { label: 'Reporter', value: r.reporterName ? <span className="inline-flex items-center gap-1.5"><User className="size-3.5 text-ink-subtle" />{r.reporterName}</span> : 'Anonymous' },
              { label: 'Contact', value: r.reporterContact ? <span className="inline-flex items-center gap-1.5"><Phone className="size-3.5 text-ink-subtle" />{r.reporterContact}</span> : null },
              ...(r.reviewNotes ? [{ label: 'Notes from the administrator', value: r.reviewNotes, wide: true }] : []),
            ]} />
          </SectionCard>
          <SectionCard title="Verification history" description={r.verifications.length ? undefined : 'Nothing recorded yet.'}>
            {r.verifications.length === 0 ? <p className="text-sm text-ink-muted">Visit the household or community, then record what you found.</p> : (
              <ol className="space-y-3">
                {r.verifications.map((v) => (
                  <li key={v.id} className="rounded-xl border border-cream-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge meta={VERIFICATION_STATUS[v.status]} size="sm" />
                      <span className="text-xs text-ink-subtle">Visited {formatDate(v.verificationDate)}{v.verifiedBy && ` · ${v.verifiedBy.fullName}`} · recorded {formatDateTime(v.createdAt)}</span>
                    </div>
                    <p className="mt-2 text-sm whitespace-pre-line text-forest-900">{v.findings}</p>
                    {v.followUpNotes && <p className="mt-2 text-sm text-ink-muted">Follow-up: {v.followUpNotes}</p>}
                  </li>
                ))}
              </ol>
            )}
          </SectionCard>
        </div>
        <div>
          {canVerify && !r.supportRequest ? <VerifyForm report={r} hasPrevious={!!latest} /> : (
            <SectionCard title="Verification">
              <p className="text-sm text-ink-muted">{r.supportRequest ? 'A support request has been created from this case.' : 'This report can no longer be verified.'}</p>
            </SectionCard>
          )}
        </div>
      </div>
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

function VerifyForm({ report, hasPrevious }: { report: ReportDetail; hasPrevious: boolean }) {
  const form = useForm<VerifyValues>({ resolver: zodResolver(verifySchema), defaultValues: { status: undefined, findings: '', verificationDate: today(), followUpNotes: '' } });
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
    <SectionCard title={hasPrevious ? 'Record a new verification' : 'Verify this case'} description="Record what you found when you visited." className="xl:sticky xl:top-24">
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
