// Pages every organisation workspace has: services, capacity, notifications and account settings.
// All data comes from the API; the server scopes each call to the signed-in user and organisation.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, BellOff, CheckCheck, Eye, EyeOff, Gauge, KeyRound, Loader2, MonitorSmartphone, Pencil, Plus, Settings, Trash2, UserRound, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Form, FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DistrictsMultiField, SelectField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import { notificationKeys } from '@/components/layout/NotificationMenu';
import { CATEGORIES } from '@/constants/categories';
import { ASSISTANCE_TYPES, AVAILABILITY, TARGET_BENEFICIARIES, availabilityInfo } from '@/constants/directory';
import { ORG_PATHS, ROLE_LABEL, isProviderRole } from '@/constants/navigation';
import { useAuth, useCurrentUser } from '@/hooks/useAuth';
import { useActionMutation } from '@/hooks/useActionMutation';
import { serviceService, type ServiceInput } from '@/services/serviceService';
import { fileService } from '@/services/cboService';
import { DocumentField, useCan } from '@/components/cbo/CboParts';
import type { StoredFile } from '@/types/cbo';
import { organizationService } from '@/services/organizationService';
import { notificationService } from '@/services/notificationService';
import { authService } from '@/services/authService';
import type { Notification, Service, ServiceAvailability, SupportCategory } from '@/types/api';
import { formatDateTime, formatRelative, pluralize } from '@/utils/format';
import { cn } from '@/lib/utils';

const servicesKey = ['organization', 'services'] as const;
const availabilityTone = { success: 'success', warning: 'waiting', info: 'info', neutral: 'neutral' } as const;

// ---------------------------------------------------------------- Service management
export function ServiceManagementPage({ startNew = false }: { startNew?: boolean }) {
  const user = useCurrentUser();
  const orgId = user.organization?.id;
  const provider = isProviderRole(user.role);
  const can = useCan();
  // CBO colleagues need the services permission; the API enforces the same rule.
  const manage = provider || can('SERVICES_MANAGE');
  const detailPath = user.role === 'CBO' ? '/cbo/services' : null;
  const q = useQuery({ queryKey: [...servicesKey, orgId], queryFn: () => serviceService.list({ organizationId: orgId, includeInactive: true }), enabled: !!orgId });
  const [editing, setEditing] = useState<Service | 'new' | null>(startNew && manage ? 'new' : null);
  const [removing, setRemoving] = useState<Service | null>(null);
  const toggle = useActionMutation({
    mutationFn: (s: Service) => serviceService.update(s.id, { isActive: !s.isActive }),
    success: (s) => (s.isActive ? `${s.name} is offered again` : `${s.name} is paused`), invalidate: [servicesKey, ['organization']],
  });
  const remove = useActionMutation({
    mutationFn: (s: Service) => serviceService.remove(s.id), success: 'Service removed', invalidate: [servicesKey, ['organization']], onSuccess: () => setRemoving(null),
  });
  return (
    <>
      <PageHeader title={provider ? 'Service management' : 'Services'}
        description={provider
          ? 'CBOs find you by the services you offer and the districts you serve. Once you are verified, active services also appear in the public directory.'
          : 'Services your organisation provides directly. Once you are verified, active services appear in the public directory.'}
        actions={manage && <Button onClick={() => setEditing('new')}><Plus /> Add service</Button>} />
      <SectionCard title="Services you offer" flush>
        {q.isLoading ? <div className="h-48 animate-pulse" /> : q.error ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : !q.data?.length ? (
          <EmptyState icon={Wrench} title="No services listed" description="Add the support you provide so the right cases reach you." action={manage && <Button variant="outline" onClick={() => setEditing('new')}><Plus /> Add service</Button>} />
        ) : (
          <ul className="divide-y divide-mist-200">
            {q.data.map((s) => {
              const a = availabilityInfo(s.availability);
              return (
                <li key={s.id} className="flex flex-wrap items-start gap-4 px-5 py-4 sm:px-6">
                  <CategoryTag category={s.category} short className="w-36 shrink-0" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
                      {detailPath ? <Link to={`${detailPath}/${s.id}`} className="hover:text-brand-700">{s.name}</Link> : s.name}
                      {s.isActive ? <StatusBadge size="sm" meta={{ label: a.label, tone: availabilityTone[a.tone] }} /> : <StatusBadge size="sm" meta={{ label: 'Paused', tone: 'neutral' }} />}
                    </p>
                    {s.description && <p className="text-sm text-ink-muted">{s.description}</p>}
                    <p className="text-xs text-ink-subtle">
                      {[s.assistanceType, s.eligibility && `Eligibility: ${s.eligibility}`, s.districtsServed.length > 0 && pluralize(s.districtsServed.length, 'district'),
                        s.availableCapacity !== null && `${s.availableCapacity} places`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {manage && <div className="flex items-center gap-1">
                    <Switch checked={s.isActive} onCheckedChange={() => toggle.mutate(s)} aria-label={s.isActive ? `Pause ${s.name}` : `Offer ${s.name}`} disabled={toggle.isPending} />
                    <Button variant="ghost" size="icon-sm" onClick={() => setEditing(s)} aria-label={`Edit ${s.name}`}><Pencil /></Button>
                    <Button variant="ghost" size="icon-sm" onClick={() => setRemoving(s)} aria-label={`Remove ${s.name}`}><Trash2 className="text-red-600" /></Button>
                  </div>}
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
      {editing && <ServiceDialog service={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} pending={remove.isPending} tone="destructive" onConfirm={() => removing && remove.mutate(removing)}
        title={`Remove ${removing?.name}?`} description="You will no longer be found for this service. To stop it temporarily, pause it instead." confirmLabel="Remove service" />
    </>
  );
}

/** /cbo/services/new: the services page with the add-service form open. */
export const NewServicePage = () => <ServiceManagementPage startNew />;

const serviceSchema = z.object({
  name: z.string().trim().min(2, 'Name the service').max(120),
  category: z.string().min(1, 'Choose a category'),
  description: z.string().trim().max(2000),
  assistanceType: z.string(),
  eligibility: z.string().trim().max(1000),
  districtsServed: z.array(z.string()),
  targetBeneficiaries: z.array(z.string()),
  availability: z.enum(['AVAILABLE', 'LIMITED', 'WAITLIST', 'UNAVAILABLE', 'FULL', 'TEMPORARILY_UNAVAILABLE', 'CLOSED']),
  availableCapacity: z.string().trim().refine((v) => v === '' || /^\d+$/.test(v), 'Enter a whole number or leave empty'),
  referralRequirements: z.string().trim().max(600),
  applicationInstructions: z.string().trim().max(600),
  subcounties: z.string().trim().max(1000),
  contactPerson: z.string().trim().max(120),
  contactPhone: z.string().trim().max(30),
  contactEmail: z.union([z.literal(''), z.email('Enter a valid email address')]),
});
type ServiceValues = z.infer<typeof serviceSchema>;

export function ServiceDialog({ service, onClose }: { service: Service | null; onClose: () => void }) {
  const user = useCurrentUser();
  const [documents, setDocuments] = useState<StoredFile[]>([]);
  const ownFiles = useQuery({ queryKey: ['files', 'SERVICE'], queryFn: () => fileService.list('SERVICE'), enabled: !!service?.documentIds?.length });
  useEffect(() => {
    if (ownFiles.data && service?.documentIds) setDocuments(ownFiles.data.filter((f) => service.documentIds!.includes(f.id)));
  }, [ownFiles.data, service]);
  const form = useForm<ServiceValues>({
    resolver: zodResolver(serviceSchema),
    defaultValues: {
      name: service?.name ?? '', category: service?.category ?? '', description: service?.description ?? '', assistanceType: service?.assistanceType ?? '',
      eligibility: service?.eligibility ?? '', districtsServed: service?.districtsServed ?? [], targetBeneficiaries: service?.targetBeneficiaries ?? [],
      availability: service?.availability ?? 'AVAILABLE', availableCapacity: service?.availableCapacity == null ? '' : String(service.availableCapacity),
      referralRequirements: service?.referralRequirements ?? '', applicationInstructions: service?.applicationInstructions ?? '',
      subcounties: (service?.subcounties ?? []).join(', '), contactPerson: service?.contactPerson ?? '', contactPhone: service?.contactPhone ?? '', contactEmail: service?.contactEmail ?? '',
    },
  });
  const save = useActionMutation({
    mutationFn: (v: ServiceValues) => {
      const body: ServiceInput = {
        name: v.name, category: v.category as SupportCategory, description: v.description || undefined, assistanceType: v.assistanceType || undefined,
        eligibility: v.eligibility || undefined, districtsServed: v.districtsServed, targetBeneficiaries: v.targetBeneficiaries, availability: v.availability as ServiceAvailability,
        availableCapacity: v.availableCapacity === '' ? null : Number(v.availableCapacity),
        referralRequirements: v.referralRequirements || undefined, applicationInstructions: v.applicationInstructions || undefined,
        subcounties: v.subcounties.split(',').map((x) => x.trim()).filter(Boolean),
        contactPerson: v.contactPerson || undefined, contactPhone: v.contactPhone || undefined, contactEmail: v.contactEmail || undefined,
        documentIds: documents.map((d) => d.id),
      };
      return service ? serviceService.update(service.id, body) : serviceService.create(body);
    },
    success: service ? 'Service updated' : 'Service added', invalidate: [servicesKey, ['organization'], ['files']], onSuccess: onClose,
    onError: (err) => applyServerErrors(form, err),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto rounded-xl sm:max-w-2xl">
        <DialogHeader><DialogTitle>{service ? 'Edit service' : 'Add a service'}</DialogTitle><DialogDescription>Describe one kind of support you provide.</DialogDescription></DialogHeader>
        <Form {...form}>
          <form id="service-form" onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField control={form.control} name="name" label="Service name" placeholder="e.g. Emergency food parcels" />
              <SelectField control={form.control} name="category" label="Category" options={CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} />
              <SelectField control={form.control} name="assistanceType" label="Type of assistance" optional options={ASSISTANCE_TYPES.map((a) => ({ value: a, label: a }))} />
              <SelectField control={form.control} name="availability" label="Availability" options={AVAILABILITY.map((a) => ({ value: a.value, label: a.label }))} />
            </div>
            <TextareaField control={form.control} name="description" label="Description" optional rows={3} maxLength={2000} />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField control={form.control} name="eligibility" label="Who is eligible" optional />
              <TextField control={form.control} name="availableCapacity" label="Places available" optional inputMode="numeric" description="Leave empty if you do not count places." />
            </div>
            <DistrictsMultiField control={form.control} name="districtsServed" label="Districts where this service is offered" optional />
            <FormField control={form.control} name="targetBeneficiaries" render={({ field }) => (
              <FormItem>
                <Label>Who it is for <span className="font-normal text-ink-subtle">(optional)</span></Label>
                <FormControl>
                  <div role="group" aria-label="Who it is for" className="flex flex-wrap gap-2">
                    {TARGET_BENEFICIARIES.map((b) => {
                      const on = (field.value as string[]).includes(b);
                      return (
                        <button key={b} type="button" aria-pressed={on} onClick={() => field.onChange(on ? (field.value as string[]).filter((x) => x !== b) : [...(field.value as string[]), b])}
                          className={cn('rounded-full px-3 py-1 text-xs font-medium ring-1 transition-colors', on ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-ink-muted ring-mist-300 hover:text-brand-800')}>
                          {b}
                        </button>
                      );
                    })}
                  </div>
                </FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <TextareaField control={form.control} name="referralRequirements" label="Referral requirements" optional rows={2} maxLength={600} />
            <TextareaField control={form.control} name="applicationInstructions" label="How to apply" optional rows={2} maxLength={600} />
            <TextField control={form.control} name="subcounties" label="Subcounties served" optional description="Separate with commas." />
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField control={form.control} name="contactPerson" label="Contact person" optional />
              <TextField control={form.control} name="contactPhone" label="Contact phone" optional inputMode="tel" />
              <TextField control={form.control} name="contactEmail" label="Contact email" optional type="email" />
            </div>
            {user.role === 'CBO' && <DocumentField purpose="SERVICE" value={documents} onChange={setDocuments} label="Service documents" />}
          </form>
        </Form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Cancel</Button>
          <Button type="submit" form="service-form" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- Capacity
const capacitySchema = z.object({
  availableCapacity: z.string().trim().regex(/^\d+$/, 'Enter a whole number'),
  availability: z.enum(['AVAILABLE', 'LIMITED', 'WAITLIST', 'UNAVAILABLE', 'FULL', 'TEMPORARILY_UNAVAILABLE', 'CLOSED']),
  operatingHours: z.string().trim().max(200),
  districtsServed: z.array(z.string()),
  acceptsPublicEnquiries: z.boolean(),
  requiresReferral: z.boolean(),
});
type CapacityValues = z.infer<typeof capacitySchema>;

export function CapacityPage() {
  const user = useCurrentUser();
  const rehab = user.role === 'REHABILITATION_CENTRE';
  const q = useQuery({ queryKey: ['organization', 'me'], queryFn: organizationService.mine });
  const [historyPage, setHistoryPage] = useState(1);
  const [historyServiceId, setHistoryServiceId] = useState('');
  const ownServices = useQuery({ queryKey: [...servicesKey, user.organization?.id], queryFn: () => serviceService.list({ organizationId: user.organization?.id, includeInactive: true }), enabled: !!user.organization });
  const history = useQuery({
    queryKey: ['organization', 'capacity-history', historyServiceId, historyPage],
    queryFn: () => historyServiceId ? serviceService.capacityHistory(historyServiceId, historyPage) : organizationService.capacityHistory(historyPage),
  });
  const form = useForm<CapacityValues>({ resolver: zodResolver(capacitySchema), defaultValues: { availableCapacity: '0', availability: 'AVAILABLE', operatingHours: '', districtsServed: [], acceptsPublicEnquiries: true, requiresReferral: false } });
  useEffect(() => {
    if (q.data) form.reset({
      availableCapacity: String(q.data.availableCapacity), availability: q.data.availability ?? 'AVAILABLE', operatingHours: q.data.operatingHours ?? '',
      districtsServed: q.data.districtsServed, acceptsPublicEnquiries: q.data.acceptsPublicEnquiries ?? true, requiresReferral: q.data.requiresReferral ?? false,
    });
  }, [q.data, form]);
  const save = useActionMutation({
    mutationFn: (v: CapacityValues) => organizationService.updateMine({
      availableCapacity: Number(v.availableCapacity), availability: v.availability, districtsServed: v.districtsServed,
      acceptsPublicEnquiries: v.acceptsPublicEnquiries, requiresReferral: v.requiresReferral, ...(v.operatingHours && { operatingHours: v.operatingHours }),
    }),
    success: 'Capacity saved', invalidate: [['organization'], ['provider'], ['cbo']], onError: (err) => applyServerErrors(form, err), onSuccess: () => setHistoryPage(1),
  });
  const capacity = Number(form.watch('availableCapacity'));
  return (
    <>
      <PageHeader title={rehab ? 'Capacity' : 'Capacity management'} description={rehab
        ? 'How many clients you can admit now. CBOs choosing where to refer someone see this, and at 0 you are not offered as available.'
        : 'How many more cases you can take on now. CBOs choosing whom to refer to see this, and at 0 you are not offered as available.'} />
      {q.isLoading ? <PageSkeleton /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : (
        <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
          <SectionCard title="Availability">
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="space-y-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <TextField control={form.control} name="availableCapacity" label={rehab ? 'Places available now' : 'Cases you can take on now'} inputMode="numeric" />
                  <SelectField control={form.control} name="availability" label="Overall availability" options={AVAILABILITY.map((a) => ({ value: a.value, label: a.label }))} />
                  <TextField control={form.control} name="operatingHours" label="Operating hours" optional placeholder="e.g. Mon–Fri, 8am–5pm" />
                </div>
                <DistrictsMultiField control={form.control} name="districtsServed" label="Districts served" description="You receive referrals for requests in these districts." />
                <div className="space-y-3 rounded-xl bg-mist-50 p-4 ring-1 ring-mist-200">
                  {([
                    ['acceptsPublicEnquiries', 'Accept enquiries from the public', 'Your public profile tells people they may contact you directly.'],
                    ['requiresReferral', 'Admission requires a referral', 'Your public profile tells people to come through a CBO or other referrer.'],
                  ] as const).map(([name, label, hint]) => (
                    <FormField key={name} control={form.control} name={name} render={({ field }) => (
                      <FormItem className="flex items-start justify-between gap-4">
                        <div><Label htmlFor={name}>{label}</Label><p className="text-xs text-ink-subtle">{hint}</p></div>
                        <FormControl><Switch id={name} checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                      </FormItem>
                    )} />
                  ))}
                </div>
                <div className="flex justify-end"><Button type="submit" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Report capacity</Button></div>
              </form>
            </Form>
          </SectionCard>
          <SectionCard title="What CBOs see">
            <div className="flex items-center gap-3">
              <span className={cn('grid size-12 place-items-center rounded-xl', capacity > 0 ? 'bg-brand-50 text-brand-700' : 'bg-red-50 text-red-700')}><Gauge className="size-6" /></span>
              <div>
                <p className="tabular text-2xl font-bold text-ink">{Number.isFinite(capacity) ? capacity : '—'}</p>
                <p className="text-sm text-ink-muted">{capacity > 0 ? 'Shown as available for new referrals' : 'Not offered as available'}</p>
              </div>
            </div>
            <p className="mt-4 text-xs text-ink-subtle">Per-service places are set on each service. CBOs see when a capacity report is over seven days old.</p>
          </SectionCard>
        </div>
      )}
      <SectionCard title="Capacity report history">
        <label className="mb-3 flex flex-wrap items-center gap-2 text-sm font-medium">
          Show reports for
          <select className="rounded-lg border border-mist-300 bg-white px-3 py-2" value={historyServiceId}
            onChange={(event) => { setHistoryServiceId(event.target.value); setHistoryPage(1); }}>
            <option value="">Entire organisation</option>
            {ownServices.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        {history.isPending ? <p role="status">Loading reports…</p> : history.error ? <ErrorState error={history.error} onRetry={() => void history.refetch()} /> :
          !history.data.data.length ? <p className="text-sm text-ink-muted">No capacity reports yet.</p> :
            <>
              <ul className="divide-y divide-mist-200">{history.data.data.map((entry) => <li key={entry.id} className="py-3 text-sm">
                <p className="font-medium">{entry.metadata.current.availableCapacity === null ? 'Capacity unspecified' : `${entry.metadata.current.availableCapacity} places`} · {entry.metadata.current.availability.toLowerCase().replaceAll('_', ' ')}</p>
                <p className="text-ink-muted">{entry.actor?.fullName ?? 'Former user'} · {formatDateTime(entry.createdAt)}</p>
              </li>)}</ul>
              <nav className="mt-3 flex gap-2" aria-label="Capacity report pages">
                <Button size="sm" variant="outline" disabled={historyPage <= 1} onClick={() => setHistoryPage(historyPage - 1)}>Previous</Button>
                <Button size="sm" variant="outline" disabled={historyPage >= history.data.meta.totalPages} onClick={() => setHistoryPage(historyPage + 1)}>Next</Button>
              </nav>
            </>}
      </SectionCard>
    </>
  );
}

// ---------------------------------------------------------------- Notifications
export function NotificationsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const q = useQuery({
    queryKey: [...notificationKeys.all, 'history', page, unreadOnly],
    queryFn: () => notificationService.list({ page, pageSize: 20, unreadOnly }),
    placeholderData: (prev) => prev,
  });
  const markAll = useActionMutation({ mutationFn: notificationService.markAllRead, success: 'All notifications marked as read', invalidate: [notificationKeys.all] });
  const markOne = useActionMutation({ mutationFn: (id: string) => notificationService.markRead(id), success: 'Marked as read', invalidate: [notificationKeys.all] });
  const unread = q.data?.meta.unread ?? 0;

  async function open(n: Notification) {
    if (!n.readAt) {
      try {
        await notificationService.markRead(n.id);
        void qc.invalidateQueries({ queryKey: notificationKeys.all });
      } catch { /* opening the link still works; the item stays unread */ }
    }
    if (n.link) navigate(n.link);
  }

  return (
    <>
      <PageHeader title="Notifications" description={unread ? `${unread} unread` : 'You are all caught up.'}
        actions={<Button variant="outline" onClick={() => markAll.mutate()} disabled={!unread || markAll.isPending}>{markAll.isPending ? <Loader2 className="animate-spin" /> : <CheckCheck />} Mark all read</Button>} />
      <div role="radiogroup" aria-label="Show" className="mb-4 flex gap-2">
        {([[false, 'All'], [true, 'Unread']] as const).map(([value, label]) => (
          <button key={label} type="button" role="radio" aria-checked={unreadOnly === value} onClick={() => { setUnreadOnly(value); setPage(1); }}
            className={cn('rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition-colors', unreadOnly === value ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-ink-muted ring-mist-300 hover:text-brand-800')}>
            {label}
          </button>
        ))}
      </div>
      <SectionCard flush>
        {q.isLoading ? <div className="h-64 animate-pulse" /> : q.error ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : !q.data?.data.length ? (
          <EmptyState icon={unreadOnly ? CheckCheck : BellOff} title={unreadOnly ? 'No unread notifications' : 'No notifications yet'} description="Updates on reports, referrals, verification and support appear here." />
        ) : (
          <ul className="divide-y divide-mist-200">
            {q.data.data.map((n) => (
              <li key={n.id} className={cn('flex items-start gap-3 px-5 py-4 sm:px-6', !n.readAt && 'bg-brand-50/40')}>
                <span aria-hidden className={cn('mt-2 size-2 shrink-0 rounded-full', n.readAt ? 'bg-mist-300' : 'bg-brand-500')} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{n.title}{!n.readAt && <span className="sr-only"> (unread)</span>}</p>
                  <p className="mt-0.5 text-sm text-ink-muted">{n.message}</p>
                  <p className="mt-1 text-xs text-ink-subtle" title={formatDateTime(n.createdAt)}>{formatRelative(n.createdAt)}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  {n.link && <Button variant="outline" size="sm" onClick={() => void open(n)}>Open</Button>}
                  {!n.readAt && <Button variant="ghost" size="sm" onClick={() => markOne.mutate(n.id)} disabled={markOne.isPending}>Mark read</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      {q.data && q.data.meta.totalPages > 1 && (
        <nav aria-label="Pagination" className="mt-4 flex items-center justify-between text-sm text-ink-muted">
          <span>Page {q.data.meta.page} of {q.data.meta.totalPages}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button variant="outline" size="sm" disabled={page >= q.data.meta.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </nav>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Account settings
const accountSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(120),
  phone: z.string().trim().max(40),
});
const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password'),
  newPassword: z.string().min(8, 'At least 8 characters').max(128).regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a number'),
  confirm: z.string(),
}).refine((v) => v.newPassword === v.confirm, { message: 'The passwords do not match', path: ['confirm'] });

export function SettingsHeader({ platform = false }: { platform?: boolean }) {
  const user = useCurrentUser();
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-linear-to-br from-brand-600 via-brand-700 to-brand-900 px-4 py-5 text-white shadow-card sm:px-6 sm:py-6">
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/15 sm:size-12"><Settings aria-hidden="true" className="size-5" /></span>
        <div>
          <h1 className="text-2xl leading-tight font-bold tracking-tight text-white sm:text-[28px]">Settings</h1>
          <p className="mt-1.5 text-sm text-brand-100">{platform ? 'Manage platform defaults and your account.' : 'Manage your account details, password, and sign-in sessions.'}</p>
        </div>
      </div>
      {user.role !== 'ADMIN' && (
        <Button asChild variant="on-dark" size="sm"><Link to={ORG_PATHS[user.role].profile}>Organisation profile <ArrowRight /></Link></Button>
      )}
    </header>
  );
}

/** Shared account and security controls for each workspace. */
export function AccountSettingsSections() {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const { logoutAll, reload } = useAuth();
  const [showPasswords, setShowPasswords] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const account = useForm<z.infer<typeof accountSchema>>({ resolver: zodResolver(accountSchema), defaultValues: { fullName: user.fullName, phone: user.phone ?? '' } });
  const pw = useForm<z.infer<typeof passwordSchema>>({ resolver: zodResolver(passwordSchema), defaultValues: { currentPassword: '', newPassword: '', confirm: '' } });
  const saveAccount = useActionMutation({
    mutationFn: (v: z.infer<typeof accountSchema>) => authService.updateMe({ fullName: v.fullName, ...(v.phone !== (user.phone ?? '') && { phone: v.phone }) }),
    success: 'Account details saved',
    onSuccess: (u) => { account.reset({ fullName: u.fullName, phone: u.phone ?? '' }); void reload(); },
    onError: (err) => applyServerErrors(account, err),
  });
  const changePassword = useActionMutation({
    mutationFn: (v: z.infer<typeof passwordSchema>) => authService.changePassword(v.currentPassword, v.newPassword),
    success: 'Password changed', successDescription: 'You have been signed out on every other device.',
    onSuccess: () => { pw.reset(); setShowPasswords(false); },
    onError: (err) => applyServerErrors(pw, err),
  });
  const endSessions = useActionMutation({
    mutationFn: logoutAll,
    success: 'Signed out on all devices',
    onSuccess: () => navigate('/login', { replace: true }),
  });
  const passwordType = showPasswords ? 'text' : 'password';

  return (
    <div className="@container">
      <div className="grid items-start gap-4 *:min-w-0 @min-[44rem]:grid-cols-2">
        <div className="space-y-4">
          <SectionCard title={<span className="flex items-center gap-2"><UserRound aria-hidden="true" className="size-4 text-brand-600" /> Account details</span>}
            className="border-brand-200 [&>header]:bg-brand-50/80" bodyClassName="space-y-4">
            <dl className="grid gap-2.5 rounded-xl bg-mist-100/70 px-3.5 py-3 text-sm">
              <div><dt className="text-xs text-ink-muted">Sign-in email</dt><dd className="wrap-anywhere font-semibold text-ink">{user.email}</dd></div>
              <div>
                <dt className="text-xs text-ink-muted">Workspace</dt>
                <dd className="wrap-anywhere text-ink">{ROLE_LABEL[user.role]}{user.organization && <> · {user.organization.name}</>}</dd>
              </div>
            </dl>
            <Form {...account}>
              <form onSubmit={account.handleSubmit((v) => saveAccount.mutate(v))} noValidate className="space-y-4">
                <TextField control={account.control} name="fullName" label="Full name" autoComplete="name" />
                <TextField control={account.control} name="phone" label="Phone" type="tel" optional autoComplete="tel" />
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-mist-200 pt-3">
                  <span role="status" className="text-xs text-ink-muted">{account.formState.isDirty ? 'Unsaved changes' : ''}</span>
                  <Button type="submit" disabled={saveAccount.isPending || !account.formState.isDirty}>{saveAccount.isPending && <Loader2 className="motion-safe:animate-spin" />} Save details</Button>
                </div>
              </form>
            </Form>
          </SectionCard>

          <SectionCard title={<span className="flex items-center gap-2"><MonitorSmartphone aria-hidden="true" className="size-4 text-brand-600" /> Sign-in sessions</span>}
            className="border-brand-200 [&>header]:bg-brand-50/80">
            <p className="text-sm text-ink-muted">End all active sessions, including the one in this browser.</p>
            <Button variant="destructive-outline" size="sm" className="mt-3" onClick={() => setConfirmSignOut(true)}>Sign out of all devices</Button>
          </SectionCard>
        </div>

        <SectionCard title={<span className="flex items-center gap-2"><KeyRound aria-hidden="true" className="size-4 text-brand-600" /> Change password</span>}
          description="Changing your password signs out your other devices." className="border-brand-200 [&>header]:bg-brand-50/80">
          <Form {...pw}>
            <form onSubmit={pw.handleSubmit((v) => changePassword.mutate(v))} noValidate className="space-y-4">
              <TextField control={pw.control} name="currentPassword" label="Current password" type={passwordType} autoComplete="current-password" />
              <TextField control={pw.control} name="newPassword" label="New password" type={passwordType} autoComplete="new-password" description="Use at least 8 characters, including a letter and a number." />
              <TextField control={pw.control} name="confirm" label="Confirm new password" type={passwordType} autoComplete="new-password" />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-mist-200 pt-3">
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowPasswords((visible) => !visible)}>
                  {showPasswords ? <EyeOff /> : <Eye />} {showPasswords ? 'Hide passwords' : 'Show passwords'}
                </Button>
                <Button type="submit" disabled={changePassword.isPending || !pw.formState.isDirty}>
                  {changePassword.isPending && <Loader2 className="motion-safe:animate-spin" />} Update password
                </Button>
              </div>
            </form>
          </Form>
        </SectionCard>
      </div>
      <ConfirmDialog open={confirmSignOut} onOpenChange={setConfirmSignOut} pending={endSessions.isPending} tone="destructive"
        title="Sign out of all devices?" description="Every browser where you are signed in, including this one, will need to sign in again."
        confirmLabel="Sign out everywhere" onConfirm={() => endSessions.mutate()} />
    </div>
  );
}

/** /admin/profile — the signed-in administrator's own account. */
export function MyProfilePage() {
  return (
    <>
      <PageHeader title="My profile" description="Your name, contact details and password." />
      <AccountSettingsSections />
    </>
  );
}

export function AccountSettingsPage() {
  return (
    <div className="space-y-4">
      <SettingsHeader />
      <AccountSettingsSections />
    </div>
  );
}
