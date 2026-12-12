import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import {
  AlertTriangle, ArrowRight, Building2, Globe, CheckCircle2, ClipboardList, Clock, Inbox, Loader2, Network, Power, Plus, ScrollText, Send, ShieldCheck, UserCog,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton, StatGridSkeleton, TableSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { MetricStrip } from '@/components/dashboard/Metrics';
import { DashboardTrends } from '@/components/dashboard/Trends';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableActions } from '@/components/tables/TableActions';
import { DetailList } from '@/components/common/DetailList';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { DonutChart, HBarChart, TONE_COLOR } from '@/components/charts/Charts';
import { SelectField, TextField, applyServerErrors } from '@/components/forms/fields';
import { categoryLabel } from '@/constants/categories';
import { ORG_STATUS, REPORT_STATUS, REQUEST_STATUS } from '@/constants/status';
import { ROLE_LABEL } from '@/constants/navigation';
import { AccountSettingsSections, SettingsHeader } from '@/pages/shared/WorkspacePages';
import { useCurrentUser } from '@/contexts/AuthContext';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { adminService } from '@/services/adminService';
import { AnalyticsPage } from '@/pages/shared/SharedPages';
import type { AdminDashboard, AuditLog, OrganizationType, OrganizationVerificationStatus, Role, UserAccount } from '@/types/api';
import { formatDateTime, formatNumber, formatRelative, initials } from '@/utils/format';

export const adminKeys = {
  all: ['admin'] as const,
  dashboard: ['admin', 'dashboard'] as const,
  reports: ['admin', 'reports'] as const,
  orgs: ['admin', 'organizations'] as const,
  requests: ['admin', 'support-requests'] as const,
  unresolved: ['admin', 'unresolved'] as const,
  users: ['admin', 'users'] as const,
  audit: ['admin', 'audit'] as const,
  settings: ['admin', 'settings'] as const,
};

/** "report.assigned" or "REPORT_ASSIGNED" → "Report assigned". */
export const humanizeAction = (a: string) => {
  const t = a.replace(/[._]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/organization/g, 'organisation').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// ---------------------------------------------------------------- Overview
const ENTITY_LABEL: Record<string, string> = {
  PublicReport: 'Report', Organization: 'Organisation', SupportRequest: 'Support request', Referral: 'Referral', Intervention: 'Intervention',
  User: 'User account', CaseVerification: 'Case verification', VerificationDocument: 'Verification document', Service: 'Service', PlatformSetting: 'Settings',
};

/** The platform control room: what needs a decision now, then how the platform is doing. */
export function AdminOverviewPage() {
  const user = useCurrentUser();
  const q = useQuery({ queryKey: adminKeys.dashboard, queryFn: adminService.dashboard });
  const recent = useQuery({ queryKey: [...adminKeys.reports, { recent: true }], queryFn: () => adminService.listReports({ pageSize: 6, sortBy: 'createdAt', sortOrder: 'desc' }) });
  const firstName = user.fullName.split(' ')[0];

  return (
    <>
      <PageHeader title={`Welcome back, ${firstName}`} description="Decisions waiting for you, and how support is moving across the platform."
        actions={<>
          <Button asChild variant="outline"><Link to="/admin/verification-monitoring"><ShieldCheck /> Verify organisations</Link></Button>
          <Button asChild><Link to="/admin/reports?status=SUBMITTED"><Inbox /> Review new reports</Link></Button>
        </>} />
      {q.isLoading ? <StatGridSkeleton count={4} /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : q.data && (() => {
        const s = q.data.stats;
        return (
          <div className="space-y-5">
            <section aria-labelledby="needs-action">
              <h2 id="needs-action" className="mb-2 text-xs font-semibold tracking-wide text-ink-muted uppercase">Needs your action</h2>
              <StatGrid>
                <StatCard shade="orchid" label="Reports to review" value={s.awaitingReview} icon={Inbox} tone="attention" to="/admin/reports?status=SUBMITTED" />
                <StatCard shade="purple" label="Organisations to verify" value={s.pendingOrganizations} icon={ShieldCheck} tone="attention" to="/admin/verification-monitoring" />
                <StatCard shade="violet" label="Requests without an NGO" value={s.unresolvedRequests} icon={AlertTriangle} tone="danger" to="/admin/unresolved" />
                <StatCard shade="plum" label="Escalated requests" value={s.escalatedRequests} icon={Send} tone="danger" to="/admin/escalations" />
              </StatGrid>
            </section>

            <MetricStrip title="Platform at a glance" items={[
              { label: 'Reports received', value: s.totalReports, to: '/admin/reports', icon: ClipboardList, hint: `${formatNumber(s.assignedReports)} with CBOs` },
              { label: 'Active support requests', value: s.activeRequests, to: '/admin/support-requests', icon: Network },
              { label: 'Requests resolved', value: s.resolvedRequests, to: '/admin/support-requests?status=RESOLVED', icon: CheckCircle2 },
              { label: 'Verified organisations', value: s.verifiedOrganizations, to: '/admin/organisations?status=VERIFIED', icon: Building2 },
            ]} />

            <MetricStrip title="Cases and referrals" items={[
              { label: 'Reports with CBOs', value: s.assignedReports, to: '/admin/reports?status=ASSIGNED', icon: ClipboardList },
              { label: 'Verified cases', value: s.verifiedCases, to: '/admin/reports?status=VERIFIED', icon: CheckCircle2 },
              { label: 'Referrals awaiting an answer', value: s.pendingReferrals, to: '/admin/referral-monitoring?status=PENDING', icon: Network },
              { label: 'Successful interventions', value: s.successfulInterventions, to: '/admin/referral-monitoring?status=ACCEPTED', icon: CheckCircle2 },
            ]} />

            <DashboardTrends queryKey={[...adminKeys.all, 'analytics']} load={adminService.analytics} variant="reports" analyticsPath="/admin/analytics" />

            <div className="grid gap-5 *:min-w-0 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <SectionCard title="Latest reports" flush action={<Button asChild variant="ghost" size="sm"><Link to="/admin/reports">View all <ArrowRight /></Link></Button>}>
                {recent.isLoading ? <TableSkeleton rows={4} columns={3} /> : recent.error ? <ErrorState error={recent.error} onRetry={() => void recent.refetch()} /> : recent.data?.data.length === 0 ? (
                  <EmptyState compact title="No reports yet" description="Reports the public submits appear here for you to review." />
                ) : (
                  <ul className="divide-y divide-mist-200">
                    {recent.data?.data.map((r) => (
                      <li key={r.id}>
                        <Link to={`/admin/reports/${r.id}`} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-brand-50/60 sm:px-5">
                          <CategoryTag category={r.category} short className="hidden w-28 shrink-0 sm:inline-flex" />
                          <div className="min-w-0 flex-1">
                            <p className="tabular text-sm font-semibold text-ink">{r.referenceNumber}</p>
                            <p className="truncate text-xs text-ink-muted">{r.community}, {r.district} · {formatRelative(r.createdAt)}</p>
                          </div>
                          <StatusBadge meta={REPORT_STATUS[r.status]} size="sm" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </SectionCard>
              <SectionCard title="Support requests by status">
                <DonutChart data={q.data.requestsByStatus.map((r) => ({ label: REQUEST_STATUS[r.key].label, value: r.count, color: TONE_COLOR[REQUEST_STATUS[r.key].tone] }))} centerLabel="requests" emptyMessage="No support requests yet" />
              </SectionCard>
            </div>

            <div className="grid items-start gap-5 *:min-w-0 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <div className="space-y-5">
                <OrganisationsByType rows={q.data.organizationsByTypeAndStatus} />
                <SectionCard title="Reports by need">
                  <HBarChart data={q.data.reportsByCategory.map((r) => ({ label: categoryLabel(r.key), value: r.count }))} emptyMessage="No reports yet" />
                </SectionCard>
              </div>
              <SectionCard title="Recent activity" flush action={<Button asChild variant="ghost" size="sm"><Link to="/admin/audit-logs">Audit log <ArrowRight /></Link></Button>}>
                <ActivityList items={q.data.recentActivity} />
              </SectionCard>
            </div>
          </div>
        );
      })()}
    </>
  );
}

function ActivityList({ items }: { items: AuditLog[] }) {
  if (items.length === 0) return <EmptyState compact icon={ScrollText} title="No activity yet" description="Sign-ins, reviews and verification decisions are recorded here." />;
  return (
    <ul className="divide-y divide-mist-200">
      {items.map((a) => (
        <li key={a.id} className="flex items-start gap-3 px-4 py-2.5 sm:px-5">
          {a.actor
            ? <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-brand-100 text-[10.5px] font-semibold text-brand-800">{initials(a.actor.fullName)}</span>
            : <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-mist-200 text-ink-muted"><Globe className="size-3.5" /></span>}
          <div className="min-w-0 flex-1 text-[13px]">
            <p className="text-ink"><span className="font-semibold">{a.actor?.fullName ?? 'Public'}</span> <span className="text-ink-muted">{humanizeAction(a.action).toLowerCase()}</span></p>
            <p className="text-xs text-ink-subtle">{formatRelative(a.createdAt)} · {ENTITY_LABEL[a.entityType] ?? humanizeAction(a.entityType)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- Analytics
export const AdminAnalyticsPage = () => (
  <AnalyticsPage title="Analytics" description="Platform-wide figures, computed from live records." queryKey="admin" load={adminService.analytics} scope="platform" />
);

// ---------------------------------------------------------------- Activity log
const ENTITY_TYPES = ['PublicReport', 'Organization', 'SupportRequest', 'Referral', 'Intervention', 'Service', 'User', 'PlatformSetting'];

export function AdminActivityPage() {
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const list = useListState(['entityType'] as const, { pageSize: 25 });
  const q = useQuery({
    queryKey: [...adminKeys.audit, list.page, list.filters],
    queryFn: () => adminService.auditLogs({ page: list.page, pageSize: list.pageSize, entityType: list.filters.entityType || undefined }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<AuditLog, unknown>[]>(() => [
    { header: 'When', cell: ({ row }) => <span className="tabular whitespace-nowrap text-ink-muted">{formatDateTime(row.original.createdAt)}</span> },
    { header: 'Who', cell: ({ row }) => row.original.actor ? <span><span className="font-medium text-ink">{row.original.actor.fullName}</span> <span className="text-xs text-ink-subtle">{row.original.actor.role}</span></span> : <span className="text-ink-subtle">Public / system</span> },
    { header: 'Action', cell: ({ row }) => <span className="text-ink">{humanizeAction(row.original.action)}</span> },
    { header: 'Record', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{row.original.entityType}</span> },
  ], []);
  return (
    <>
      <PageHeader title="Activity log" description="Every important action on the platform, newest first. Records cannot be edited." />
      <TableToolbar filters={[{ key: 'entityType', label: 'Records', value: list.filters.entityType, options: ENTITY_TYPES.map((t) => ({ value: t, label: t.replace(/([a-z])([A-Z])/g, '$1 $2') })), onChange: (v) => list.setFilter('entityType', v) }]} hasFilters={list.hasFilters} onClear={list.clear} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowActions={(entry) => <TableActions view={() => setSelected(entry)} label={`Actions for ${humanizeAction(entry.action)}`} />}
        empty={<EmptyState icon={ScrollText} title="No activity recorded" description={list.hasFilters ? 'Try another filter.' : undefined} />} />
      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selected ? humanizeAction(selected.action) : 'Activity details'}</DialogTitle>
            <DialogDescription>Activity log entry</DialogDescription>
          </DialogHeader>
          {selected && <DetailList columns={2} items={[
            { label: 'When', value: formatDateTime(selected.createdAt) },
            { label: 'Actor', value: selected.actor?.fullName ?? 'Public / system' },
            { label: 'Record type', value: ENTITY_LABEL[selected.entityType] ?? humanizeAction(selected.entityType) },
            { label: 'Record ID', value: selected.entityId ? <span className="wrap-anywhere">{selected.entityId}</span> : null },
          ]} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

// ---------------------------------------------------------------- Users
export function AdminUsersPage() {
  const me = useCurrentUser();
  const list = useListState(['role', 'active'] as const);
  const [creating, setCreating] = useState(false);
  const [toggle, setToggle] = useState<UserAccount | null>(null);
  const [selectedUser, setSelectedUser] = useState<UserAccount | null>(null);
  const q = useQuery({
    queryKey: [...adminKeys.users, list.page, list.search, list.filters],
    queryFn: () => adminService.listUsers({
      page: list.page, pageSize: list.pageSize, search: list.search || undefined, role: (list.filters.role || undefined) as Role | undefined,
      isActive: list.filters.active ? list.filters.active === 'true' : undefined,
    }),
    placeholderData: (prev) => prev,
  });
  const setActive = useActionMutation({
    mutationFn: (u: UserAccount) => adminService.updateUser(u.id, { isActive: !u.isActive }),
    success: (u) => (u.isActive ? `${u.fullName} can sign in again` : `${u.fullName} has been deactivated`),
    invalidate: [adminKeys.users],
    onSuccess: () => setToggle(null),
  });

  const columns = useMemo<ColumnDef<UserAccount, unknown>[]>(() => [
    { header: 'Name', cell: ({ row }) => (
      <div className="flex items-center gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{initials(row.original.fullName)}</span>
        <div className="min-w-0"><p className="font-medium text-ink">{row.original.fullName}{row.original.id === me.id && <span className="ml-1.5 text-xs text-ink-subtle">(you)</span>}</p><p className="truncate text-xs text-ink-subtle">{row.original.email}</p></div>
      </div>
    ) },
    { header: 'Role', cell: ({ row }) => <span className="text-ink-muted">{row.original.role === 'ADMIN' ? 'Administrator' : row.original.role}</span> },
    { header: 'Organisation', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => row.original.organization ? <Link to={`/admin/organisations/${row.original.organization.id}`} className="text-brand-700 hover:underline">{row.original.organization.name}</Link> : <span className="text-ink-subtle">—</span> },
    { header: 'Last sign-in', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{row.original.lastLoginAt ? formatRelative(row.original.lastLoginAt) : 'Never'}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge size="sm" meta={row.original.isActive ? { label: 'Active', tone: 'success' } : { label: 'Deactivated', tone: 'neutral' }} /> },
  ], [me.id]);

  return (
    <>
      <PageHeader title="Users" description="Everyone who can sign in to Mirembe." actions={<Button onClick={() => setCreating(true)}><Plus /> Add user</Button>} />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search name or email' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[
          { key: 'role', label: 'Roles', value: list.filters.role, options: (['ADMIN', 'CBO', 'NGO', 'REHABILITATION_CENTRE'] as Role[]).map((r) => ({ value: r, label: ROLE_LABEL[r] })), onChange: (v) => list.setFilter('role', v) },
          { key: 'active', label: 'Statuses', value: list.filters.active, options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Deactivated' }], onChange: (v) => list.setFilter('active', v) },
        ]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowActions={(user) => (
          <TableActions view={() => setSelectedUser(user)} label={`Actions for ${user.fullName}`}>
            {user.id !== me.id && (
              <DropdownMenuItem variant={user.isActive ? 'destructive' : 'default'} onSelect={() => setToggle(user)}>
                <Power /> {user.isActive ? 'Deactivate' : 'Reactivate'}
              </DropdownMenuItem>
            )}
          </TableActions>
        )}
        empty={<EmptyState icon={UserCog} title="No users found" description={list.hasFilters ? 'Try a different search or filter.' : undefined} />} />
      <Dialog open={!!selectedUser} onOpenChange={(open) => !open && setSelectedUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="wrap-anywhere">{selectedUser?.fullName ?? 'User details'}</DialogTitle>
            <DialogDescription>User account</DialogDescription>
          </DialogHeader>
          {selectedUser && <DetailList columns={2} items={[
            { label: 'Email', value: <span className="wrap-anywhere">{selectedUser.email}</span>, wide: true },
            { label: 'Role', value: ROLE_LABEL[selectedUser.role] },
            { label: 'Status', value: selectedUser.isActive ? 'Active' : 'Deactivated' },
            { label: 'Organisation', value: selectedUser.organization ? <Link className="wrap-anywhere text-brand-700 hover:underline" to={`/admin/organisations/${selectedUser.organization.id}`}>{selectedUser.organization.name}</Link> : null },
            { label: 'Last sign-in', value: selectedUser.lastLoginAt ? formatDateTime(selectedUser.lastLoginAt) : 'Never' },
          ]} />}
        </DialogContent>
      </Dialog>
      <CreateUserDialog open={creating} onOpenChange={setCreating} />
      <ConfirmDialog open={!!toggle} onOpenChange={(o) => !o && setToggle(null)} pending={setActive.isPending} tone={toggle?.isActive ? 'destructive' : 'default'}
        title={toggle?.isActive ? `Deactivate ${toggle.fullName}?` : `Reactivate ${toggle?.fullName}?`}
        description={toggle?.isActive ? 'They will be signed out and will not be able to sign in until reactivated. Their records are kept.' : 'They will be able to sign in again.'}
        confirmLabel={toggle?.isActive ? 'Deactivate' : 'Reactivate'} onConfirm={() => toggle && setActive.mutate(toggle)} />
    </>
  );
}

const userSchema = z.object({
  fullName: z.string().trim().min(2, 'Name is required').max(120),
  email: z.email('Enter a valid email address'),
  role: z.enum(['ADMIN', 'CBO', 'NGO', 'REHABILITATION_CENTRE'], 'Choose a role'),
  organizationId: z.string(),
  password: z.string().min(8, 'Use at least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number'),
}).refine((v) => v.role === 'ADMIN' || v.organizationId, { message: 'Choose the organisation', path: ['organizationId'] });
type UserValues = z.infer<typeof userSchema>;

function CreateUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const form = useForm<UserValues>({ resolver: zodResolver(userSchema), defaultValues: { fullName: '', email: '', role: undefined, organizationId: '', password: '' } });
  const role = form.watch('role');
  const orgs = useQuery({
    queryKey: [...adminKeys.orgs, 'for-user', role],
    queryFn: () => adminService.listOrganizations({ type: role as OrganizationType, pageSize: 100, sortBy: 'name', sortOrder: 'asc' }),
    enabled: open && !!role && role !== 'ADMIN',
  });
  useEffect(() => { form.setValue('organizationId', ''); }, [role, form]);
  useEffect(() => { if (!open) form.reset(); }, [open, form]);

  const create = useActionMutation({
    mutationFn: (v: UserValues) => adminService.createUser({ fullName: v.fullName, email: v.email, role: v.role, password: v.password, organizationId: v.role === 'ADMIN' ? undefined : v.organizationId }),
    success: (u) => `Account created for ${u.fullName}`,
    successDescription: 'Share the temporary password with them securely.',
    invalidate: [adminKeys.users],
    onSuccess: () => onOpenChange(false),
    onError: (err) => applyServerErrors(form, err),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !create.isPending && onOpenChange(o)}>
      <DialogContent className="rounded-xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a user</DialogTitle>
          <DialogDescription>Create an account for an administrator or a member of a registered organisation.</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form id="create-user" onSubmit={form.handleSubmit((v) => create.mutate(v))} noValidate className="space-y-4">
            <TextField control={form.control} name="fullName" label="Full name" />
            <TextField control={form.control} name="email" label="Email" type="email" />
            <SelectField control={form.control} name="role" label="Role" options={(['ADMIN', 'CBO', 'NGO', 'REHABILITATION_CENTRE'] as Role[]).map((r) => ({ value: r, label: ROLE_LABEL[r] }))} />
            {!!role && role !== 'ADMIN' && (
              <SelectField control={form.control} name="organizationId" label="Organisation" placeholder={orgs.isLoading ? 'Loading…' : 'Choose an organisation'}
                options={(orgs.data?.data ?? []).map((o) => ({ value: o.id, label: `${o.name}${o.verificationStatus !== 'VERIFIED' ? ' (not verified)' : ''}` }))} />
            )}
            <TextField control={form.control} name="password" label="Temporary password" type="text" autoComplete="off" description="8+ characters with a letter and a number." />
          </form>
        </Form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={create.isPending}>Cancel</Button>
          <Button type="submit" form="create-user" disabled={create.isPending}>{create.isPending && <Loader2 className="animate-spin" />} Create account</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- Settings
const settingsSchema = z.object({
  responseWindowHours: z.string().trim().regex(/^\d+$/, 'Enter whole hours').refine((v) => Number(v) >= 1 && Number(v) <= 720, 'Between 1 and 720 hours'),
});

export function AdminSettingsPage() {
  const q = useQuery({ queryKey: adminKeys.settings, queryFn: adminService.getSettings });
  const form = useForm<z.infer<typeof settingsSchema>>({ resolver: zodResolver(settingsSchema), defaultValues: { responseWindowHours: '' } });
  useEffect(() => { if (q.data) form.reset({ responseWindowHours: String(q.data.responseWindowHours) }); }, [q.data, form]);
  const save = useActionMutation({
    mutationFn: (v: z.infer<typeof settingsSchema>) => adminService.updateSettings({ responseWindowHours: Number(v.responseWindowHours) }),
    success: 'Settings saved',
    invalidate: [adminKeys.settings],
    onError: (err) => applyServerErrors(form, err),
  });
  return (
    <div className="space-y-4">
      <SettingsHeader platform />
      {q.isLoading ? <PageSkeleton /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : (
        <SectionCard title={<span className="flex items-center gap-2"><Clock aria-hidden="true" className="size-4 text-brand-600" /> Default referral response window</span>}
          description="Used for new support requests across Mirembe." className="border-brand-200 [&>header]:bg-brand-50/80">
          <Form {...form}>
            <form onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="max-w-xl space-y-5">
              <div className="flex items-start gap-4 rounded-xl bg-mist-50 p-4 text-sm text-ink-muted ring-1 ring-mist-200">
                <Clock className="mt-0.5 size-5 shrink-0 text-brand-600" />
                <p>When this period ends and no NGO has accepted, the request is marked <strong className="text-ink">unresolved</strong> and you are alerted. New requests use this value; CBOs can set a shorter window for urgent cases. It is never used to close a request.</p>
              </div>
              <TextField control={form.control} name="responseWindowHours" label="Response window (hours)" inputMode="numeric" className="sm:w-60" description="Between 1 and 720 hours." />
              <Button type="submit" disabled={save.isPending || !form.formState.isDirty}>{save.isPending && <Loader2 className="animate-spin" />} Save settings</Button>
            </form>
          </Form>
        </SectionCard>
      )}
      <h2 className="pt-2 text-base font-semibold text-ink">Your account</h2>
      <AccountSettingsSections />
    </div>
  );
}

const ORG_TYPE_ROWS: { type: OrganizationType; label: string; to: string }[] = [
  { type: 'CBO', label: 'Community-based organisations', to: '/admin/cbo-management' },
  { type: 'NGO', label: 'NGOs', to: '/admin/ngo-management' },
  { type: 'REHABILITATION_CENTRE', label: 'Rehabilitation centres', to: '/admin/rehabilitation-centres' },
];
const ORG_STATUS_COLUMNS: OrganizationVerificationStatus[] = ['VERIFIED', 'PENDING', 'UNDER_REVIEW', 'EXPIRED', 'UNAVAILABLE', 'REJECTED'];
/** Short column headings; the full status name is in the tooltip. */
const ORG_STATUS_SHORT: Record<OrganizationVerificationStatus, string> = {
  SUSPENDED: '#9f1239', VERIFIED: 'Verified', PENDING: 'Pending', UNDER_REVIEW: 'In review', EXPIRED: 'Expired', UNAVAILABLE: 'Unavailable', REJECTED: 'Rejected' };

/** Organisations by type and verification status, from the API's grouped counts. */
function OrganisationsByType({ rows }: { rows: AdminDashboard['organizationsByTypeAndStatus'] }) {
  const count = (t: OrganizationType, st?: OrganizationVerificationStatus) => rows.filter((r) => r.type === t && (!st || r.status === st)).reduce((n, r) => n + r.count, 0);
  return (
    <SectionCard title="Organisations by type" flush action={<Button asChild variant="ghost" size="sm"><Link to="/admin/organisations">All organisations <ArrowRight /></Link></Button>}>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col">Type</TableHead>
            <TableHead scope="col" className="text-right">Total</TableHead>
            {ORG_STATUS_COLUMNS.map((status) => <TableHead key={status} scope="col" className="text-right" title={ORG_STATUS[status].label}>{ORG_STATUS_SHORT[status]}</TableHead>)}
            <TableHead scope="col" className="w-px text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ORG_TYPE_ROWS.map((row) => (
            <TableRow key={row.type}>
              <th scope="row" className="px-4 py-3 text-left font-medium whitespace-nowrap sm:px-5"><Link to={row.to} className="text-ink hover:text-brand-700 hover:underline">{row.label}</Link></th>
              <TableCell className="tabular text-right font-semibold text-ink">{count(row.type)}</TableCell>
              {ORG_STATUS_COLUMNS.map((status) => <TableCell key={status} className="tabular text-right text-ink-muted">{count(row.type, status) || '—'}</TableCell>)}
              <TableCell className="w-px text-right"><TableActions view={row.to} label={`Actions for ${row.label}`} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </SectionCard>
  );
}
