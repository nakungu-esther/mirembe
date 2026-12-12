// Rehabilitation centres: counsellor management, counselling services (cases), sessions and
// confidential notes. Every call is scoped to the signed-in centre by the server. Note bodies are
// fetched only when someone opens them, and each opening is recorded in the audit log.
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { CalendarClock, CalendarPlus, Eye, Loader2, Lock, Pencil, Plus, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Form, FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DetailList } from '@/components/common/DetailList';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { SelectField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import { AVAILABILITY, availabilityInfo } from '@/constants/directory';
import { COUNSELLING_TYPES, CREDENTIAL_STATUS, DELIVERY_MODES, SESSION_STATUS, counsellingTypeLabel, deliveryModeLabel } from '@/constants/counselling';
import { INTERVENTION_STATUS, URGENCY } from '@/constants/status';
import { COUNSELLING_PATHS } from '@/constants/navigation';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { counsellingKeys, counsellingService } from '@/services/counsellingService';
import { cn } from '@/lib/utils';
import { formatDate, formatDateTime, formatRelative, pluralize } from '@/utils/format';
import type { ServiceAvailability } from '@/types/api';
import type {
  CounsellingCaseListItem, CounsellingSession, CounsellingSessionStatus, CounsellingType, Counsellor, DeliveryMode, ScheduledSession,
} from '@/types/counselling';

// ---------------------------------------------------------------- Counsellors

const counsellorSchema = z.object({
  fullName: z.string().trim().min(3, 'Enter the counsellor’s full name').max(120),
  email: z.union([z.literal(''), z.email('Enter a valid email address')]),
  phone: z.string().trim().max(30).refine((v) => v === '' || /^[+\d][\d\s()-]{5,}$/.test(v), 'Enter a valid phone number'),
  qualifications: z.string().trim().min(3, 'List the counsellor’s qualifications').max(1000),
  specialisations: z.array(z.string()).min(1, 'Choose at least one specialisation'),
  deliveryModes: z.array(z.string()).min(1, 'Choose in person, remote or both'),
  availability: z.enum(['AVAILABLE', 'LIMITED', 'WAITLIST', 'UNAVAILABLE', 'FULL', 'TEMPORARILY_UNAVAILABLE', 'CLOSED']),
  availabilityNote: z.string().trim().max(200),
  registrationBody: z.string().trim().max(160),
  registrationNumber: z.string().trim().max(80),
}).refine((v) => Boolean(v.registrationBody) === Boolean(v.registrationNumber), {
  message: 'Give both the registration body and the registration number, or neither', path: ['registrationNumber'],
});
type CounsellorValues = z.infer<typeof counsellorSchema>;

/** /rehabilitation/counsellors — the centre's own counsellors and their professional registrations. */
export function CounsellorsPage() {
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState<Counsellor | 'new' | null>(null);
  const q = useQuery({ queryKey: counsellingKeys.counsellors(showInactive), queryFn: () => counsellingService.counsellors.list({ includeInactive: showInactive }) });
  const toggle = useActionMutation({
    mutationFn: (c: Counsellor) => counsellingService.counsellors.update(c.id, { isActive: !c.isActive }),
    success: (c) => (c.isActive ? 'Counsellor reactivated' : 'Counsellor deactivated'), invalidate: [counsellingKeys.all, ['provider']],
  });
  return (
    <>
      <PageHeader title="Counsellor management" description="Your own counsellors and external professionals. Adding a registration number does not make a credential verified: a Mirembe administrator checks it with the issuing body."
        actions={<Button onClick={() => setEditing('new')}><UserPlus /> Add counsellor</Button>} />
      <label className="mb-4 flex w-fit items-center gap-2 text-sm text-ink-muted">
        <Checkbox checked={showInactive} onCheckedChange={(v) => setShowInactive(v === true)} /> Show deactivated counsellors
      </label>
      {q.isLoading ? <PageSkeleton /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : q.data?.length === 0 ? (
        <SectionCard><EmptyState icon={Users} title="No counsellors yet" description="Add the counsellors who work with people referred to your centre." action={<Button onClick={() => setEditing('new')}><Plus /> Add counsellor</Button>} /></SectionCard>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {q.data?.map((c) => (
            <SectionCard key={c.id} className={cn(!c.isActive && 'opacity-70')}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-semibold text-ink">{c.fullName}{!c.isActive && <span className="ml-2 text-xs font-normal text-ink-muted">Deactivated</span>}</h3>
                  <p className="text-sm text-ink-muted">{c.specialisations.map(counsellingTypeLabel).join(', ')}</p>
                </div>
                <StatusBadge meta={CREDENTIAL_STATUS[c.credentialStatus]} size="sm" />
              </div>
              <DetailList className="mt-4" items={[
                { label: 'Qualifications', value: c.qualifications },
                { label: 'Delivery', value: c.deliveryModes.map(deliveryModeLabel).join(', ') },
                { label: 'Availability', value: `${availabilityInfo(c.availability).label}${c.availabilityNote ? ` · ${c.availabilityNote}` : ''}` },
                { label: 'Registration', value: c.registrationBody ? `${c.registrationBody} · ${c.registrationNumber}` : 'None given' },
                ...(c.credentialStatus === 'REJECTED' && c.credentialReviewNote ? [{ label: 'Review note', value: c.credentialReviewNote }] : []),
                { label: 'Open cases', value: String(c.activeCases ?? 0) },
              ]} />
              <div className="mt-4 flex flex-wrap gap-2 border-t border-mist-200 pt-3">
                <Button variant="outline" size="sm" onClick={() => setEditing(c)}><Pencil /> Edit</Button>
                <Button variant="ghost" size="sm" disabled={toggle.isPending} onClick={() => toggle.mutate(c)}>{c.isActive ? 'Deactivate' : 'Reactivate'}</Button>
              </div>
            </SectionCard>
          ))}
        </div>
      )}
      {editing && <CounsellorDialog counsellor={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function CounsellorDialog({ counsellor, onClose }: { counsellor: Counsellor | null; onClose: () => void }) {
  const form = useForm<CounsellorValues>({
    resolver: zodResolver(counsellorSchema),
    defaultValues: {
      fullName: counsellor?.fullName ?? '', email: counsellor?.email ?? '', phone: counsellor?.phone ?? '', qualifications: counsellor?.qualifications ?? '',
      specialisations: counsellor?.specialisations ?? [], deliveryModes: counsellor?.deliveryModes ?? ['IN_PERSON'], availability: counsellor?.availability ?? 'AVAILABLE',
      availabilityNote: counsellor?.availabilityNote ?? '', registrationBody: counsellor?.registrationBody ?? '', registrationNumber: counsellor?.registrationNumber ?? '',
    },
  });
  const save = useActionMutation({
    mutationFn: (v: CounsellorValues) => {
      const base = {
        fullName: v.fullName, qualifications: v.qualifications, specialisations: v.specialisations as CounsellingType[], deliveryModes: v.deliveryModes as DeliveryMode[],
        availability: v.availability as ServiceAvailability,
      };
      return counsellor
        ? counsellingService.counsellors.update(counsellor.id, {
          ...base, email: v.email || null, phone: v.phone || null, availabilityNote: v.availabilityNote || null,
          registrationBody: v.registrationBody || null, registrationNumber: v.registrationNumber || null,
        })
        : counsellingService.counsellors.create({
          ...base, email: v.email || undefined, phone: v.phone || undefined, availabilityNote: v.availabilityNote || undefined,
          registrationBody: v.registrationBody || undefined, registrationNumber: v.registrationNumber || undefined,
        });
    },
    success: counsellor ? 'Counsellor updated' : 'Counsellor added', invalidate: [counsellingKeys.all, ['provider']], onSuccess: onClose,
    onError: (err) => applyServerErrors(form, err),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto rounded-xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{counsellor ? 'Edit counsellor' : 'Add a counsellor'}</DialogTitle>
          <DialogDescription>Changing the registration details sends the credential back for an administrator to check.</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form id="counsellor-form" onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField control={form.control} name="fullName" label="Full name" />
              <SelectField control={form.control} name="availability" label="Availability" options={AVAILABILITY.map((a) => ({ value: a.value, label: a.label }))} />
              <TextField control={form.control} name="email" label="Email" optional type="email" />
              <TextField control={form.control} name="phone" label="Phone" optional type="tel" />
            </div>
            <TextareaField control={form.control} name="qualifications" label="Qualifications" rows={2} maxLength={1000} />
            <ChipField control={form.control} name="specialisations" label="Specialisations" options={COUNSELLING_TYPES} />
            <ChipField control={form.control} name="deliveryModes" label="Delivery" options={DELIVERY_MODES} />
            <TextField control={form.control} name="availabilityNote" label="When available" optional placeholder="e.g. Mon–Wed mornings" />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField control={form.control} name="registrationBody" label="Professional registration body" optional placeholder="e.g. Uganda Counselling Association" />
              <TextField control={form.control} name="registrationNumber" label="Registration number" optional />
            </div>
          </form>
        </Form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Cancel</Button>
          <Button type="submit" form="counsellor-form" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Multi-select as toggle chips (same look as "Who it is for" in service management). */
function ChipField({ control, name, label, options }: {
  control: ReturnType<typeof useForm<CounsellorValues>>['control']; name: 'specialisations' | 'deliveryModes'; label: string; options: { value: string; label: string }[];
}) {
  return (
    <FormField control={control} name={name} render={({ field }) => (
      <FormItem>
        <Label>{label}</Label>
        <FormControl>
          <div role="group" aria-label={label} className="flex flex-wrap gap-2">
            {options.map((o) => {
              const on = field.value.includes(o.value);
              return (
                <button key={o.value} type="button" aria-pressed={on} onClick={() => field.onChange(on ? field.value.filter((x) => x !== o.value) : [...field.value, o.value])}
                  className={cn('rounded-full px-3 py-1 text-xs font-medium ring-1 transition-colors', on ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-ink-muted ring-mist-300 hover:text-brand-800')}>
                  {o.label}
                </button>
              );
            })}
          </div>
        </FormControl>
        <FormMessage />
      </FormItem>
    )} />
  );
}

// ---------------------------------------------------------------- Counselling services (cases)

/** /rehabilitation/counselling-services — people in the centre's care and their counselling. */
export function CounsellingCasesPage() {
  const list = useListState(['unassigned', 'counsellorId'] as const);
  const counsellors = useQuery({ queryKey: counsellingKeys.counsellors(false), queryFn: () => counsellingService.counsellors.list() });
  const f = { page: list.page, pageSize: list.pageSize, unassigned: list.filters.unassigned === 'true' || undefined, counsellorId: list.filters.counsellorId || undefined };
  const q = useQuery({ queryKey: counsellingKeys.cases(f), queryFn: () => counsellingService.cases.list(f), placeholderData: (prev) => prev });
  const columns: ColumnDef<CounsellingCaseListItem>[] = [
    { header: 'Case', cell: ({ row: { original: c } }) => (
      <div className="min-w-0">
        <p className="truncate font-medium text-ink">{c.referral.supportRequest.title}</p>
        <p className="tabular text-xs text-ink-muted">{c.referral.supportRequest.referenceNumber} · {c.referral.supportRequest.cbo.name}</p>
      </div>
    ) },
    { header: 'Programme', cell: ({ row: { original: c } }) => <StatusBadge meta={INTERVENTION_STATUS[c.status]} size="sm" /> },
    { header: 'Counsellor', cell: ({ row: { original: c } }) => c.counsellor ? c.counsellor.fullName : <span className="text-amber-700">Not assigned</span> },
    { header: 'Sessions', cell: ({ row: { original: c } }) => <span className="text-sm">{c.counselling.sessionsCompleted} done · {c.counselling.sessionsScheduled} scheduled{c.counselling.sessionsMissed > 0 && ` · ${c.counselling.sessionsMissed} missed`}</span> },
    { header: 'Next session', cell: ({ row: { original: c } }) => c.counselling.nextSessionAt ? formatDateTime(c.counselling.nextSessionAt) : <span className="text-ink-subtle">None</span> },
  ];
  return (
    <>
      <PageHeader title="Counselling services" description="Assign counsellors to the people in your programmes and schedule their sessions." />
      <TableToolbar hasFilters={list.hasFilters} onClear={list.clear} filters={[
        { key: 'unassigned', label: 'All cases', value: list.filters.unassigned, options: [{ value: 'true', label: 'No counsellor yet' }], onChange: (v) => list.setFilter('unassigned', v) },
        { key: 'counsellorId', label: 'All counsellors', value: list.filters.counsellorId, options: (counsellors.data ?? []).map((c) => ({ value: c.id, label: c.fullName })), onChange: (v) => list.setFilter('counsellorId', v) },
      ]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(c) => COUNSELLING_PATHS.case(c.id)}
        empty={<EmptyState icon={Users} title={list.hasFilters ? 'No cases match' : 'No counselling cases yet'} description={list.hasFilters ? 'Try a different filter.' : 'Cases appear once you accept a referral and start a recovery programme.'} />} />
    </>
  );
}

const sessionSchema = z.object({
  counsellorId: z.string(),
  type: z.string().min(1, 'Choose the kind of counselling'),
  deliveryMode: z.string().min(1, 'Choose in person or remote'),
  scheduledAt: z.string().min(1, 'Choose a date and time').refine((v) => !Number.isNaN(new Date(v).getTime()), 'Enter a valid date and time'),
  durationMinutes: z.string().trim().refine((v) => v === '' || (/^\d+$/.test(v) && +v >= 5 && +v <= 480), 'Between 5 and 480 minutes'),
  isFollowUp: z.boolean(),
});
type SessionValues = z.infer<typeof sessionSchema>;

/** /rehabilitation/counselling-services/:id — one case: counsellor, sessions and confidential notes. */
export function CounsellingCaseDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: counsellingKeys.case(id), queryFn: () => counsellingService.cases.get(id) });
  const counsellors = useQuery({ queryKey: counsellingKeys.counsellors(false), queryFn: () => counsellingService.counsellors.list() });
  const [scheduling, setScheduling] = useState(false);
  const assign = useActionMutation({
    mutationFn: (counsellorId: string | null) => counsellingService.cases.assign(id, counsellorId),
    success: (_d, v) => (v ? 'Counsellor assigned' : 'Counsellor removed'), invalidate: [counsellingKeys.all, ['provider']],
  });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard>;
  const c = q.data;
  const closed = c.status === 'COMPLETED' || c.status === 'UNSUCCESSFUL';
  const r = c.referral.supportRequest;
  return (
    <>
      <PageHeader eyebrow={r.referenceNumber} title={r.title} description={`Referred by ${r.cbo.name} · ${r.community}, ${r.district}`}
        actions={!closed && <Button onClick={() => setScheduling(true)}><CalendarPlus /> Schedule session</Button>} />
      <div className="grid items-start gap-5 *:min-w-0 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <SectionCard title="Sessions" flush>
          {c.sessions.length === 0 ? <EmptyState compact icon={CalendarClock} title="No sessions yet" description={closed ? 'This case is closed.' : 'Schedule the first session once a counsellor is assigned.'} /> : (
            <ul className="divide-y divide-mist-200">{c.sessions.map((s) => <SessionRow key={s.id} session={s} />)}</ul>
          )}
        </SectionCard>
        <div className="space-y-5">
          <SectionCard title="Counsellor">
            {closed ? <p className="text-sm text-ink">{c.counsellor?.fullName ?? 'None was assigned'}</p> : (
              <div className="space-y-2">
                <Label htmlFor="assign-counsellor">Assigned counsellor</Label>
                <Select value={c.counsellor?.id ?? '__none__'} disabled={assign.isPending || counsellors.isLoading} onValueChange={(v) => assign.mutate(v === '__none__' ? null : v)}>
                  <SelectTrigger id="assign-counsellor" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Not assigned</SelectItem>
                    {(counsellors.data ?? []).map((x) => <SelectItem key={x.id} value={x.id}>{x.fullName} · {x.specialisations.map(counsellingTypeLabel).slice(0, 2).join(', ')}</SelectItem>)}
                  </SelectContent>
                </Select>
                {counsellors.data?.length === 0 && <p className="text-xs text-ink-muted">Add counsellors under <Link className="text-brand-700 underline" to={COUNSELLING_PATHS.counsellors}>Counsellor management</Link>.</p>}
              </div>
            )}
          </SectionCard>
          <SectionCard title="Case">
            <DetailList items={[
              { label: 'Programme', value: <StatusBadge meta={INTERVENTION_STATUS[c.status]} size="sm" /> },
              { label: 'Support', value: c.assistanceProvided },
              { label: 'Urgency', value: <StatusBadge meta={URGENCY[r.urgency]} size="sm" /> },
              { label: 'Started', value: formatDate(c.startDate) },
              { label: 'Sessions', value: `${c.counselling.sessionsCompleted} completed, ${c.counselling.sessionsMissed} missed, ${c.counselling.followUpsScheduled} follow-ups scheduled` },
            ]} />
          </SectionCard>
          <p className="flex gap-2 rounded-xl bg-mist-100 p-3.5 text-xs leading-relaxed text-ink-muted">
            <Lock className="size-4 shrink-0 text-brand-600" />
            Session notes are encrypted and visible only to your centre. The referring CBO sees session counts and dates, never notes or the counsellor’s name. Every time notes are opened, it is recorded.
          </p>
        </div>
      </div>
      {scheduling && <ScheduleDialog caseId={id} defaultCounsellorId={c.counsellor?.id} counsellors={counsellors.data ?? []} onClose={() => setScheduling(false)} />}
    </>
  );
}

function ScheduleDialog({ caseId, defaultCounsellorId, counsellors, onClose }: { caseId: string; defaultCounsellorId?: string; counsellors: Counsellor[]; onClose: () => void }) {
  const form = useForm<SessionValues>({
    resolver: zodResolver(sessionSchema),
    defaultValues: { counsellorId: defaultCounsellorId ?? '', type: '', deliveryMode: 'IN_PERSON', scheduledAt: '', durationMinutes: '60', isFollowUp: false },
  });
  const save = useActionMutation({
    mutationFn: (v: SessionValues) => counsellingService.cases.schedule(caseId, {
      counsellorId: v.counsellorId || undefined, type: v.type as CounsellingType, deliveryMode: v.deliveryMode as DeliveryMode,
      scheduledAt: new Date(v.scheduledAt).toISOString(), durationMinutes: v.durationMinutes ? Number(v.durationMinutes) : undefined, isFollowUp: v.isFollowUp,
    }),
    success: 'Session scheduled', invalidate: [counsellingKeys.all, ['provider']], onSuccess: onClose,
    onError: (err) => applyServerErrors(form, err),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="rounded-xl sm:max-w-lg">
        <DialogHeader><DialogTitle>Schedule a session</DialogTitle><DialogDescription>The counsellor defaults to the one assigned to this case.</DialogDescription></DialogHeader>
        <Form {...form}>
          <form id="session-form" onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4">
            <SelectField control={form.control} name="counsellorId" label="Counsellor" options={counsellors.map((c) => ({ value: c.id, label: c.fullName }))} placeholder="Assigned counsellor" />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField control={form.control} name="type" label="Kind of counselling" options={COUNSELLING_TYPES} />
              <SelectField control={form.control} name="deliveryMode" label="Delivery" options={DELIVERY_MODES} />
              <TextField control={form.control} name="scheduledAt" label="Date and time" type="datetime-local" />
              <TextField control={form.control} name="durationMinutes" label="Minutes" optional inputMode="numeric" />
            </div>
            <FormField control={form.control} name="isFollowUp" render={({ field }) => (
              <label className="flex items-center gap-2 text-sm text-ink"><Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} /> This is a follow-up session</label>
            )} />
          </form>
        </Form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={save.isPending}>Cancel</Button>
          <Button type="submit" form="session-form" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Schedule</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One session, with outcome actions while scheduled and the confidential notes on request. */
function SessionRow({ session: s, caseLink }: { session: CounsellingSession | ScheduledSession; caseLink?: boolean }) {
  const [notesOpen, setNotesOpen] = useState(false);
  const update = useActionMutation({
    mutationFn: (status: CounsellingSessionStatus) => counsellingService.sessions.update(s.id, { status }),
    success: (_d, v) => `Session marked ${SESSION_STATUS[v].label.toLowerCase()}`, invalidate: [counsellingKeys.all, ['provider']],
  });
  const overdue = s.status === 'SCHEDULED' && new Date(s.scheduledAt).getTime() < Date.now();
  const scheduled = 'intervention' in s ? s : null;
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-ink">
          {formatDateTime(s.scheduledAt)}{s.durationMinutes && <span className="font-normal text-ink-muted"> · {s.durationMinutes} min</span>}
          {s.isFollowUp && <span className="ml-2 text-xs font-normal text-ink-muted">Follow-up</span>}
        </p>
        <p className="text-xs text-ink-muted">
          {counsellingTypeLabel(s.type)} · {deliveryModeLabel(s.deliveryMode)} · {s.counsellor.fullName}
          {caseLink && scheduled && <> · <Link className="text-brand-700 hover:underline" to={COUNSELLING_PATHS.case(scheduled.intervention.id)}>{scheduled.intervention.referral.supportRequest.referenceNumber}</Link></>}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge meta={overdue ? { label: 'Outcome not recorded', tone: 'waiting' } : SESSION_STATUS[s.status]} size="sm" />
        {s.status === 'SCHEDULED' && <>
          <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate('COMPLETED')}>Completed</Button>
          <Button size="sm" variant="ghost" disabled={update.isPending} onClick={() => update.mutate('MISSED')}>Missed</Button>
          <Button size="sm" variant="ghost" disabled={update.isPending} onClick={() => update.mutate('CANCELLED')}>Cancel</Button>
        </>}
        <Button size="sm" variant="ghost" onClick={() => setNotesOpen(true)}><Eye /> Notes{s.noteCount > 0 && ` (${s.noteCount})`}</Button>
      </div>
      {notesOpen && <NotesDialog session={s} onClose={() => setNotesOpen(false)} />}
    </li>
  );
}

/** Opening this dialog reads the notes, which the server records in the audit log. */
function NotesDialog({ session, onClose }: { session: CounsellingSession; onClose: () => void }) {
  const [body, setBody] = useState('');
  const q = useQuery({ queryKey: counsellingKeys.notes(session.id), queryFn: () => counsellingService.sessions.notes(session.id), staleTime: 0, gcTime: 0 });
  const add = useActionMutation({
    mutationFn: () => counsellingService.sessions.addNote(session.id, body.trim()),
    success: 'Note added', invalidate: [counsellingKeys.notes(session.id), counsellingKeys.all], onSuccess: () => setBody(''),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto rounded-xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Confidential session notes</DialogTitle>
          <DialogDescription>{formatDateTime(session.scheduledAt)} · {session.counsellor.fullName}. Notes cannot be edited or deleted, and each viewing is recorded.</DialogDescription>
        </DialogHeader>
        {q.isLoading ? <Loader2 className="mx-auto animate-spin text-ink-subtle" /> : q.error ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : q.data?.length === 0 ? (
          <p className="text-sm text-ink-muted">No notes yet.</p>
        ) : (
          <ol className="space-y-3">
            {q.data?.map((n) => (
              <li key={n.id} className="rounded-lg bg-mist-100 p-3 text-sm">
                <p className="text-xs text-ink-subtle">{n.author.fullName} · {formatRelative(n.createdAt)}</p>
                <p className="mt-1 whitespace-pre-wrap text-ink">{n.body ?? 'This note could not be decrypted.'}</p>
              </li>
            ))}
          </ol>
        )}
        <div className="space-y-2">
          <Label htmlFor="new-note">Add a note</Label>
          <Textarea id="new-note" rows={4} maxLength={10000} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button disabled={body.trim().length < 3 || add.isPending} onClick={() => add.mutate()}>{add.isPending && <Loader2 className="animate-spin" />} Save note</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- Sessions schedule

type ScheduleView = 'upcoming' | 'overdue' | 'past';
const VIEWS: Record<ScheduleView, { label: string; filters: { overdue?: boolean; status?: CounsellingSessionStatus[] } }> = {
  upcoming: { label: 'Upcoming', filters: {} },
  overdue: { label: 'Outcome not recorded', filters: { overdue: true } },
  past: { label: 'Past', filters: { status: ['COMPLETED', 'MISSED', 'CANCELLED'] } },
};

/** /rehabilitation/counselling-sessions — every session across the centre's cases. */
export function CounsellingSessionsPage() {
  const [params, setParams] = useSearchParams();
  const view = (Object.keys(VIEWS).includes(params.get('view') ?? '') ? params.get('view') : 'upcoming') as ScheduleView;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const f = { ...VIEWS[view].filters, page, pageSize: 25 };
  const q = useQuery({ queryKey: counsellingKeys.sessions(f), queryFn: () => counsellingService.sessions.list(f), placeholderData: (prev) => prev });
  const setView = (v: string) => setParams(v === 'upcoming' ? {} : { view: v }, { replace: true });
  return (
    <>
      <PageHeader title="Counselling sessions" description="Your centre’s schedule. Record whether each session took place; the CBO sees only counts and dates." />
      <Tabs value={view} onValueChange={setView} className="mb-4">
        <TabsList>{Object.entries(VIEWS).map(([k, v]) => <TabsTrigger key={k} value={k}>{v.label}</TabsTrigger>)}</TabsList>
      </Tabs>
      <SectionCard flush>
        {q.isLoading ? <PageSkeleton /> : q.error ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : q.data?.data.length === 0 ? (
          <EmptyState icon={CalendarClock} title={view === 'overdue' ? 'Every past session has an outcome' : 'No sessions'} description={view === 'upcoming' ? 'Schedule sessions from a case in Counselling services.' : undefined} />
        ) : (
          <>
            <ul className="divide-y divide-mist-200">{q.data?.data.map((s) => <SessionRow key={s.id} session={s} caseLink />)}</ul>
            {q.data && q.data.meta.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-mist-200 px-4 py-3 text-sm sm:px-5">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setParams({ ...(view !== 'upcoming' && { view }), page: String(page - 1) })}>Previous</Button>
                <span className="tabular text-ink-muted">Page {page} of {q.data.meta.totalPages} · {pluralize(q.data.meta.total, 'session')}</span>
                <Button size="sm" variant="outline" disabled={page >= q.data.meta.totalPages} onClick={() => setParams({ ...(view !== 'upcoming' && { view }), page: String(page + 1) })}>Next</Button>
              </div>
            )}
          </>
        )}
      </SectionCard>
      <p className="mt-4 flex items-center gap-2 text-xs text-ink-muted"><ShieldCheck className="size-4 text-brand-600" /> Session notes open separately and each viewing is recorded.</p>
    </>
  );
}
