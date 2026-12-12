import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardCheck, Layers, ListChecks, Loader2, MapPin, MessageSquareReply, Plus, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { SelectField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import {
  RefLink, ReferralBoard, ReferralTally, RequestDetails, RequestHeader, RequestTimeline, UnresolvedBanner,
} from '@/components/requests/RequestParts';
import { ReferralDots } from '@/pages/admin/AdminRequestsPages';
import { CATEGORIES, categoryLabel } from '@/constants/categories';
import { REQUEST_STATUS, URGENCY } from '@/constants/status';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { cboReferralService, cboService } from '@/services/cboService';
import { ApiError } from '@/services/api';
import { cn } from '@/lib/utils';
import type { SupportCategory, SupportRequestDetail, SupportRequestListItem, SupportRequestStatus, Urgency } from '@/types/api';
import { formatNumber, formatRelative } from '@/utils/format';
import { cboKeys } from './CboCasesPages';

const ACTIVE: SupportRequestStatus[] = ['OPEN', 'DISPATCHED', 'PARTIALLY_ACCEPTED', 'ACCEPTED', 'IN_PROGRESS', 'UNRESOLVED', 'ESCALATED'];

// ---------------------------------------------------------------- List
export function CboSupportRequestsPage() {
  const list = useListState(['status'] as const);
  const q = useQuery({
    queryKey: [...cboKeys.requests, list.page, list.search, list.filters],
    queryFn: () => cboService.listSupportRequests({ page: list.page, pageSize: list.pageSize, search: list.search || undefined, status: list.filters.status ? [list.filters.status as SupportRequestStatus] : undefined }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<SupportRequestListItem, unknown>[]>(() => [
    { header: 'Request', cell: ({ row }) => <div className="max-w-80 min-w-0"><RefLink to={`/cbo/support-requests/${row.original.id}`}>{row.original.referenceNumber}</RefLink><p className="truncate text-xs text-ink-muted">{row.original.title}</p></div> },
    { header: 'Need', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <CategoryTag category={row.original.category} short /> },
    { header: 'Urgency', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <StatusBadge meta={URGENCY[row.original.urgency]} size="sm" /> },
    { header: 'NGO answers', cell: ({ row }) => <ReferralDots referrals={row.original.referrals} /> },
    { header: 'Updated', meta: { className: 'hidden xl:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatRelative(row.original.updatedAt)}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={REQUEST_STATUS[row.original.status]} size="sm" /> },
  ], []);
  return (
    <>
      <PageHeader title="Support requests" description="Verified cases you have asked NGOs to help with." actions={<Button asChild><Link to="/cbo/create-support-request"><Plus /> New support request</Link></Button>} />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search reference or title' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[{ key: 'status', label: 'Statuses', value: list.filters.status, options: [...ACTIVE, 'RESOLVED' as const].map((s) => ({ value: s, label: REQUEST_STATUS[s].label })), onChange: (v) => list.setFilter('status', v) }]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => `/cbo/support-requests/${r.id}`} getRowClassName={(r) => (r.status === 'UNRESOLVED' ? 'bg-red-50/40' : undefined)}
        empty={<EmptyState icon={ListChecks} title={list.hasFilters ? 'No requests match' : 'No support requests yet'} description={list.hasFilters ? 'Try a different filter.' : 'Verify a case, then create a support request from it.'}
          action={!list.hasFilters && <Button asChild variant="outline"><Link to="/cbo/verified-cases">Verified cases</Link></Button>} />} />
    </>
  );
}

// ---------------------------------------------------------------- New request
const requestSchema = z.object({
  reportId: z.string().min(1, 'Choose a verified case'),
  title: z.string().trim().min(5, 'Give the request a short title').max(150),
  description: z.string().trim().min(20, 'Describe the need in at least 20 characters').max(4000),
  urgency: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], 'Choose the urgency'),
  category: z.string().min(1),
  requiredServices: z.array(z.string()).min(1, 'List at least one service needed').max(20),
  responseWindowHours: z.string().trim().regex(/^\d*$/, 'Whole hours').refine((v) => v === '' || (Number(v) >= 1 && Number(v) <= 720), 'Between 1 and 720 hours'),
});
type RequestValues = z.infer<typeof requestSchema>;

export function CboNewSupportRequestPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const verified = useQuery({
    queryKey: [...cboKeys.reports, 'verified-for-request'],
    queryFn: () => cboService.listReports({ status: 'VERIFIED', pageSize: 100, sortBy: 'updatedAt', sortOrder: 'desc' }),
  });
  const form = useForm<RequestValues>({
    resolver: zodResolver(requestSchema),
    defaultValues: { reportId: params.get('report') ?? '', title: '', description: '', urgency: undefined, category: '', requiredServices: [], responseWindowHours: '' },
  });
  const reportId = form.watch('reportId');
  const report = useQuery({ queryKey: [...cboKeys.reports, reportId], queryFn: () => cboService.getReport(reportId), enabled: !!reportId });

  // Prefill from the verified case when one is chosen.
  useEffect(() => {
    const r = report.data;
    if (!r) return;
    if (!form.getFieldState('category').isDirty) form.setValue('category', r.category);
    if (!form.getFieldState('description').isDirty) form.setValue('description', r.verifications[0]?.findings ?? r.description);
    if (!form.getFieldState('title').isDirty) form.setValue('title', `${categoryLabel(r.category)} support in ${r.community}`.slice(0, 150));
  }, [report.data, form]);

  const create = useActionMutation({
    mutationFn: (v: RequestValues) => cboService.createSupportRequest({
      reportId: v.reportId, title: v.title, description: v.description, urgency: v.urgency as Urgency, requiredServices: v.requiredServices,
      category: v.category as SupportCategory, responseWindowHours: v.responseWindowHours ? Number(v.responseWindowHours) : undefined,
    }),
    success: (r) => `${r.referenceNumber} created`,
    successDescription: 'Now choose the NGOs to send it to.',
    invalidate: [cboKeys.requests, cboKeys.reports, cboKeys.dashboard],
    onSuccess: (r) => navigate(`/cbo/referral-tracking/new?request=${r.id}`),
    onError: (err) => applyServerErrors(form, err),
  });

  const selected = report.data;
  const eligible = selected?.status === 'VERIFIED' && selected.cboVisibility !== 'ARCHIVED' && !selected.supportRequest;
  const cases = verified.data?.data ?? [];
  const options = (eligible && !cases.some((item) => item.id === selected.id) ? [selected, ...cases] : cases)
    .map((item) => ({ value: item.id, label: `${item.referenceNumber} · ${categoryLabel(item.category)} · ${item.community}` }));

  return (
    <div className="@container space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-4 rounded-2xl bg-linear-to-br from-brand-600 via-brand-700 to-brand-900 px-4 py-5 text-white shadow-card sm:px-6 sm:py-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span className="grid size-8 place-items-center rounded-lg bg-white/15"><Layers aria-hidden="true" className="size-4" /></span>
            <span className="rounded-full bg-white/15 px-2.5 py-1 text-white">Step 1 of 2</span>
          </div>
          <h1 className="mt-3 text-2xl leading-tight font-bold tracking-tight text-white sm:text-[28px]">New support request</h1>
          <p className="mt-1.5 max-w-xl text-sm text-brand-100">Describe the support needed. You’ll choose which organisations to ask in the next step.</p>
        </div>
        <Button asChild variant="on-dark"><Link to="/cbo/verified-cases"><ArrowLeft /> Verified cases</Link></Button>
      </header>

      {verified.isLoading ? <PageSkeleton /> : verified.error ? <SectionCard><ErrorState error={verified.error} onRetry={() => void verified.refetch()} /></SectionCard> : options.length === 0 && !reportId ? (
        <SectionCard><EmptyState icon={ClipboardCheck} title="No verified cases waiting" description="Verify an assigned report first. Each verified case can become one support request."
          action={<Button asChild variant="outline"><Link to="/cbo/assigned-reports?status=ASSIGNED">Cases to verify</Link></Button>} /></SectionCard>
      ) : (
        <div className="grid items-start gap-4 *:min-w-0 @min-[47rem]:grid-cols-[minmax(0,1.7fr)_minmax(17rem,1fr)]">
          <Form {...form}>
            <form onSubmit={form.handleSubmit((values) => { if (eligible) create.mutate(values); })} noValidate className="min-w-0 space-y-4">
              <SectionCard title={<span className="flex items-center gap-2"><ClipboardCheck aria-hidden="true" className="size-4 text-brand-600" /> Case and request details</span>}
                className="border-brand-200 [&>header]:bg-brand-50/80" bodyClassName="space-y-4">
                <SelectField control={form.control} name="reportId" label="Verified case" options={options} placeholder="Choose a verified case" />
                {selected && !eligible && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Choose an active verified case that still needs a support request.</p>}
                <TextField control={form.control} name="title" label="Request title" placeholder="e.g. Transport to health appointments" />
                <TextareaField control={form.control} name="description" label="What support is needed?" rows={4} maxLength={4000}
                  description="Organisations will see this description. Leave out names and contact details." />
              </SectionCard>

              <SectionCard title={<span className="flex items-center gap-2"><ListChecks aria-hidden="true" className="size-4 text-brand-600" /> Services and priority</span>}
                className="border-brand-200 [&>header]:bg-brand-50/80" bodyClassName="space-y-4">
                <div className="grid gap-4 @min-[55rem]:grid-cols-2">
                  <SelectField control={form.control} name="category" label="Main category" options={CATEGORIES} />
                  <FormField control={form.control} name="urgency" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Urgency</FormLabel>
                      <FormControl>
                        <RadioGroup value={field.value ?? ''} onValueChange={field.onChange} className="grid grid-cols-2 gap-1.5 min-[400px]:grid-cols-4">
                          {(Object.keys(URGENCY) as Urgency[]).map((urgency) => (
                            <RadioGroupItem key={urgency} value={urgency} className={cn('flex aspect-auto size-auto min-h-9 cursor-pointer items-center justify-center rounded-lg border px-2 text-xs font-semibold shadow-none focus-visible:ring-2 focus-visible:ring-brand-300 motion-safe:transition-colors',
                              field.value === urgency ? 'border-brand-600 bg-brand-600 text-white' : 'border-mist-300 bg-mist-50 text-ink-muted hover:border-brand-300 hover:text-brand-800')}>
                              {URGENCY[urgency].label}
                            </RadioGroupItem>
                          ))}
                        </RadioGroup>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>
                <FormField control={form.control} name="requiredServices" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Services needed</FormLabel>
                    <TagsInput value={field.value} onChange={field.onChange} placeholder="e.g. Transport, then press Enter" />
                    <FormDescription>List each service separately so you can find organisations that offer it.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )} />
                <TextField control={form.control} name="responseWindowHours" label="Response window (hours)" optional inputMode="numeric"
                  className="sm:max-w-72" description="Leave empty to use the platform default." />
                <div className="flex flex-wrap justify-end gap-2 border-t border-mist-200 pt-3">
                  <Button asChild variant="outline"><Link to="/cbo/support-requests">Cancel</Link></Button>
                  <Button type="submit" disabled={create.isPending || (!!reportId && !eligible)}>
                    {create.isPending && <Loader2 className="motion-safe:animate-spin" />} Create and choose organisations <ArrowRight />
                  </Button>
                </div>
              </SectionCard>
            </form>
          </Form>

          <aside className="space-y-3 @min-[47rem]:sticky @min-[47rem]:top-[4.5rem]">
            <SectionCard title="Selected case" className="border-brand-200 [&>header]:bg-brand-50/80">
              {!reportId ? (
                <p className="rounded-lg bg-mist-100/75 px-3.5 py-3 text-sm text-ink-muted">Choose a verified case to see its location and verification notes.</p>
              ) : report.isLoading ? (
                <div className="h-28 rounded-lg bg-mist-100 motion-safe:animate-pulse" />
              ) : selected ? (
                <div className="space-y-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <RefLink to={`/cbo/assigned-reports/${selected.id}`}>{selected.referenceNumber}</RefLink>
                    <CategoryTag category={selected.category} short />
                  </div>
                  <ul className="space-y-1.5 text-ink-muted">
                    <li className="flex items-start gap-2"><MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-600" /> <span className="wrap-anywhere">{selected.community}, {selected.district}</span></li>
                    <li className="flex items-center gap-2"><Users aria-hidden="true" className="size-4 shrink-0 text-brand-600" /> {formatNumber(selected.peopleAffected)} people affected</li>
                  </ul>
                  <p className="wrap-anywhere whitespace-pre-line text-ink">{selected.description}</p>
                  {selected.verifications[0] && (
                    <div className="rounded-lg bg-brand-50 p-3">
                      <p className="text-xs font-semibold text-brand-800">Verification findings</p>
                      <p className="mt-1 wrap-anywhere whitespace-pre-line text-ink-muted">{selected.verifications[0].findings}</p>
                    </div>
                  )}
                </div>
              ) : <ErrorState error={report.error} onRetry={() => void report.refetch()} />}
            </SectionCard>
          </aside>
        </div>
      )}
    </div>
  );
}

export function TagsInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [text, setText] = useState('');
  const add = () => {
    const t = text.trim();
    if (t.length >= 2 && !value.some((v) => v.toLowerCase() === t.toLowerCase())) onChange([...value, t.slice(0, 80)]);
    setText('');
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
    if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-input bg-white p-1.5 shadow-xs focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-500/10">
      {value.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded-md bg-brand-50 py-1 pr-1 pl-2 text-xs font-medium text-brand-800 ring-1 ring-brand-100">
          {v}<button type="button" onClick={() => onChange(value.filter((x) => x !== v))} className="rounded p-0.5 hover:bg-brand-100" aria-label={`Remove ${v}`}><X className="size-3" /></button>
        </span>
      ))}
      <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} onBlur={add} placeholder={value.length ? 'Add another' : placeholder}
        className="h-7 min-w-40 flex-1 border-0 px-1.5 shadow-none focus-visible:ring-0" />
    </div>
  );
}

// ---------------------------------------------------------------- Request detail (CBO)
export function CboSupportRequestPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: [...cboKeys.requests, id], queryFn: () => cboService.getSupportRequest(id) });
  const [replyTo, setReplyTo] = useState<SupportRequestDetail['referrals'][number] | null>(null);
  const [outcome, setOutcome] = useState(false);

  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Support request not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const r = q.data;
  const closed = r.status === 'RESOLVED' || r.status === 'CLOSED';
  const anyCompleted = r.referrals.some((x) => x.intervention?.status === 'COMPLETED');
  const addNgos = !closed && <Button asChild variant="outline"><Link to={`/cbo/referral-tracking/new?request=${r.id}`}><Layers /> {r.referrals.length ? 'Send to more NGOs' : 'Choose NGOs'}</Link></Button>;

  return (
    <>
      <RequestHeader request={r} actions={<>{addNgos}{!closed && r.referrals.some((x) => x.intervention) && <Button onClick={() => setOutcome(true)}><CheckCircle2 /> Confirm outcome</Button>}</>} />
      <UnresolvedBanner request={r}>{!closed && <Button asChild variant="destructive"><Link to={`/cbo/referral-tracking/new?request=${r.id}`}>Find other NGOs</Link></Button>}</UnresolvedBanner>
      {r.status === 'OPEN' && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-5 text-sm text-amber-800 ring-1 ring-amber-100">
          <span>This request has not been sent to any NGO yet.</span>
          <Button asChild variant="accent" size="sm"><Link to={`/cbo/referral-tracking/new?request=${r.id}`}>Choose NGOs <ArrowRight /></Link></Button>
        </div>
      )}
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <SectionCard title="NGO responses" description="Each NGO answers on its own. Reply when an NGO asks for more information.">
            <ReferralTally referrals={r.referrals} />
            <div className="mt-4">
              <ReferralBoard referrals={r.referrals}
                emptyAction={addNgos}
                renderActions={(ref) => ref.status === 'MORE_INFORMATION_REQUIRED' && !closed ? <Button size="xs" onClick={() => setReplyTo(ref)}><MessageSquareReply /> Reply</Button> : null} />
            </div>
          </SectionCard>
          <RequestDetails request={r} showReporter />
        </div>
        <RequestTimeline request={r} />
      </div>
      {replyTo && <ReplyDialog requestId={r.id} referral={replyTo} onClose={() => setReplyTo(null)} />}
      {outcome && <OutcomeDialog request={r} canResolve={anyCompleted} onClose={() => setOutcome(false)} />}
    </>
  );
}

function ReplyDialog({ requestId, referral, onClose }: { requestId: string; referral: SupportRequestDetail['referrals'][number]; onClose: () => void }) {
  const [message, setMessage] = useState('');
  const reply = useActionMutation({
    mutationFn: () => cboReferralService.replyToInformationRequest(referral.id, message),
    success: `Reply sent to ${referral.ngo.name}`,
    invalidate: [[...cboKeys.requests, requestId], cboKeys.requests],
    onSuccess: onClose,
  });
  return (
    <ConfirmDialog open onOpenChange={(o) => !o && onClose()} pending={reply.isPending} confirmDisabled={message.trim().length < 5} confirmLabel="Send reply" onConfirm={() => reply.mutate()}
      title={`Reply to ${referral.ngo.name}`} description={<span className="block rounded-lg bg-mist-100 p-3 text-ink">“{referral.informationRequest}”</span>}>
      <div className="space-y-2">
        <Label htmlFor="reply">Your answer</Label>
        <Textarea id="reply" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={4000} />
        <p className="text-xs text-ink-subtle">The referral goes back to the NGO as pending so it can decide.</p>
      </div>
    </ConfirmDialog>
  );
}

function OutcomeDialog({ request, canResolve, onClose }: { request: SupportRequestDetail; canResolve: boolean; onClose: () => void }) {
  const [met, setMet] = useState<'yes' | 'no'>(canResolve ? 'yes' : 'no');
  const [summary, setSummary] = useState('');
  const save = useActionMutation({
    mutationFn: () => cboService.confirmOutcome(request.id, met === 'yes', summary),
    success: () => (met === 'yes' ? `${request.referenceNumber} resolved` : 'Outcome recorded'),
    successDescription: () => (met === 'no' ? 'The request stays open and the administrator has been alerted.' : undefined),
    invalidate: [cboKeys.requests, cboKeys.dashboard],
    onSuccess: onClose,
  });
  return (
    <ConfirmDialog open onOpenChange={(o) => !o && onClose()} pending={save.isPending} confirmDisabled={summary.trim().length < 10} tone={met === 'yes' ? 'default' : 'destructive'}
      title="Confirm the outcome" description="Only you can close this request. Tell us whether the need was actually met."
      confirmLabel={met === 'yes' ? 'Mark resolved' : 'Record and keep open'} onConfirm={() => save.mutate()}>
      <div className="space-y-4">
        <RadioGroup value={met} onValueChange={(v) => setMet(v as 'yes' | 'no')} className="grid gap-2">
          <label className={cn('flex items-start gap-3 rounded-xl border p-3 text-sm', !canResolve && 'opacity-50', met === 'yes' ? 'border-brand-500 bg-brand-50/50' : 'border-mist-300')}>
            <RadioGroupItem value="yes" disabled={!canResolve} className="mt-0.5" />
            <span><span className="font-semibold text-ink">The need was addressed</span><span className="block text-ink-muted">{canResolve ? 'The request will be marked resolved.' : 'Available once an NGO has completed its intervention.'}</span></span>
          </label>
          <label className={cn('flex items-start gap-3 rounded-xl border p-3 text-sm', met === 'no' ? 'border-red-300 bg-red-50/50' : 'border-mist-300')}>
            <RadioGroupItem value="no" className="mt-0.5" />
            <span><span className="font-semibold text-ink">The need was not met</span><span className="block text-ink-muted">The request stays open and the administrator is alerted.</span></span>
          </label>
        </RadioGroup>
        <div className="space-y-2">
          <Label htmlFor="outcome">Summary</Label>
          <Textarea id="outcome" rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={4000} placeholder="What support was delivered, and how the household is doing now." />
          <p className="text-xs text-ink-subtle">At least 10 characters.</p>
        </div>
      </div>
    </ConfirmDialog>
  );
}
