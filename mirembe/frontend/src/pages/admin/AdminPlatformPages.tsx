import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import {
  AlertTriangle, ArrowRight, Building2, CheckCircle2, ClipboardList, Clock, Inbox, Loader2, Network, Plus, ScrollText, Send, ShieldCheck, UserCog,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton, StatGridSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatCard } from '@/components/dashboard/StatCard';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { DonutChart, HBarChart, TONE_COLOR } from '@/components/charts/Charts';
import { SelectField, TextField, applyServerErrors } from '@/components/forms/fields';
import { categoryLabel } from '@/constants/categories';
import { ORG_STATUS, REPORT_STATUS, REQUEST_STATUS } from '@/constants/status';
import { ROLE_LABEL } from '@/constants/navigation';
import { AccountSettingsSections } from '@/pages/shared/WorkspacePages';
import { useCurrentUser } from '@/contexts/AuthContext';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { adminService } from '@/services/adminService';
import { AnalyticsPage } from '@/pages/shared/SharedPages';
import type { AdminDashboard, AuditLog, OrganizationType, OrganizationVerificationStatus, Role, UserAccount } from '@/types/api';
import { formatDateTime, formatRelative, initials } from '@/utils/format';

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
  const t = a.replace(/[._]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// ---------------------------------------------------------------- Overview
export function AdminOverviewPage() {
  const user = useCurrentUser();
  const q = useQuery({ queryKey: adminKeys.dashboard, queryFn: adminService.dashboard });
  const recent = useQuery({ queryKey: [...adminKeys.reports, { recent: true }], queryFn: () => adminService.listReports({ pageSize: 6, sortBy: 'createdAt', sortOrder: 'desc' }) });
  const firstName = user.fullName.split(' ')[0];

  return (
    <>
      <PageHeader eyebrow="Administrator" title={`Welcome back, ${firstName}`} description="What needs your attention across the platform today."
        actions={<Button asChild><Link to="/admin/reports?status=SUBMITTED"><Inbox /> Review new reports</Link></Button>} />
      {q.isLoading ? <StatGridSkeleton count={8} /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : q.data && (() => {
        const s = q.data.stats;
        return (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
              <StatCard label="Reports awaiting review" value={s.awaitingReview} icon={Inbox} tone="ember" to="/admin/reports?status=SUBMITTED" hint={`${s.totalReports} reports in total`} />
              <StatCard label="Unresolved requests" value={s.unresolvedRequests} icon={AlertTriangle} tone="danger" to="/admin/unresolved" />
              <StatCard label="Organisations to verify" value={s.pendingOrganizations} icon={ShieldCheck} tone="ember" to="/admin/verification-monitoring" hint={`${s.verifiedOrganizations} verified`} />
              <StatCard label="Active support requests" value={s.activeRequests} icon={Network} to="/admin/support-requests" />
              <StatCard label="Reports with CBOs" value={s.assignedReports} icon={ClipboardList} tone="neutral" to="/admin/reports?status=ASSIGNED" />
              <StatCard label="Escalated requests" value={s.escalatedRequests} icon={Send} tone="danger" to="/admin/escalations" />
              <StatCard label="Resolved requests" value={s.resolvedRequests} icon={CheckCircle2} to="/admin/support-requests?status=RESOLVED" />
              <StatCard label="Verified organisations" value={s.verifiedOrganizations} icon={Building2} tone="neutral" to="/admin/organisations?status=VERIFIED" />
            </div>

            <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
              <SectionCard title="Latest reports" flush action={<Button asChild variant="ghost" size="sm"><Link to="/admin/reports">View all <ArrowRight /></Link></Button>}>
                {recent.isLoading ? <div className="h-60 animate-pulse" /> : recent.error ? <ErrorState error={recent.error} onRetry={() => void recent.refetch()} /> : recent.data?.data.length === 0 ? (
                  <EmptyState compact title="No reports yet" description="Reports submitted by the public appear here." />
                ) : (
                  <ul className="divide-y divide-cream-200">
                    {recent.data?.data.map((r) => (
                      <li key={r.id}>
                        <Link to={`/admin/reports/${r.id}`} className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-forest-50/50 sm:px-6">
                          <CategoryTag category={r.category} short className="w-32 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="tabular text-sm font-semibold text-forest-900">{r.referenceNumber}</p>
                            <p className="truncate text-xs text-ink-subtle">{r.community}, {r.district} · {formatRelative(r.createdAt)}</p>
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

            <OrganisationsByType rows={q.data.organizationsByTypeAndStatus} />

            <div className="grid gap-6 xl:grid-cols-2">
              <SectionCard title="Reports by category">
                <HBarChart data={q.data.reportsByCategory.map((r) => ({ label: categoryLabel(r.key), value: r.count }))} emptyMessage="No reports yet" />
              </SectionCard>
              <SectionCard title="Recent activity" flush action={<Button asChild variant="ghost" size="sm"><Link to="/admin/audit-logs">Audit logs <ArrowRight /></Link></Button>}>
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
  if (items.length === 0) return <EmptyState compact icon={ScrollText} title="No activity yet" />;
  return (
    <ul className="divide-y divide-cream-200">
      {items.map((a) => (
        <li key={a.id} className="flex items-start gap-3 px-5 py-3 sm:px-6">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-cream-200 text-[11px] font-semibold text-ink-muted">{a.actor ? initials(a.actor.fullName) : '·'}</span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="text-forest-900"><span className="font-semibold">{a.actor?.fullName ?? 'Public / system'}</span> <span className="text-ink-muted">· {humanizeAction(a.action)}</span></p>
            <p className="text-xs text-ink-subtle">{formatRelative(a.createdAt)} · {a.entityType}</p>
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
  const list = useListState(['entityType'] as const, { pageSize: 25 });
  const q = useQuery({
    queryKey: [...adminKeys.audit, list.page, list.filters],
    queryFn: () => adminService.auditLogs({ page: list.page, pageSize: list.pageSize, entityType: list.filters.entityType || undefined }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<AuditLog, unknown>[]>(() => [
    { header: 'When', cell: ({ row }) => <span className="tabular whitespace-nowrap text-ink-muted">{formatDateTime(row.original.createdAt)}</span> },
    { header: 'Who', cell: ({ row }) => row.original.actor ? <span><span className="font-medium text-forest-900">{row.original.actor.fullName}</span> <span className="text-xs text-ink-subtle">{row.original.actor.role}</span></span> : <span className="text-ink-subtle">Public / system</span> },
    { header: 'Action', cell: ({ row }) => <span className="text-forest-900">{humanizeAction(row.original.action)}</span> },
    { header: 'Record', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{row.original.entityType}</span> },
  ], []);
  return (
    <>
      <PageHeader title="Activity log" description="Every important action on the platform, newest first. Records cannot be edited." />
      <TableToolbar filters={[{ key: 'entityType', label: 'Records', value: list.filters.entityType, options: ENTITY_TYPES.map((t) => ({ value: t, label: t.replace(/([a-z])([A-Z])/g, '$1 $2') })), onChange: (v) => list.setFilter('entityType', v) }]} hasFilters={list.hasFilters} onClear={list.clear} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        empty={<EmptyState icon={ScrollText} title="No activity recorded" description={list.hasFilters ? 'Try another filter.' : undefined} />} />
    </>
  );
}

// ---------------------------------------------------------------- Users
export function AdminUsersPage() {
  const me = useCurrentUser();
  const list = useListState(['role', 'active'] as const);
  const [creating, setCreating] = useState(false);
  const [toggle, setToggle] = useState<UserAccount | null>(null);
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
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-forest-50 text-xs font-semibold text-forest-700">{initials(row.original.fullName)}</span>
        <div className="min-w-0"><p className="font-medium text-forest-900">{row.original.fullName}{row.original.id === me.id && <span className="ml-1.5 text-xs text-ink-subtle">(you)</span>}</p><p className="truncate text-xs text-ink-subtle">{row.original.email}</p></div>
      </div>
    ) },
    { header: 'Role', cell: ({ row }) => <span className="text-ink-muted">{row.original.role === 'ADMIN' ? 'Administrator' : row.original.role}</span> },
    { header: 'Organisation', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => row.original.organization ? <Link to={`/admin/organisations/${row.original.organization.id}`} className="text-forest-700 hover:underline">{row.original.organization.name}</Link> : <span className="text-ink-subtle">—</span> },
    { header: 'Last sign-in', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{row.original.lastLoginAt ? formatRelative(row.original.lastLoginAt) : 'Never'}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge size="sm" meta={row.original.isActive ? { label: 'Active', tone: 'success' } : { label: 'Deactivated', tone: 'neutral' }} /> },
    { id: 'actions', header: '', meta: { className: 'text-right' }, cell: ({ row }) => row.original.id === me.id ? null : (
      <Button size="xs" variant={row.original.isActive ? 'destructive-outline' : 'outline'} onClick={() => setToggle(row.original)}>{row.original.isActive ? 'Deactivate' : 'Reactivate'}</Button>
    ) },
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
        empty={<EmptyState icon={UserCog} title="No users found" description={list.hasFilters ? 'Try a different search or filter.' : undefined} />} />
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
      <DialogContent className="rounded-2xl sm:max-w-lg">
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
    <>
      <PageHeader title="Settings" description="Platform rules that apply to every organisation, and your own account." />
      {q.isLoading ? <PageSkeleton /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : (
        <SectionCard title="NGO response window" description="How long NGOs have to answer a referral before the request is flagged.">
          <Form {...form}>
            <form onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="max-w-xl space-y-5">
              <div className="flex items-start gap-4 rounded-xl bg-cream-50 p-4 text-sm text-ink-muted ring-1 ring-cream-200">
                <Clock className="mt-0.5 size-5 shrink-0 text-forest-600" />
                <p>When this period ends and no NGO has accepted, the request is marked <strong className="text-forest-900">unresolved</strong> and you are alerted. New requests use this value; CBOs can set a shorter window for urgent cases. It is never used to close a request.</p>
              </div>
              <TextField control={form.control} name="responseWindowHours" label="Response window (hours)" inputMode="numeric" className="sm:w-60" description="Between 1 and 720 hours." />
              <Button type="submit" disabled={save.isPending || !form.formState.isDirty}>{save.isPending && <Loader2 className="animate-spin" />} Save settings</Button>
            </form>
          </Form>
        </SectionCard>
      )}
      <h2 className="mt-10 mb-4 text-lg font-semibold text-forest-900">Your account</h2>
      <AccountSettingsSections />
    </>
  );
}

const ORG_TYPE_ROWS: { type: OrganizationType; label: string; to: string }[] = [
  { type: 'CBO', label: 'Community-based organisations', to: '/admin/cbo-management' },
  { type: 'NGO', label: 'NGOs', to: '/admin/ngo-management' },
  { type: 'REHABILITATION_CENTRE', label: 'Rehabilitation centres', to: '/admin/rehabilitation-centres' },
];
const ORG_STATUS_COLUMNS: OrganizationVerificationStatus[] = ['VERIFIED', 'PENDING', 'UNDER_REVIEW', 'EXPIRED', 'UNAVAILABLE', 'REJECTED'];

/** Organisations by type and verification status, from the API's grouped counts. */
function OrganisationsByType({ rows }: { rows: AdminDashboard['organizationsByTypeAndStatus'] }) {
  const count = (t: OrganizationType, st?: OrganizationVerificationStatus) => rows.filter((r) => r.type === t && (!st || r.status === st)).reduce((n, r) => n + r.count, 0);
  return (
    <SectionCard title="Organisations by type" flush action={<Button asChild variant="ghost" size="sm"><Link to="/admin/organisations">All organisations <ArrowRight /></Link></Button>}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-cream-200 text-left text-xs text-ink-subtle">
              <th scope="col" className="px-5 py-2.5 font-medium sm:px-6">Type</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Total</th>
              {ORG_STATUS_COLUMNS.map((st) => <th key={st} scope="col" className="px-3 py-2.5 text-right font-medium whitespace-nowrap">{ORG_STATUS[st].label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-cream-200">
            {ORG_TYPE_ROWS.map((r) => (
              <tr key={r.type}>
                <th scope="row" className="px-5 py-3 text-left font-medium sm:px-6"><Link to={r.to} className="text-forest-900 hover:underline">{r.label}</Link></th>
                <td className="tabular px-3 py-3 text-right font-semibold text-forest-900">{count(r.type)}</td>
                {ORG_STATUS_COLUMNS.map((st) => <td key={st} className="tabular px-3 py-3 text-right text-ink-muted">{count(r.type, st) || '—'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
