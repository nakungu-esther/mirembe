import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Ban, Building, Building2, Shapes, CheckCircle2, FileText, HandHeart, LifeBuoy, Mail, MapPin, Phone, Search, ShieldCheck, XCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { ROLE_LABEL } from '@/constants/navigation';
import { availabilityInfo } from '@/constants/directory';
import { registrationRows } from '@/pages/shared/SharedPages';
import { VerificationHistory, VerificationWorkflow } from '@/components/verification/VerificationWorkflow';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DetailList } from '@/components/common/DetailList';
import { CategoryTag } from '@/components/common/CategoryTag';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableActions } from '@/components/tables/TableActions';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { districtOptions } from '@/components/forms/fields';
import { CATEGORIES, categoryLabel } from '@/constants/categories';
import { DOCUMENT_TYPE, ORG_STATUS } from '@/constants/status';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { adminService } from '@/services/adminService';
import { ApiError } from '@/services/api';
import type { Organization, OrganizationType, OrganizationVerificationStatus, SupportCategory } from '@/types/api';
import { formatDate, formatNumber, formatRelative } from '@/utils/format';
import { adminKeys } from './AdminPlatformPages';

const TYPE_SHORT: Record<OrganizationType, string> = { CBO: 'CBO', NGO: 'NGO', REHABILITATION_CENTRE: 'Rehabilitation' };
const DIRECTORY_COPY: Record<OrganizationType, { title: string; description: string; empty: string; icon: typeof Building2 }> = {
  CBO: { title: 'CBO management', description: 'Community-based organisations that verify cases and coordinate support.', empty: 'No CBOs registered yet', icon: Building2 },
  NGO: { title: 'NGO management', description: 'Non-governmental organisations that receive referrals and deliver support.', empty: 'No NGOs registered yet', icon: HandHeart },
  REHABILITATION_CENTRE: { title: 'Rehabilitation centres', description: 'Licensed facilities that receive referrals and run recovery programmes. Their exact locations are never published.', empty: 'No rehabilitation centres registered yet', icon: LifeBuoy },
};

function useOrgColumns(type: OrganizationType | null): ColumnDef<Organization, unknown>[] {
  return useMemo(() => {
    const cols: ColumnDef<Organization, unknown>[] = [
      { header: 'Organisation', cell: ({ row }) => (
        <div className="min-w-0">
          <Link to={`/admin/organisations/${row.original.id}`} className="font-semibold text-ink hover:text-brand-700 hover:underline">{row.original.name}</Link>
          <p className="truncate text-xs text-ink-subtle">{row.original.email}</p>
        </div>
      ) },
      ...(type === null ? [{ header: 'Type', cell: ({ row }) => <span className="text-ink-muted">{TYPE_SHORT[row.original.type]}</span> } as ColumnDef<Organization, unknown>] : []),
      { header: 'District', cell: ({ row }) => <span className="text-ink-muted">{row.original.district}</span> },
      { header: 'Serves', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{row.original.districtsServed.length ? `${row.original.districtsServed.length} districts` : '—'}</span> },
      ...(type !== 'CBO' ? [
        { header: 'Services', meta: { className: 'hidden xl:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{row.original.services?.length ?? 0}</span> },
        { header: 'Capacity', meta: { className: 'hidden md:table-cell text-right' }, cell: ({ row }) => <span className="tabular">{formatNumber(row.original.availableCapacity)}</span> },
      ] as ColumnDef<Organization, unknown>[] : []),
      { header: 'Registered', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatRelative(row.original.createdAt)}</span> },
      { header: 'Status', cell: ({ row }) => <StatusBadge meta={ORG_STATUS[row.original.verificationStatus]} size="sm" /> },
    ];
    return cols;
  }, [type]);
}

function Directory({ type }: { type: OrganizationType | null }) {
  const list = useListState(['status', 'district', 'category', 'type'] as const);
  const columns = useOrgColumns(type);
  const q = useQuery({
    queryKey: [...adminKeys.orgs, type, list.page, list.search, list.filters],
    queryFn: () => adminService.listOrganizations({
      type: type ?? ((list.filters.type || undefined) as OrganizationType | undefined), page: list.page, pageSize: list.pageSize, search: list.search || undefined,
      status: (list.filters.status || undefined) as OrganizationVerificationStatus | undefined, district: list.filters.district || undefined,
      category: (list.filters.category || undefined) as SupportCategory | undefined,
    }),
    placeholderData: (prev) => prev,
  });
  const copy = type ? DIRECTORY_COPY[type] : { title: 'All organisations', description: 'Every registered organisation, whatever its type or verification status.', empty: 'No organisations registered yet', icon: Building };
  const Icon = copy.icon;
  return (
    <>
      <PageHeader title={copy.title} description={copy.description} />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search name or email' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[
          { key: 'status', label: 'Statuses', value: list.filters.status, options: Object.entries(ORG_STATUS).map(([v, m]) => ({ value: v, label: m.label })), onChange: (v) => list.setFilter('status', v) },
          { key: 'district', label: 'Districts', value: list.filters.district, options: districtOptions, onChange: (v) => list.setFilter('district', v) },
          ...(type === null ? [{ key: 'type', label: 'Types', value: list.filters.type, options: (Object.keys(TYPE_SHORT) as OrganizationType[]).map((t) => ({ value: t, label: ROLE_LABEL[t] })), onChange: (v: string) => list.setFilter('type', v) }] : []),
          ...(type !== 'CBO' ? [{ key: 'category', label: 'Services', value: list.filters.category, options: CATEGORIES.map((c) => ({ value: c.value, label: c.label })), onChange: (v: string) => list.setFilter('category', v) }] : []),
        ]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(o) => `/admin/organisations/${o.id}`}
        empty={<EmptyState icon={Icon} title={list.hasFilters ? 'No organisations match' : copy.empty} description={list.hasFilters ? 'Try a different filter.' : 'Organisations register from the public site.'} />} />
    </>
  );
}

export const AdminCboDirectoryPage = () => <Directory type="CBO" />;
export const AdminNgoDirectoryPage = () => <Directory type="NGO" />;
export const AdminRehabilitationCentresPage = () => <Directory type="REHABILITATION_CENTRE" />;
export const AdminAllOrganisationsPage = () => <Directory type={null} />;

// ---------------------------------------------------------------- Verification monitoring
const STAGES: [OrganizationVerificationStatus, string][] = [
  ['PENDING', 'Waiting'], ['UNDER_REVIEW', 'Under review'], ['EXPIRED', 'Expired'], ['UNAVAILABLE', 'Unavailable'], ['REJECTED', 'Rejected'], ['SUSPENDED', 'Suspended'],
];
const STAGE_EMPTY: Partial<Record<OrganizationVerificationStatus, string>> = {
  PENDING: 'No organisations waiting', UNDER_REVIEW: 'Nothing under review', EXPIRED: 'No expired verifications', UNAVAILABLE: 'No verifications marked unavailable', REJECTED: 'No rejected registrations',
};
export function AdminVerificationPage() {
  const list = useListState(['stage', 'type', 'district', 'provider'] as const);
  const columns = useOrgColumns(null);
  const status: OrganizationVerificationStatus = STAGES.some(([k]) => k === list.filters.stage) ? (list.filters.stage as OrganizationVerificationStatus) : 'PENDING';
  const q = useQuery({
    queryKey: [...adminKeys.orgs, 'queue', status, list.page, list.filters],
    queryFn: () => adminService.listOrganizations({ status, type: (list.filters.type || undefined) as OrganizationType | undefined, district: list.filters.district || undefined, provider: list.filters.provider || undefined, page: list.page, pageSize: list.pageSize, sortBy: 'createdAt', sortOrder: 'asc' }),
    placeholderData: (prev) => prev,
  });
  const counts = useQuery({
    queryKey: [...adminKeys.orgs, 'queue-counts'],
    queryFn: async () => {
      const totals = await Promise.all(STAGES.map(([k]) => adminService.listOrganizations({ status: k, pageSize: 1 }).then((r) => [k, r.meta.total] as const)));
      return Object.fromEntries(totals) as Record<OrganizationVerificationStatus, number>;
    },
  });
  const tabs = STAGES;
  return (
    <>
      <PageHeader title="Verification monitoring" description="Every organisation that is not currently verified, oldest first. None of them can work on cases until verification is complete." />
      <div className="mb-4 flex gap-3 rounded-xl bg-mist-50 p-4 text-sm text-ink-muted ring-1 ring-mist-200">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand-600" />
        <p>Uganda’s URSB, NGO Bureau and licensing registries do not offer a public verification API, so verification is a <strong className="text-ink">document review</strong>: check the submitted registration numbers and documents with the issuing authority, then decide. Verifications lapse automatically (<em>Expired</em>) when the permit or licence they relied on expires.</p>
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <select className="rounded-lg border border-mist-300 bg-white p-2 text-sm" aria-label="Organisation type" value={list.filters.type} onChange={(event) => list.setFilter('type', event.target.value)}>
          <option value="">All organisation types</option><option value="NGO">NGO</option><option value="CBO">CBO</option><option value="REHABILITATION_CENTRE">Rehabilitation centre</option>
        </select>
        <Input className="w-48" aria-label="District" placeholder="District" value={list.filters.district} onChange={(event) => list.setFilter('district', event.target.value)} />
        <select className="rounded-lg border border-mist-300 bg-white p-2 text-sm" aria-label="Verification source" value={list.filters.provider} onChange={(event) => list.setFilter('provider', event.target.value)}>
          <option value="">All verification sources</option><option value="URSB_MANUAL">URSB</option><option value="NGO_BUREAU_MANUAL">NGO Bureau</option>
          <option value="DISTRICT_AUTHORITY_MANUAL">District authority</option><option value="LEGAL_AUTHORITY_MANUAL">Legal authority</option><option value="LICENSING_AUTHORITY_MANUAL">Licensing authority</option>
        </select>
      </div>
      <div role="tablist" className="mb-4 inline-flex max-w-full flex-wrap surface p-1">
        {tabs.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={status === key} onClick={() => list.setFilter('stage', key === 'PENDING' ? '' : key)}
            className={`flex items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-medium transition-colors ${status === key ? 'bg-brand-600 text-white' : 'text-ink-muted hover:text-brand-800'}`}>
            {label}{counts.data && <span className={`tabular rounded-full px-1.5 text-xs ${status === key ? 'bg-white/20' : 'bg-mist-200'}`}>{counts.data[key]}</span>}
          </button>
        ))}
      </div>
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(o) => `/admin/organisations/${o.id}`}
        empty={<EmptyState icon={ShieldCheck} title={STAGE_EMPTY[status] ?? 'Nothing here'} />} />
    </>
  );
}

// ---------------------------------------------------------------- Organisation detail
export function AdminOrganizationDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: [...adminKeys.orgs, id], queryFn: () => adminService.getOrganization(id) });
  const [decision, setDecision] = useState<'VERIFIED' | 'REJECTED' | 'UNAVAILABLE' | 'SUSPENDED' | null>(null);
  const [expiresAt, setExpiresAt] = useState('');
  const startReview = useActionMutation({
    mutationFn: () => adminService.verifyOrganization(id, 'UNDER_REVIEW'),
    success: 'Review started',
    successDescription: 'The organisation has been told its registration is being reviewed.',
    invalidate: [adminKeys.orgs, adminKeys.dashboard],
  });
  const [note, setNote] = useState('');
  const [registerChecked, setRegisterChecked] = useState(false);
  const [personChecked, setPersonChecked] = useState(false);
  const verify = useActionMutation({
    mutationFn: () => adminService.verifyOrganization(id, decision!, note || undefined, decision === 'VERIFIED' && expiresAt ? expiresAt : undefined, decision === 'VERIFIED' ? { registerChecked, personChecked } : undefined),
    success: (o) => (o.verificationStatus === 'VERIFIED' ? `${o.name} is verified` : o.verificationStatus === 'UNAVAILABLE' ? `Verification of ${o.name} marked unavailable` : `${o.name} was not approved`),
    successDescription: 'The organisation has been notified.',
    invalidate: [adminKeys.orgs, adminKeys.dashboard],
    onSuccess: () => { setDecision(null); setNote(''); setExpiresAt(''); setRegisterChecked(false); setPersonChecked(false); },
  });

  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Organisation not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const o = q.data;
  const isNgo = o.type !== 'CBO';
  const canDecide = ['PENDING', 'UNDER_REVIEW'].includes(o.verificationStatus);
  const ready = o.workflow?.checks.every((check) => check.status === 'VERIFIED') ?? false;

  return (
    <>
      <PageHeader eyebrow={ROLE_LABEL[o.type]} title={o.name}
        description={<span className="inline-flex items-center gap-1.5"><MapPin className="size-4" />{o.district} · registered {formatDate(o.createdAt)}</span>}
        actions={
          <>
            <StatusBadge meta={ORG_STATUS[o.verificationStatus]} />
            {['PENDING', 'SUSPENDED', 'REJECTED', 'UNAVAILABLE', 'EXPIRED'].includes(o.verificationStatus) && <Button variant="outline" onClick={() => startReview.mutate()} disabled={startReview.isPending}><Search /> {o.verificationStatus === 'PENDING' ? 'Start review' : 'Reopen review'}</Button>}
            {canDecide && o.verificationStatus !== 'UNAVAILABLE' && <Button variant="outline" onClick={() => setDecision('UNAVAILABLE')}><Ban /> Unavailable</Button>}
            {canDecide && <Button disabled={!ready} onClick={() => setDecision('VERIFIED')}><CheckCircle2 /> Verify</Button>}
            {o.verificationStatus === 'VERIFIED' && <Button variant="destructive-outline" onClick={() => setDecision('SUSPENDED')}><Ban /> Suspend</Button>}
            {['PENDING', 'UNDER_REVIEW', 'UNAVAILABLE'].includes(o.verificationStatus) && <Button variant="destructive-outline" onClick={() => setDecision('REJECTED')}><XCircle /> {o.verificationStatus === 'VERIFIED' ? 'Revoke' : 'Reject'}</Button>}
          </>
        } />

      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <SectionCard title="Details">
            {o.description && <p className="mb-6 text-sm whitespace-pre-line text-ink">{o.description}</p>}
            <DetailList items={[
              { label: 'Email', value: <a href={`mailto:${o.email}`} className="inline-flex items-center gap-1.5 hover:underline"><Mail className="size-3.5 text-ink-subtle" />{o.email}</a> },
              { label: 'Phone', value: o.phone ? <span className="inline-flex items-center gap-1.5"><Phone className="size-3.5 text-ink-subtle" />{o.phone}</span> : null },
              { label: 'Address', value: o.address },
              { label: 'Contact person', value: o.contactPerson },
              { label: 'Website', value: o.website },
              { label: 'Operating hours', value: o.operatingHours },
              { label: 'Availability', value: o.availability ? availabilityInfo(o.availability).label : null },
              { label: 'Communities served', value: o.communitiesServed },
              { label: 'Registration number', value: o.registrationNumber },
              ...registrationRows(o.registrationDetails),
              { label: 'Registered location', value: o.latitude != null && o.longitude != null ? `${o.latitude.toFixed(5)}, ${o.longitude.toFixed(5)} (private)` : null },
              { label: 'Public map', value: o.publicLatitude == null ? 'Not shown' : o.locationVisibility === 'APPROXIMATE' ? 'General area only (point moved 1–2 km)' : 'Exact location' },
              { label: 'Districts served', value: o.districtsServed.length ? o.districtsServed.join(', ') : null, wide: true },
              ...(isNgo ? [
                { label: 'Available capacity', value: formatNumber(o.availableCapacity) },
                { label: 'Eligibility', value: o.eligibilityCriteria, wide: true },
              ] : []),
            ]} />
          </SectionCard>
          {o.workflow && <VerificationWorkflow data={o.workflow} type={o.type} organizationId={id} onChange={() => { void q.refetch(); }} />}
          <VerificationHistory organizationId={id} />
          <SectionCard title="Supporting documents" description="References submitted by the organisation. Check them against the issuing registry." flush>
            {!o.verificationDocuments?.length ? <EmptyState compact icon={FileText} title="No documents submitted" description="The organisation can add them from its Verification page." /> : (
              <ul className="divide-y divide-mist-200">
                {o.verificationDocuments.map((d) => (
                  <li key={d.id} className="flex items-start gap-3 px-5 py-3.5 sm:px-6">
                    <FileText className="mt-0.5 size-4 shrink-0 text-brand-600" />
                    <div className="min-w-0 text-sm">
                      <p className="font-medium text-ink">{d.title} <span className="font-normal text-ink-subtle">· {DOCUMENT_TYPE[d.type]}</span></p>
                      <p className="break-all text-ink-muted">{d.reference}</p>
                      {d.note && <p className="text-xs text-ink-subtle">{d.note}</p>}
                      <p className="text-[11px] text-ink-subtle">Added {formatDate(d.createdAt)}{d.submittedBy && ` by ${d.submittedBy.fullName}`}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
          {(
            <SectionCard title="Services" description={`${o.services?.length ?? 0} listed`} flush>
              {!o.services?.length ? <EmptyState compact icon={HandHeart} title="No services listed" /> : (
                <ul className="divide-y divide-mist-200">
                  {o.services.map((s) => (
                    <li key={s.id} className="flex items-start justify-between gap-4 px-5 py-3.5 sm:px-6">
                      <div><p className="text-sm font-medium text-ink">{s.name}</p>{s.description && <p className="text-xs text-ink-muted">{s.description}</p>}</div>
                      <div className="flex shrink-0 items-center gap-2"><span className="text-xs text-ink-subtle">{categoryLabel(s.category)}</span>{!s.isActive && <StatusBadge size="sm" meta={{ label: 'Paused', tone: 'neutral' }} />}</div>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          )}
        </div>
        <div className="space-y-6">
          <SectionCard title="Verification">
            <DetailList columns={1} items={[
              { label: 'Status', value: <StatusBadge meta={ORG_STATUS[o.verificationStatus]} size="sm" /> },
              { label: 'Method', value: o.verificationMethod === 'DOCUMENT_REVIEW' ? 'Document review by an administrator' : o.verificationMethod },
              { label: 'Valid until', value: o.verificationExpiresAt ? formatDate(o.verificationExpiresAt) : null },
              { label: 'Review started', value: o.reviewStartedAt ? formatDate(o.reviewStartedAt) : null },
              { label: 'Verified', value: o.verifiedAt ? `${formatDate(o.verifiedAt)}${o.verifiedBy ? ` by ${o.verifiedBy.fullName}` : ''}` : null },
              { label: 'Note', value: o.verificationNote },
              ...(o.rejectionReason ? [{ label: 'Rejection reason', value: <span className="text-red-800">{o.rejectionReason}</span> }] : []),
            ]} />
          </SectionCard>
          {o._count && (
            <SectionCard title="Activity">
              <DetailList columns={1} items={isNgo
                ? [
                  { label: 'Referrals received', value: <Link to={`/admin/referral-monitoring?ngoId=${o.id}`} className="font-medium text-brand-700 hover:underline">{formatNumber(o._count.referrals)}</Link> },
                  { label: 'User accounts', value: formatNumber(o._count.users) },
                ]
                : [
                  { label: 'Reports assigned', value: <Link to={`/admin/reports?assignedCboId=${o.id}`} className="font-medium text-brand-700 hover:underline">{formatNumber(o._count.assignedReports)}</Link> },
                  { label: 'Support requests', value: <Link to={`/admin/support-requests?cboId=${o.id}`} className="font-medium text-brand-700 hover:underline">{formatNumber(o._count.supportRequests)}</Link> },
                  { label: 'User accounts', value: formatNumber(o._count.users) },
                ]} />
            </SectionCard>
          )}
          {o.users && o.users.length > 0 && (
            <SectionCard title="People" flush>
              <ul className="divide-y divide-mist-200">
                {o.users.map((u) => (
                  <li key={u.id} className="px-5 py-3 text-sm sm:px-6">
                    <p className="font-medium text-ink">{u.fullName}{!u.isActive && <span className="ml-2 text-xs text-ink-subtle">deactivated</span>}</p>
                    <p className="text-xs text-ink-subtle">{u.email} · {u.lastLoginAt ? `signed in ${formatRelative(u.lastLoginAt)}` : 'never signed in'}</p>
                    <p className="text-xs text-ink-muted">{u.identityNumber ? `${u.identityKind === 'PASSPORT' ? 'Passport' : u.identityKind === 'REFUGEE_ID' ? 'Refugee ID' : 'National ID'} ${u.identityNumber}` : 'No identity number on this account'}</p>
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}
        </div>
      </div>

      <ConfirmDialog open={!!decision} onOpenChange={(v) => !v && setDecision(null)} pending={verify.isPending} tone={decision === 'REJECTED' || decision === 'SUSPENDED' ? 'destructive' : 'default'}
        confirmDisabled={note.trim().length < 5 || (decision === 'VERIFIED' && (!registerChecked || !personChecked))}
        title={decision === 'SUSPENDED' ? `Suspend ${o.name}?` : decision === 'VERIFIED' ? `Verify ${o.name}?` : decision === 'UNAVAILABLE' ? `Mark verification of ${o.name} unavailable?` : `${o.verificationStatus === 'VERIFIED' ? 'Revoke verification for' : 'Reject'} ${o.name}?`}
        description={decision === 'VERIFIED'
          ? 'A document that matches this form can still be forged. Approve only after the checks below. The organisation can then work on cases and appear in Find Support.'
          : decision === 'UNAVAILABLE'
            ? 'Use this when verification cannot be completed for now, for example because a registry cannot be reached. The organisation sees your explanation and can resubmit later.'
            : 'They will not be able to work on cases. Give the reason; the organisation will see it.'}
        confirmLabel={decision === 'SUSPENDED' ? 'Suspend verification' : decision === 'VERIFIED' ? 'Verify organisation' : decision === 'UNAVAILABLE' ? 'Mark unavailable' : o.verificationStatus === 'VERIFIED' ? 'Revoke' : 'Reject'} onConfirm={() => verify.mutate()}>
        <div className="space-y-4">
          {decision === 'VERIFIED' && (
            <div className="space-y-3 text-sm text-ink">
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={registerChecked} onChange={(event) => setRegisterChecked(event.target.checked)} />
                <span>I opened the issuing register myself. This number is listed there, under this organisation’s name. I did not copy it only from the uploaded file.</span>
              </label>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={personChecked} onChange={(event) => setPersonChecked(event.target.checked)} />
                <span>I confirmed the person. The identity card matches the account, or I reached the organisation through a contact from the register, not only through the phone or email on this form.</span>
              </label>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="verify-note">{decision === 'VERIFIED' ? 'Note' : decision === 'UNAVAILABLE' ? 'Explanation' : 'Reason'} </Label>
            <Textarea id="verify-note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} />
          </div>
          {decision === 'VERIFIED' && (
            <div className="space-y-2">
              <Label htmlFor="verify-expiry">Valid until <span className="font-normal text-ink-subtle">(optional)</span></Label>
              <Input id="verify-expiry" type="date" value={expiresAt} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setExpiresAt(e.target.value)} className="sm:w-56" />
              <p className="text-xs text-ink-subtle">Leave empty to use the permit or licence expiry from the registration, if there is one.</p>
            </div>
          )}
        </div>
      </ConfirmDialog>
    </>
  );
}

// ---------------------------------------------------------------- Service categories
/**
 * The platform's support categories (a fixed list the API validates against) with live counts:
 * how many organisations offer each, and how much demand reports and requests show for it.
 */
export function AdminServiceCategoriesPage() {
  const q = useQuery({ queryKey: [...adminKeys.orgs, 'service-categories'], queryFn: adminService.serviceCategories });
  const rows = q.data ?? [];
  const gaps = rows.filter((r) => r.reports + r.supportRequests > 0 && r.verifiedOrganizations === 0);
  return (
    <>
      <PageHeader title="Service categories" description="Categories organisations register services under and the public reports needs in. Counts come from live records." />
      {q.isLoading ? <PageSkeleton /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : (
        <div className="space-y-6">
          {gaps.length > 0 && (
            <div className="flex gap-3 rounded-xl bg-amber-50 p-5 text-sm text-amber-800 ring-1 ring-amber-100">
              <Shapes className="size-5 shrink-0" />
              <p><strong>Coverage gaps:</strong> {gaps.map((g) => categoryLabel(g.category)).join(', ')} {gaps.length === 1 ? 'has' : 'have'} reported needs but no verified organisation offering the service.</p>
            </div>
          )}
          <SectionCard flush>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col">Category</TableHead>
                  <TableHead scope="col" className="text-right">Active services</TableHead>
                  <TableHead scope="col" className="hidden text-right md:table-cell">Available now</TableHead>
                  <TableHead scope="col" className="text-right">Organisations</TableHead>
                  <TableHead scope="col" className="text-right">Verified</TableHead>
                  <TableHead scope="col" className="hidden text-right lg:table-cell">Paused services</TableHead>
                  <TableHead scope="col" className="text-right">Reports</TableHead>
                  <TableHead scope="col" className="hidden text-right md:table-cell">Requests</TableHead>
                  <TableHead scope="col" className="w-px text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const href = `/admin/organisations?category=${row.category}`;
                  const gap = row.verifiedOrganizations === 0 && row.reports + row.supportRequests > 0;
                  return (
                    <TableRow key={row.category}>
                      <th scope="row" className="px-4 py-3 text-left font-normal sm:px-5">
                        <Link to={href} className="hover:underline"><CategoryTag category={row.category} /></Link>
                      </th>
                      <TableCell className="tabular text-right font-semibold text-ink">{row.activeServices}</TableCell>
                      <TableCell className="tabular hidden text-right text-ink-muted md:table-cell">{row.availableServices}</TableCell>
                      <TableCell className="tabular text-right text-ink-muted">{row.organizations}</TableCell>
                      <TableCell className={`tabular text-right ${gap ? 'font-semibold text-amber-700' : 'text-ink-muted'}`}>{row.verifiedOrganizations}</TableCell>
                      <TableCell className="tabular hidden text-right text-ink-muted lg:table-cell">{row.inactiveServices}</TableCell>
                      <TableCell className="tabular text-right text-ink-muted">{row.reports}</TableCell>
                      <TableCell className="tabular hidden text-right text-ink-muted md:table-cell">{row.supportRequests}</TableCell>
                      <TableCell className="w-px text-right"><TableActions view={href} label={`Actions for ${categoryLabel(row.category)}`} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </SectionCard>
          <p className="text-xs text-ink-subtle">Categories are fixed by the platform so that reports, services and the public directory always match. Organisations manage their own services within them.</p>
        </div>
      )}
    </>
  );
}
