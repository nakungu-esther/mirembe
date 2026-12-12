// Organisation Management (CBO): membership applications, organisation users, profile sections and
// service details. Every action is checked again by the API against the user's permissions.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { Check, Copy, Loader2, Pencil, Plus, Trash2, UserPlus, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { DetailList } from '@/components/common/DetailList';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { DistrictField, SelectField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import { DocumentField, FileList, History, useCan } from '@/components/cbo/CboParts';
import { ALL_PERMISSIONS, MEMBERSHIP_STATUS, PERMISSION_LABEL, ROLE_DEFAULTS, STAFF_ROLE, actionLabel, staffRoleLabel } from '@/constants/cbo';
import { availabilityInfo } from '@/constants/directory';
import { useCurrentUser } from '@/contexts/AuthContext';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { cboProfileService, fileService, membershipService, staffService, type MembershipDecision } from '@/services/cboService';
import { serviceService } from '@/services/serviceService';
import { ApiError } from '@/services/api';
import type { Organization } from '@/types/api';
import type { CboPermission, CboStaffRole, MembershipListItem, MembershipStatus, StaffMember, StoredFile } from '@/types/cbo';
import { formatDate, formatDateTime, formatRelative } from '@/utils/format';
import { ServiceDialog } from '@/pages/shared/WorkspacePages';

const membershipKeys = { all: ['cbo', 'membership'] as const };
const staffKeys = { all: ['cbo', 'staff'] as const };

// ================================================================ Membership
const MEMBERSHIP_VIEWS: Record<string, { title: string; statuses?: MembershipStatus; description: string }> = {
  all: { title: 'Membership management', description: 'Applications to join your organisation. Approving a membership does not create a Mirembe login.' },
  pending: { title: 'Pending applications', statuses: 'PENDING', description: 'Applications waiting for a decision.' },
  approved: { title: 'Approved members', statuses: 'APPROVED', description: 'People whose membership you approved.' },
  declined: { title: 'Declined applications', statuses: 'DECLINED', description: 'Applications you declined, with the reason recorded.' },
};

export function CboMembershipListPage({ view = 'all' }: { view?: 'all' | 'pending' | 'approved' | 'declined' }) {
  const can = useCan();
  const v = MEMBERSHIP_VIEWS[view]!;
  const list = useListState(['status'] as const);
  const status = v.statuses ?? ((list.filters.status || undefined) as MembershipStatus | undefined);
  const q = useQuery({
    queryKey: [...membershipKeys.all, view, list.page, list.search, status],
    queryFn: () => membershipService.list({ page: list.page, pageSize: list.pageSize, search: list.search || undefined, status }),
    placeholderData: (prev) => prev,
  });
  const counts = (q.data?.meta as { counts?: Partial<Record<MembershipStatus, number>> } | undefined)?.counts;
  const columns = useMemo<ColumnDef<MembershipListItem, unknown>[]>(() => [
    { header: 'Applicant', cell: ({ row }) => <div><Link to={`/cbo/membership/${row.original.id}`} className="font-medium text-ink hover:text-brand-700">{row.original.fullName}</Link><p className="text-xs text-ink-subtle">{row.original.phone}</p></div> },
    { header: 'Location', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{[row.original.subcounty, row.original.district].filter(Boolean).join(', ')}</span> },
    { header: 'Source', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{row.original.source === 'PUBLIC' ? 'Applied online' : 'Recorded by staff'}</span> },
    { header: 'Received', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatRelative(row.original.createdAt)}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={MEMBERSHIP_STATUS[row.original.status]} size="sm" /> },
  ], []);
  return (
    <>
      <PageHeader title={v.title} description={v.description}
        actions={can('MEMBERSHIP_MANAGE') && <Button asChild><Link to="/cbo/membership/new"><Plus /> Record application</Link></Button>} />
      {counts && view === 'all' && (
        <p className="mb-3 text-sm text-ink-muted">
          {(Object.keys(MEMBERSHIP_STATUS) as MembershipStatus[]).map((s) => `${MEMBERSHIP_STATUS[s].label}: ${counts[s] ?? 0}`).join(' · ')}
        </p>
      )}
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search name or phone' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={v.statuses ? [] : [{ key: 'status', label: 'Statuses', value: list.filters.status, options: (Object.keys(MEMBERSHIP_STATUS) as MembershipStatus[]).map((s) => ({ value: s, label: MEMBERSHIP_STATUS[s].label })), onChange: (x) => list.setFilter('status', x) }]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(m) => `/cbo/membership/${m.id}`}
        empty={<EmptyState icon={Users} title={list.hasFilters ? 'Nothing matches' : 'No applications here'} description="Applications from your organisation’s public page, and those you record, appear here." />} />
    </>
  );
}

export const CboPendingMembershipPage = () => <CboMembershipListPage view="pending" />;
export const CboApprovedMembershipPage = () => <CboMembershipListPage view="approved" />;
export const CboDeclinedMembershipPage = () => <CboMembershipListPage view="declined" />;

type Decision = MembershipDecision['action'];
const DECISION_COPY: Record<Decision, { title: string; label: string; field?: string; min: number; tone?: 'destructive' }> = {
  APPROVE: { title: 'Approve this membership?', label: 'Approve', field: 'Note (optional)', min: 0 },
  DECLINE: { title: 'Decline this application?', label: 'Decline', field: 'Reason', min: 5, tone: 'destructive' },
  REQUEST_INFORMATION: { title: 'Ask for more information', label: 'Send request', field: 'What information is needed', min: 10 },
  DEACTIVATE: { title: 'Deactivate this membership?', label: 'Deactivate', field: 'Reason', min: 5, tone: 'destructive' },
};

export function CboMembershipDetailPage() {
  const { id = '' } = useParams();
  const can = useCan();
  const q = useQuery({ queryKey: [...membershipKeys.all, id], queryFn: () => membershipService.get(id) });
  const [decision, setDecision] = useState<Decision | null>(null);
  const [text, setText] = useState('');
  const decide = useActionMutation({
    mutationFn: (d: MembershipDecision) => membershipService.decide(id, d),
    success: 'Decision recorded',
    invalidate: [membershipKeys.all, ['cbo', 'dashboard']],
    onSuccess: () => { setDecision(null); setText(''); },
  });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Application not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const m = q.data;
  const manage = can('MEMBERSHIP_MANAGE');
  const open = m.status === 'PENDING' || m.status === 'MORE_INFORMATION_REQUIRED';
  const submit = () => {
    if (!decision) return;
    const body: MembershipDecision = decision === 'APPROVE' ? { action: 'APPROVE', note: text || undefined }
      : decision === 'REQUEST_INFORMATION' ? { action: 'REQUEST_INFORMATION', message: text }
      : { action: decision, reason: text };
    decide.mutate(body);
  };
  const copy = decision ? DECISION_COPY[decision] : null;
  return (
    <>
      <PageHeader title={m.fullName} description={`Membership application · received ${formatDate(m.createdAt)}`}
        actions={<>
          <StatusBadge meta={MEMBERSHIP_STATUS[m.status]} />
          {manage && open && <>
            <Button variant="outline" onClick={() => setDecision('REQUEST_INFORMATION')}>Request information</Button>
            <Button variant="outline" onClick={() => setDecision('DECLINE')}><X /> Decline</Button>
            <Button onClick={() => setDecision('APPROVE')}><Check /> Approve</Button>
          </>}
          {manage && m.status === 'APPROVED' && <Button variant="outline" onClick={() => setDecision('DEACTIVATE')}>Deactivate</Button>}
        </>} />
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <SectionCard title="Application">
            <DetailList columns={2} items={[
              { label: 'Phone', value: m.phone },
              { label: 'Email', value: m.email },
              { label: 'District', value: m.district },
              { label: 'Subcounty', value: m.subcounty },
              { label: 'Why they want to join', value: m.reason, wide: true },
              { label: 'Experience', value: m.experience, wide: true },
              { label: 'Consent given', value: formatDateTime(m.consentedAt) },
              { label: 'Source', value: m.source === 'PUBLIC' ? 'Applied online' : `Recorded by ${m.recordedBy?.fullName ?? 'staff'}` },
            ]} />
          </SectionCard>
          {(m.decisionReason || m.informationRequest || m.deactivationReason) && (
            <SectionCard title="Decision">
              <DetailList columns={1} items={[
                { label: 'Decided', value: m.decidedAt ? `${formatDateTime(m.decidedAt)}${m.decidedBy ? ` by ${m.decidedBy.fullName}` : ''}` : null },
                { label: 'Reason or note', value: m.decisionReason },
                { label: 'Information requested', value: m.informationRequest },
                { label: 'Deactivation reason', value: m.deactivationReason },
              ]} />
            </SectionCard>
          )}
          <SectionCard title="History"><History items={m.history.map((h) => ({ id: h.id, label: actionLabel(h.action), at: h.createdAt, by: h.actor?.fullName }))} /></SectionCard>
        </div>
        <div className="space-y-4">
          <SectionCard title="Documents"><FileList files={m.files} /></SectionCard>
          <p className="text-xs text-ink-subtle">Membership records are separate from Mirembe accounts. To give a member access to the dashboard, invite them from Organisation users.</p>
        </div>
      </div>
      <ConfirmDialog open={!!decision} onOpenChange={(o) => !o && setDecision(null)} pending={decide.isPending} tone={copy?.tone}
        confirmLabel={copy?.label} confirmDisabled={!!copy && text.trim().length < copy.min} onConfirm={submit} title={copy?.title ?? ''}
        description={decision === 'APPROVE' ? 'The applicant becomes a member of your organisation. No login account is created.' : undefined}>
        {copy?.field && (
          <div className="space-y-2">
            <Label htmlFor="decision-text">{copy.field}</Label>
            <Textarea id="decision-text" rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} />
            {copy.min > 0 && <p className="text-xs text-ink-subtle">At least {copy.min} characters.</p>}
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}

const membershipSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the full name').max(120),
  phone: z.string().trim().min(7, 'Enter a phone number').max(30),
  email: z.union([z.literal(''), z.email('Enter a valid email address')]),
  district: z.string().min(2, 'District is required'),
  subcounty: z.string().trim().max(80),
  reason: z.string().trim().min(10, 'Explain why in at least 10 characters').max(2000),
  experience: z.string().trim().max(2000),
  consent: z.boolean().refine((v) => v, 'The applicant must consent to their details being stored'),
});
type MembershipValues = z.infer<typeof membershipSchema>;

export function CboRecordMembershipPage() {
  const navigate = useNavigate();
  const [documents, setDocuments] = useState<StoredFile[]>([]);
  const form = useForm<MembershipValues>({
    resolver: zodResolver(membershipSchema),
    defaultValues: { fullName: '', phone: '', email: '', district: '', subcounty: '', reason: '', experience: '', consent: false },
  });
  const save = useActionMutation({
    mutationFn: (v: MembershipValues) => membershipService.record({
      ...v, email: v.email || undefined, subcounty: v.subcounty || undefined, experience: v.experience || undefined, consent: true, documentIds: documents.map((d) => d.id),
    }),
    success: 'Application recorded',
    invalidate: [membershipKeys.all],
    onSuccess: (m) => navigate(`/cbo/membership/${m.id}`),
    onError: (err) => applyServerErrors(form, err),
  });
  return (
    <>
      <PageHeader title="Record a membership application" description="For applications received on paper or in person. The application starts as pending." />
      <SectionCard>
        <Form {...form}>
          <form onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField control={form.control} name="fullName" label="Full name" />
              <TextField control={form.control} name="phone" label="Phone" inputMode="tel" />
              <TextField control={form.control} name="email" label="Email" type="email" optional />
              <DistrictField control={form.control} name="district" label="District" />
              <TextField control={form.control} name="subcounty" label="Subcounty" optional />
            </div>
            <TextareaField control={form.control} name="reason" label="Why they want to join" rows={3} maxLength={2000} />
            <TextareaField control={form.control} name="experience" label="Relevant experience" optional rows={3} maxLength={2000} />
            <DocumentField purpose="MEMBERSHIP" value={documents} onChange={setDocuments} />
            <FormField control={form.control} name="consent" render={({ field }) => (
              <FormItem><div className="flex items-start gap-2"><FormControl><Checkbox checked={field.value} onCheckedChange={(x) => field.onChange(x === true)} className="mt-0.5" /></FormControl><FormLabel className="font-normal">The applicant agreed to their details being stored by our organisation on Mirembe.</FormLabel></div><FormMessage /></FormItem>
            )} />
            <div className="flex justify-end gap-2 border-t border-mist-200 pt-5">
              <Button type="button" variant="outline" onClick={() => navigate(-1)} disabled={save.isPending}>Cancel</Button>
              <Button type="submit" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Record application</Button>
            </div>
          </form>
        </Form>
      </SectionCard>
    </>
  );
}

// ================================================================ Organisation users
const ROLES = Object.keys(STAFF_ROLE) as CboStaffRole[];

function PermissionChecklist({ value, onChange, disabled }: { value: CboPermission[]; onChange: (v: CboPermission[]) => void; disabled?: boolean }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {ALL_PERMISSIONS.map((p) => (
        <li key={p} className="flex items-start gap-2 text-sm">
          <Checkbox id={`perm-${p}`} checked={value.includes(p)} disabled={disabled} className="mt-0.5"
            onCheckedChange={(on) => onChange(on === true ? [...value, p] : value.filter((x) => x !== p))} />
          <Label htmlFor={`perm-${p}`} className="font-normal">{PERMISSION_LABEL[p]}</Label>
        </li>
      ))}
    </ul>
  );
}

export function CboStaffPage() {
  const q = useQuery({ queryKey: staffKeys.all, queryFn: staffService.list });
  const [revoking, setRevoking] = useState<string | null>(null);
  const revoke = useActionMutation({
    mutationFn: (id: string) => staffService.revoke(id), success: 'Invitation withdrawn', invalidate: [staffKeys.all], onSuccess: () => setRevoking(null),
  });
  const columns = useMemo<ColumnDef<StaffMember, unknown>[]>(() => [
    { header: 'Name', cell: ({ row }) => <div><Link to={`/cbo/organisation-users/${row.original.id}`} className="font-medium text-ink hover:text-brand-700">{row.original.fullName}</Link><p className="text-xs text-ink-subtle">{row.original.email}</p></div> },
    { header: 'Role', cell: ({ row }) => <span className="text-ink-muted">{staffRoleLabel(row.original.staffRole)}</span> },
    { header: 'Last signed in', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{row.original.lastLoginAt ? formatRelative(row.original.lastLoginAt) : 'Never'}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={row.original.isActive ? { label: 'Active', tone: 'success' } : { label: 'Deactivated', tone: 'neutral' }} size="sm" /> },
  ], []);
  return (
    <>
      <PageHeader title="Organisation users" description="Colleagues who can sign in to your organisation’s dashboard, and what each may do."
        actions={<Button asChild><Link to="/cbo/organisation-users/invite"><UserPlus /> Invite a colleague</Link></Button>} />
      <DataTable columns={columns} data={q.data?.users} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()}
        rowHref={(u) => `/cbo/organisation-users/${u.id}`}
        empty={<EmptyState icon={Users} title="No users" description="Invite colleagues to give them their own sign-in." />} />
      {!!q.data?.invitations.length && (
        <SectionCard title="Open invitations" className="mt-4" flush>
          <ul className="divide-y divide-mist-200">
            {q.data.invitations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm sm:px-6">
                <div><p className="font-medium text-ink">{i.fullName} <span className="font-normal text-ink-subtle">· {i.email}</span></p><p className="text-xs text-ink-muted">{STAFF_ROLE[i.staffRole].label} · expires {formatDateTime(i.expiresAt)}</p></div>
                <Button size="sm" variant="outline" onClick={() => setRevoking(i.id)}>Withdraw</Button>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
      <ConfirmDialog open={!!revoking} onOpenChange={(o) => !o && setRevoking(null)} pending={revoke.isPending} tone="destructive" confirmLabel="Withdraw invitation"
        onConfirm={() => revoking && revoke.mutate(revoking)} title="Withdraw this invitation?" description="The link stops working immediately." />
    </>
  );
}

const inviteSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter their name').max(120),
  email: z.email('Enter a valid email address'),
  staffRole: z.enum(['CBO_ADMINISTRATOR', 'CASE_COORDINATOR', 'COMMUNITY_OUTREACH_OFFICER', 'MEMBERSHIP_OFFICER', 'REPORTING_OFFICER'], 'Choose a role'),
});
type InviteValues = z.infer<typeof inviteSchema>;

export function CboInviteStaffPage() {
  const form = useForm<InviteValues>({ resolver: zodResolver(inviteSchema), defaultValues: { fullName: '', email: '', staffRole: undefined } });
  const role = form.watch('staffRole');
  const [permissions, setPermissions] = useState<CboPermission[]>([]);
  useEffect(() => { if (role) setPermissions(ROLE_DEFAULTS[role]); }, [role]);
  const [link, setLink] = useState<string | null>(null);
  const invite = useActionMutation({
    mutationFn: (v: InviteValues) => staffService.invite({ ...v, permissions }),
    success: 'Invitation created',
    invalidate: [staffKeys.all],
    onSuccess: (inv) => setLink(`${window.location.origin}/invite/${inv.token}`),
    onError: (err) => applyServerErrors(form, err),
  });
  if (link) {
    return (
      <>
        <PageHeader title="Invitation created" description="Send this link to your colleague yourself, for example by WhatsApp or email. Mirembe does not send it." />
        <SectionCard>
          <p className="text-sm text-ink-muted">The link works once and expires in 7 days. It is shown only now: if you lose it, withdraw the invitation and create a new one.</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-mist-100 px-3 py-2 text-sm ring-1 ring-mist-300">{link}</code>
            <Button onClick={() => void navigator.clipboard.writeText(link).then(() => toast.success('Link copied'))}><Copy /> Copy link</Button>
          </div>
          <div className="mt-6 flex gap-2"><Button asChild variant="outline"><Link to="/cbo/organisation-users">Back to users</Link></Button><Button variant="ghost" onClick={() => { setLink(null); form.reset(); }}>Invite someone else</Button></div>
        </SectionCard>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Invite a colleague" description="They choose their own password when they open the link." />
      <SectionCard>
        <Form {...form}>
          <form onSubmit={form.handleSubmit((v) => invite.mutate(v))} noValidate className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField control={form.control} name="fullName" label="Name" />
              <TextField control={form.control} name="email" label="Email" type="email" />
              <SelectField control={form.control} name="staffRole" label="Role" options={ROLES.map((r) => ({ value: r, label: STAFF_ROLE[r].label }))} />
            </div>
            {role && <p className="text-sm text-ink-muted">{STAFF_ROLE[role].description}</p>}
            {role && <div><p className="mb-2 text-sm font-medium text-ink">Permissions</p><PermissionChecklist value={permissions} onChange={setPermissions} disabled={role === 'CBO_ADMINISTRATOR'} /></div>}
            <div className="flex justify-end gap-2 border-t border-mist-200 pt-5">
              <Button asChild variant="outline"><Link to="/cbo/organisation-users">Cancel</Link></Button>
              <Button type="submit" disabled={invite.isPending}>{invite.isPending && <Loader2 className="animate-spin" />} Create invitation</Button>
            </div>
          </form>
        </Form>
      </SectionCard>
    </>
  );
}

export function CboStaffDetailPage() {
  const { id = '' } = useParams();
  const me = useCurrentUser();
  const q = useQuery({ queryKey: [...staffKeys.all, id], queryFn: () => staffService.get(id) });
  const [role, setRole] = useState<CboStaffRole | null>(null);
  const [permissions, setPermissions] = useState<CboPermission[]>([]);
  const [toggling, setToggling] = useState(false);
  const [reason, setReason] = useState('');
  useEffect(() => { if (q.data) { setRole(q.data.staffRole); setPermissions(q.data.permissions); } }, [q.data]);
  const update = useActionMutation({
    mutationFn: (input: Parameters<typeof staffService.update>[1]) => staffService.update(id, input),
    success: 'Saved', invalidate: [staffKeys.all], onSuccess: () => { setToggling(false); setReason(''); },
  });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'User not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const u = q.data;
  const self = u.id === me.id;
  const original = u.staffRole === null;
  const dirty = role !== u.staffRole || permissions.slice().sort().join() !== u.permissions.slice().sort().join();
  return (
    <>
      <PageHeader title={u.fullName} description={u.email}
        actions={<>
          <StatusBadge meta={u.isActive ? { label: 'Active', tone: 'success' } : { label: 'Deactivated', tone: 'neutral' }} />
          {!self && !original && <Button variant="outline" onClick={() => setToggling(true)}>{u.isActive ? 'Deactivate' : 'Reactivate'}</Button>}
        </>} />
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <SectionCard title="Role and permissions" description={self ? 'You cannot change your own access.' : original ? 'The organisation’s original account always has full access.' : undefined}>
          {original ? <p className="text-sm text-ink-muted">{staffRoleLabel(null)}</p> : (
            <div className="space-y-5">
              <div className="max-w-sm space-y-2">
                <Label>Role</Label>
                <Select value={role ?? undefined} disabled={self} onValueChange={(v) => { const r = v as CboStaffRole; setRole(r); setPermissions(ROLE_DEFAULTS[r]); }}>
                  <SelectTrigger className="w-full" aria-label="Role"><SelectValue /></SelectTrigger>
                  <SelectContent>{ROLES.map((r) => <SelectItem key={r} value={r}>{STAFF_ROLE[r].label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <PermissionChecklist value={permissions} onChange={setPermissions} disabled={self || role === 'CBO_ADMINISTRATOR'} />
              {!self && <div className="flex justify-end"><Button disabled={!dirty || update.isPending} onClick={() => update.mutate({ staffRole: role ?? undefined, permissions })}>{update.isPending && <Loader2 className="animate-spin" />} Save access</Button></div>}
            </div>
          )}
          {u.deactivationReason && <p className="mt-4 text-sm text-ink-muted">Deactivated: {u.deactivationReason}</p>}
        </SectionCard>
        <div className="space-y-4">
          <SectionCard title="Account">
            <DetailList items={[
              { label: 'Phone', value: u.phone },
              { label: 'Joined', value: formatDate(u.createdAt) },
              { label: 'Last signed in', value: u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Never' },
            ]} />
          </SectionCard>
          <SectionCard title="Recent activity"><History items={(u.activity ?? []).map((a) => ({ id: a.id, label: actionLabel(a.action), at: a.createdAt }))} /></SectionCard>
        </div>
      </div>
      <ConfirmDialog open={toggling} onOpenChange={setToggling} pending={update.isPending} tone={u.isActive ? 'destructive' : undefined}
        confirmLabel={u.isActive ? 'Deactivate account' : 'Reactivate account'} confirmDisabled={u.isActive && reason.trim().length < 5}
        onConfirm={() => update.mutate(u.isActive ? { isActive: false, reason } : { isActive: true })}
        title={u.isActive ? `Deactivate ${u.fullName}?` : `Reactivate ${u.fullName}?`}
        description={u.isActive ? 'They are signed out everywhere and cannot sign in until reactivated.' : 'They can sign in again with their existing password.'}>
        {u.isActive && (
          <div className="space-y-2">
            <Label htmlFor="deactivate-reason">Reason</Label>
            <Textarea id="deactivate-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}

// ================================================================ Profile sections (CBO)
const leadershipSchema = z.object({
  subcounty: z.string().trim().max(80),
  parish: z.string().trim().max(80),
  governanceStructure: z.string().trim().max(4000),
  leadership: z.array(z.object({
    name: z.string().trim().min(2, 'Enter a name').max(120),
    position: z.string().trim().min(2, 'Enter the position').max(120),
    phone: z.string().trim().max(30),
    email: z.union([z.literal(''), z.email('Enter a valid email address')]),
  })).max(30),
});
type LeadershipValues = z.infer<typeof leadershipSchema>;

/** Location, governance, leadership and documents: the CBO-only parts of the organisation profile. */
export function CboProfileSections({ org }: { org: Organization }) {
  const can = useCan();
  const manage = can('PROFILE_MANAGE');
  const form = useForm<LeadershipValues>({
    resolver: zodResolver(leadershipSchema),
    defaultValues: {
      subcounty: org.subcounty ?? '', parish: org.parish ?? '', governanceStructure: org.governanceStructure ?? '',
      leadership: (org.leadership ?? []).map((l) => ({ name: l.name, position: l.position, phone: l.phone ?? '', email: l.email ?? '' })),
    },
  });
  const rows = useFieldArray({ control: form.control, name: 'leadership' });
  const save = useActionMutation({
    mutationFn: (v: LeadershipValues) => cboProfileService.update({
      subcounty: v.subcounty || undefined, parish: v.parish || undefined, governanceStructure: v.governanceStructure || undefined,
      leadership: v.leadership.map((l) => ({ name: l.name, position: l.position, phone: l.phone || undefined, email: l.email || undefined })),
    }),
    success: 'Profile saved', invalidate: [['organization']], onSuccess: () => form.reset(form.getValues()),
    onError: (err) => applyServerErrors(form, err),
  });
  return (
    <div className="mt-4 grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
      <SectionCard title="Location, governance and leadership" description={manage ? undefined : 'Only colleagues who manage the profile can change this.'}>
        <Form {...form}>
          <form onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="space-y-5">
            <fieldset disabled={!manage} className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <TextField control={form.control} name="subcounty" label="Subcounty" optional />
                <TextField control={form.control} name="parish" label="Parish" optional />
              </div>
              <TextareaField control={form.control} name="governanceStructure" label="Governance structure" optional rows={4} maxLength={4000} description="E.g. general assembly, executive committee, how leaders are chosen." />
              <div>
                <div className="mb-2 flex items-center justify-between"><p className="text-sm font-medium text-ink">Leadership</p>
                  {manage && <Button type="button" size="sm" variant="outline" onClick={() => rows.append({ name: '', position: '', phone: '', email: '' })}><Plus /> Add leader</Button>}</div>
                {!rows.fields.length && <p className="text-sm text-ink-muted">No leaders listed.</p>}
                <ul className="space-y-3">
                  {rows.fields.map((f, i) => (
                    <li key={f.id} className="grid gap-3 rounded-xl border border-mist-200 p-3 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
                      <TextField control={form.control} name={`leadership.${i}.name`} label="Name" />
                      <TextField control={form.control} name={`leadership.${i}.position`} label="Position" />
                      <TextField control={form.control} name={`leadership.${i}.phone`} label="Phone" optional />
                      <TextField control={form.control} name={`leadership.${i}.email`} label="Email" optional />
                      {manage && <Button type="button" variant="ghost" size="icon-sm" className="self-end" aria-label="Remove leader" onClick={() => rows.remove(i)}><Trash2 className="text-red-600" /></Button>}
                    </li>
                  ))}
                </ul>
              </div>
            </fieldset>
            {manage && <div className="flex justify-end border-t border-mist-200 pt-5"><Button type="submit" disabled={save.isPending || !form.formState.isDirty}>{save.isPending && <Loader2 className="animate-spin" />} Save</Button></div>}
          </form>
        </Form>
      </SectionCard>
      <OrganisationDocuments manage={manage} />
    </div>
  );
}

function OrganisationDocuments({ manage }: { manage: boolean }) {
  const q = useQuery({ queryKey: ['files', 'ORGANISATION_DOCUMENT'], queryFn: () => fileService.list('ORGANISATION_DOCUMENT') });
  const [removing, setRemoving] = useState<StoredFile | null>(null);
  const [added, setAdded] = useState<StoredFile[]>([]);
  const remove = useActionMutation({
    mutationFn: (f: StoredFile) => fileService.remove(f.id), success: 'Document removed', invalidate: [['files', 'ORGANISATION_DOCUMENT']], onSuccess: () => setRemoving(null),
  });
  return (
    <SectionCard title="Organisation documents" description="Constitution, minutes, registration and other documents. Visible only to your organisation and Mirembe administrators.">
      {q.isLoading ? <div className="h-24 animate-pulse" /> : q.error ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : (
        <>
          <FileList files={q.data} empty="No documents uploaded." />
          {manage && !!q.data?.length && (
            <ul className="mt-2 flex flex-wrap gap-1.5">{q.data.map((f) => <li key={f.id}><Button size="xs" variant="ghost" onClick={() => setRemoving(f)}><Trash2 className="text-red-600" /> {f.originalName}</Button></li>)}</ul>
          )}
        </>
      )}
      {manage && (
        <div className="mt-4">
          <DocumentField purpose="ORGANISATION_DOCUMENT" label="Upload documents" value={added}
            onChange={(files) => { setAdded([]); if (files.length) void q.refetch(); }} />
        </div>
      )}
      <ConfirmDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} pending={remove.isPending} tone="destructive" confirmLabel="Remove document"
        onConfirm={() => removing && remove.mutate(removing)} title={`Remove ${removing?.originalName}?`} description="It will no longer be available to your organisation or the administrators." />
    </SectionCard>
  );
}

// ================================================================ Service details (CBO)
export function CboServiceDetailPage() {
  const { id = '' } = useParams();
  const can = useCan();
  const user = useCurrentUser();
  const orgId = user.organization?.id;
  const q = useQuery({ queryKey: ['organization', 'services', orgId], queryFn: () => serviceService.list({ organizationId: orgId, includeInactive: true }), enabled: !!orgId });
  const files = useQuery({ queryKey: ['files', 'SERVICE'], queryFn: () => fileService.list('SERVICE') });
  const [editing, setEditing] = useState(false);
  if (q.isLoading) return <PageSkeleton />;
  const s = q.data?.find((x) => x.id === id);
  if (q.error || !s) return <SectionCard><ErrorState error={q.error} title="Service not found" onRetry={() => void q.refetch()} /></SectionCard>;
  const a = availabilityInfo(s.availability);
  return (
    <>
      <PageHeader title={s.name} description={s.isActive ? a.label : 'Paused'}
        actions={<>
          <Button asChild variant="outline"><Link to="/cbo/services">All services</Link></Button>
          {can('SERVICES_MANAGE') && <Button onClick={() => setEditing(true)}><Pencil /> Edit service</Button>}
        </>} />
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <SectionCard title="Service">
          <div className="mb-4"><CategoryTag category={s.category} /></div>
          <DetailList columns={2} items={[
            { label: 'Description', value: s.description, wide: true },
            { label: 'Type of assistance', value: s.assistanceType },
            { label: 'Eligibility', value: s.eligibility },
            { label: 'Target beneficiaries', value: s.targetBeneficiaries.length ? s.targetBeneficiaries.join(', ') : null },
            { label: 'Places available', value: s.availableCapacity === null ? null : String(s.availableCapacity) },
            { label: 'Districts', value: s.districtsServed.length ? s.districtsServed.join(', ') : null, wide: true },
            { label: 'Subcounties', value: s.subcounties?.length ? s.subcounties.join(', ') : null, wide: true },
            { label: 'Referral requirements', value: s.referralRequirements, wide: true },
            { label: 'How to apply', value: s.applicationInstructions, wide: true },
          ]} />
        </SectionCard>
        <div className="space-y-4">
          <SectionCard title="Contact">
            <DetailList items={[{ label: 'Contact person', value: s.contactPerson }, { label: 'Phone', value: s.contactPhone }, { label: 'Email', value: s.contactEmail }]} />
          </SectionCard>
          <SectionCard title="Documents"><FileList files={files.data?.filter((f) => s.documentIds?.includes(f.id))} /></SectionCard>
          <p className="text-xs text-ink-subtle">Updated {formatDateTime(s.updatedAt)}</p>
        </div>
      </div>
      {editing && <ServiceDialog service={s} onClose={() => setEditing(false)} />}
    </>
  );
}
