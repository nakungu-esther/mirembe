import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowRight, CheckCircle2, ClipboardCheck, Layers, ListChecks, Loader2, MessageSquareReply, Plus, X } from 'lucide-react';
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
import { formatRelative } from '@/utils/format';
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
    form.setValue('category', r.category);
    if (!form.getValues('description')) form.setValue('description', r.verifications[0]?.findings ?? r.description);
    if (!form.getValues('title')) form.setValue('title', `${categoryLabel(r.category)} support in ${r.community}`);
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

  const options = (verified.data?.data ?? []).map((r) => ({ value: r.id, label: `${r.referenceNumber} · ${categoryLabel(r.category)} · ${r.community}` }));

  return (
    <>
      <PageHeader title="New support request" description="Describe what the verified case needs. Next, you will choose the NGOs to ask." />
      {verified.isLoading ? <PageSkeleton /> : verified.error ? <SectionCard><ErrorState error={verified.error} onRetry={() => void verified.refetch()} /></SectionCard> : options.length === 0 && !reportId ? (
        <SectionCard><EmptyState icon={ClipboardCheck} title="No verified cases waiting" description="Verify an assigned report first. Each verified case can become one support request."
          action={<Button asChild variant="outline"><Link to="/cbo/assigned-reports?status=ASSIGNED">Cases to verify</Link></Button>} /></SectionCard>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
          <SectionCard>
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => create.mutate(v))} noValidate className="space-y-5">
                <SelectField control={form.control} name="reportId" label="Verified case" options={options} placeholder="Choose a verified case" />
                <TextField control={form.control} name="title" label="Title" placeholder="e.g. Food and school support for a child-headed household" />
                <TextareaField control={form.control} name="description" label="What is needed" rows={6} maxLength={4000} description="NGOs see this. Do not include the reporter’s name or phone number." />
                <div className="grid gap-5 sm:grid-cols-2">
                  <SelectField control={form.control} name="category" label="Main category" options={CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} />
                  <FormField control={form.control} name="urgency" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Urgency</FormLabel>
                      <FormControl>
                        <RadioGroup value={field.value ?? ''} onValueChange={field.onChange} className="grid grid-cols-4 gap-1.5">
                          {(Object.keys(URGENCY) as Urgency[]).map((u) => (
                            <label key={u} className={cn('flex cursor-pointer items-center justify-center rounded-lg border px-2 py-2 text-xs font-semibold transition-colors',
                              field.value === u ? (u === 'CRITICAL' ? 'border-red-400 bg-red-50 text-red-800' : 'border-forest-500 bg-forest-50 text-forest-800') : 'border-cream-300 text-ink-muted hover:border-forest-200')}>
                              <RadioGroupItem value={u} className="sr-only" />{URGENCY[u].label}
                            </label>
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
                    <TagsInput value={field.value} onChange={field.onChange} placeholder="e.g. Food parcels, then press Enter" />
                    <FormDescription>Each service you list helps match NGOs that offer it.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )} />
                <TextField control={form.control} name="responseWindowHours" label="Response window (hours)" optional inputMode="numeric" className="sm:w-64" description="Leave empty to use the platform default." />
                <div className="flex justify-end gap-2 border-t border-cream-200 pt-5">
                  <Button type="button" variant="outline" onClick={() => navigate(-1)}>Cancel</Button>
                  <Button type="submit" disabled={create.isPending}>{create.isPending ? <Loader2 className="animate-spin" /> : null} Create and choose NGOs <ArrowRight /></Button>
                </div>
              </form>
            </Form>
          </SectionCard>
          <SectionCard title="The case">
            {!reportId ? <p className="text-sm text-ink-muted">Choose a verified case to see its details.</p> : report.isLoading ? <div className="h-40 animate-pulse rounded-xl bg-cream-100" /> : report.data ? (
              <div className="space-y-3 text-sm">
                <CategoryTag category={report.data.category} />
                <p className="text-ink-muted">{report.data.community}, {report.data.district} · {report.data.peopleAffected} affected</p>
                <p className="whitespace-pre-line text-forest-900">{report.data.description}</p>
                {report.data.verifications[0] && <p className="rounded-lg bg-forest-50 p-3 text-forest-900 ring-1 ring-forest-100"><span className="block text-[11px] font-semibold tracking-wide text-forest-700 uppercase">Your verification</span>{report.data.verifications[0].findings}</p>}
              </div>
            ) : <ErrorState error={report.error} />}
          </SectionCard>
        </div>
      )}
    </>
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
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-input bg-white p-1.5 shadow-xs focus-within:border-forest-400 focus-within:ring-4 focus-within:ring-forest-500/10">
      {value.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded-md bg-forest-50 py-1 pr-1 pl-2 text-xs font-medium text-forest-800 ring-1 ring-forest-100">
          {v}<button type="button" onClick={() => onChange(value.filter((x) => x !== v))} className="rounded p-0.5 hover:bg-forest-100" aria-label={`Remove ${v}`}><X className="size-3" /></button>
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
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ember-50 p-5 text-sm text-ember-800 ring-1 ring-ember-100">
          <span>This request has not been sent to any NGO yet.</span>
          <Button asChild variant="accent" size="sm"><Link to={`/cbo/referral-tracking/new?request=${r.id}`}>Choose NGOs <ArrowRight /></Link></Button>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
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
      title={`Reply to ${referral.ngo.name}`} description={<span className="block rounded-lg bg-cream-100 p-3 text-forest-900">“{referral.informationRequest}”</span>}>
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
          <label className={cn('flex items-start gap-3 rounded-xl border p-3 text-sm', !canResolve && 'opacity-50', met === 'yes' ? 'border-forest-500 bg-forest-50/50' : 'border-cream-300')}>
            <RadioGroupItem value="yes" disabled={!canResolve} className="mt-0.5" />
            <span><span className="font-semibold text-forest-900">The need was addressed</span><span className="block text-ink-muted">{canResolve ? 'The request will be marked resolved.' : 'Available once an NGO has completed its intervention.'}</span></span>
          </label>
          <label className={cn('flex items-start gap-3 rounded-xl border p-3 text-sm', met === 'no' ? 'border-red-300 bg-red-50/50' : 'border-cream-300')}>
            <RadioGroupItem value="no" className="mt-0.5" />
            <span><span className="font-semibold text-forest-900">The need was not met</span><span className="block text-ink-muted">The request stays open and the administrator is alerted.</span></span>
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
