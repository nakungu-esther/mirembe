// Administrator monitoring: referrals across every organisation, and counsellors' professional
// credentials. Neither page shows reporter details, case notes or counselling content.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { BadgeCheck, Loader2, Send, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { MetricStrip } from '@/components/dashboard/Metrics';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { CATEGORIES } from '@/constants/categories';
import { INTERVENTION_STATUS, REFERRAL_STATUS, URGENCY } from '@/constants/status';
import { CREDENTIAL_STATUS, counsellingTypeLabel } from '@/constants/counselling';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { adminService } from '@/services/adminService';
import { formatDate, formatRelative } from '@/utils/format';
import type { AdminReferral, ReferralStatus, SupportCategory } from '@/types/api';
import type { CounsellorCredentialItem, CredentialStatus } from '@/types/counselling';
import { adminKeys } from './AdminPlatformPages';

// ---------------------------------------------------------------- Referral monitoring

/** /admin/referral-monitoring — every referral, its organisation's answer and how long it has waited. */
export function AdminReferralMonitoringPage() {
  const list = useListState(['status', 'category', 'overdue', 'ngoId', 'cboId'] as const);
  const q = useQuery({
    queryKey: [...adminKeys.all, 'referrals', list.page, list.search, list.filters],
    queryFn: () => adminService.listReferrals({
      page: list.page, pageSize: list.pageSize, search: list.search || undefined,
      status: list.filters.status ? [list.filters.status as ReferralStatus] : undefined,
      category: (list.filters.category || undefined) as SupportCategory | undefined,
      overdue: list.filters.overdue === 'true',
      ngoId: list.filters.ngoId || undefined,
      cboId: list.filters.cboId || undefined,
    }),
    placeholderData: (prev) => prev,
  });
  const counts = q.data?.meta.countsByStatus ?? {};
  const columns: ColumnDef<AdminReferral>[] = [
    { header: 'Request', cell: ({ row: { original: r } }) => (
      <div className="min-w-0">
        {r.supportRequest ? <Link to={`/admin/support-requests/${r.supportRequest.id}`} className="tabular font-semibold text-brand-700 hover:underline">{r.supportRequest.referenceNumber}</Link> : <span className="font-semibold">{r.directCase?.referenceNumber}</span>}
        <p className="truncate text-xs text-ink-muted">{(r.supportRequest ?? r.directCase)?.title} · {(r.supportRequest ?? r.directCase)?.district}</p>
      </div>
    ) },
    { header: 'From CBO', cell: ({ row: { original: r } }) => {
      const cbo = (r.supportRequest ?? r.directCase)?.cbo;
      return cbo ? <Link to={`/admin/organisations/${cbo.id}`} className="hover:underline">{cbo.name}</Link> : <span className="text-ink-subtle">—</span>;
    } },
    { header: 'To', cell: ({ row: { original: r } }) => <Link to={`/admin/organisations/${r.ngo.id}`} className="hover:underline">{r.ngo.name}</Link> },
    { header: 'Urgency', cell: ({ row: { original: r } }) => <StatusBadge meta={URGENCY[(r.supportRequest ?? r.directCase)?.urgency ?? 'MEDIUM']} size="sm" /> },
    { header: 'Answer', cell: ({ row: { original: r } }) => (
      <div className="space-y-1">
        <StatusBadge meta={r.overdue ? { label: 'Overdue', tone: 'danger', hint: 'No answer before the response deadline' } : REFERRAL_STATUS[r.status]} size="sm" />
        {r.status === 'DECLINED' && r.declineReason && <p className="line-clamp-1 text-xs text-ink-muted" title={r.declineReason}>{r.declineReason}</p>}
      </div>
    ) },
    { header: 'Intervention', cell: ({ row: { original: r } }) => r.intervention ? <span className="text-sm">{INTERVENTION_STATUS[r.intervention.status].label} · {r.intervention.progress}%</span> : <span className="text-ink-subtle">—</span> },
    { header: 'Sent', cell: ({ row: { original: r } }) => <span className="text-sm text-ink-muted" title={formatDate(r.createdAt)}>{formatRelative(r.createdAt)}{r.respondedAt && <><br />answered {formatRelative(r.respondedAt)}</>}</span> },
  ];
  return (
    <>
      <PageHeader title="Referral monitoring" description="Every referral CBOs have sent, each organisation’s independent answer, and those waiting past their deadline." />
      <MetricStrip className="mb-5" items={[
        { label: 'Awaiting an answer', value: (counts.PENDING ?? 0) + (counts.MORE_INFORMATION_REQUIRED ?? 0), hint: `${counts.MORE_INFORMATION_REQUIRED ?? 0} asked for information` },
        { label: 'Accepted', value: counts.ACCEPTED ?? 0 },
        { label: 'Declined', value: counts.DECLINED ?? 0 },
        { label: 'Cancelled', value: counts.CANCELLED ?? 0 },
      ]} />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search reference, title or organisation' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[
          { key: 'status', label: 'Answers', value: list.filters.status, options: Object.entries(REFERRAL_STATUS).map(([v, m]) => ({ value: v, label: m.label })), onChange: (v) => list.setFilter('status', v) },
          { key: 'category', label: 'Categories', value: list.filters.category, options: CATEGORIES.map((c) => ({ value: c.value, label: c.label })), onChange: (v) => list.setFilter('category', v) },
          { key: 'overdue', label: 'Any deadline', value: list.filters.overdue, options: [{ value: 'true', label: 'Overdue only' }], onChange: (v) => list.setFilter('overdue', v) },
        ]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        getRowClassName={(r) => (r.overdue ? 'bg-red-50/40' : undefined)}
        empty={<EmptyState icon={Send} title={list.hasFilters ? 'No referrals match' : 'No referrals yet'} description={list.hasFilters ? 'Try a different filter.' : 'CBOs send referrals from support requests.'} />} />
    </>
  );
}

// ---------------------------------------------------------------- Counsellor credentials

/**
 * /admin/counsellor-credentials — counsellors' professional registrations. An administrator marks
 * one verified only after checking it with the issuing body; registering a counsellor never does.
 */
export function AdminCounsellorCredentialsPage() {
  const list = useListState(['credentialStatus'] as const);
  const [reviewing, setReviewing] = useState<CounsellorCredentialItem | null>(null);
  const status = (list.filters.credentialStatus || 'UNVERIFIED') as CredentialStatus;
  const q = useQuery({
    queryKey: [...adminKeys.all, 'counsellor-credentials', list.page, status],
    queryFn: () => adminService.listCounsellorCredentials({ page: list.page, pageSize: list.pageSize, credentialStatus: status }),
    placeholderData: (prev) => prev,
  });
  const columns: ColumnDef<CounsellorCredentialItem>[] = [
    { header: 'Counsellor', cell: ({ row: { original: c } }) => (
      <div className="min-w-0">
        <p className="font-medium text-ink">{c.fullName}{!c.isActive && <span className="ml-2 text-xs font-normal text-ink-muted">Deactivated</span>}</p>
        <p className="truncate text-xs text-ink-muted">{c.specialisations.map(counsellingTypeLabel).join(', ')}</p>
      </div>
    ) },
    { header: 'Centre', cell: ({ row: { original: c } }) => <Link to={`/admin/organisations/${c.organization.id}`} className="hover:underline">{c.organization.name}</Link> },
    { header: 'Registration', cell: ({ row: { original: c } }) => <span className="text-sm">{c.registrationBody}<br /><span className="tabular text-ink-muted">{c.registrationNumber}</span></span> },
    { header: 'Status', cell: ({ row: { original: c } }) => (
      <div className="space-y-1">
        <StatusBadge meta={CREDENTIAL_STATUS[c.credentialStatus]} size="sm" />
        {c.credentialReviewedBy && <p className="text-xs text-ink-muted">{c.credentialReviewedBy.fullName}, {formatDate(c.credentialReviewedAt)}</p>}
      </div>
    ) },
    { id: 'actions', header: '', cell: ({ row: { original: c } }) => c.credentialStatus === 'UNVERIFIED' && <Button size="sm" variant="outline" onClick={() => setReviewing(c)}><ShieldCheck /> Review</Button> },
  ];
  return (
    <>
      <PageHeader title="Counsellor credentials" description="Check each registration with the body that issued it before marking it verified. Nothing here is verified automatically." />
      <TableToolbar filters={[
        { key: 'credentialStatus', label: 'Awaiting review', value: list.filters.credentialStatus,
          options: (['VERIFIED', 'REJECTED'] as const).map((s) => ({ value: s, label: CREDENTIAL_STATUS[s].label })), onChange: (v) => list.setFilter('credentialStatus', v) },
      ]} hasFilters={list.hasFilters} onClear={list.clear} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        empty={<EmptyState icon={BadgeCheck} title={status === 'UNVERIFIED' ? 'No credentials waiting' : 'None yet'} description={status === 'UNVERIFIED' ? 'Registrations rehabilitation centres add for their counsellors appear here.' : undefined} />} />
      {reviewing && <CredentialDialog counsellor={reviewing} onClose={() => setReviewing(null)} />}
    </>
  );
}

function CredentialDialog({ counsellor: c, onClose }: { counsellor: CounsellorCredentialItem; onClose: () => void }) {
  const [note, setNote] = useState('');
  const review = useActionMutation({
    mutationFn: (status: 'VERIFIED' | 'REJECTED') => adminService.reviewCounsellorCredential(c.id, status, note.trim() || undefined),
    success: (_d, s) => (s === 'VERIFIED' ? 'Credential marked verified' : 'Credential marked not verified'),
    invalidate: [[...adminKeys.all, 'counsellor-credentials']], onSuccess: onClose,
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !review.isPending && onClose()}>
      <DialogContent className="rounded-xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Review {c.fullName}’s credential</DialogTitle>
          <DialogDescription>{c.registrationBody} · {c.registrationNumber} · {c.organization.name}. Confirm it with the issuing body first.</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-ink-muted"><span className="font-medium text-ink">Qualifications: </span>{c.qualifications}</p>
        <div className="space-y-2">
          <Label htmlFor="credential-note">Note <span className="font-normal text-ink-subtle">(required if it could not be verified)</span></Label>
          <Textarea id="credential-note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Confirmed by phone with the registry on 12 Dec" />
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={review.isPending || note.trim().length < 5} onClick={() => review.mutate('REJECTED')}>Could not verify</Button>
          <Button disabled={review.isPending} onClick={() => review.mutate('VERIFIED')}>{review.isPending && <Loader2 className="animate-spin" />} Mark verified</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
