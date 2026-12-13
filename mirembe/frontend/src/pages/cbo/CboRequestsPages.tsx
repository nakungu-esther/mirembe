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
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DetailList } from '@/components/common/DetailList';
import { DocumentField, FileList, History, useCan } from '@/components/cbo/CboParts';
import { ESCALATION_NOTE_KIND, OUTCOME_STATUS } from '@/constants/cbo';
import type { CaseOutcomeStatus, StoredFile } from '@/types/cbo';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { CaseIntelligencePanel } from '@/components/cbo/CaseIntelligencePanel';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { DistrictField, SelectField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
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
import { formatDate, formatDateTime, formatNumber, formatRelative } from '@/utils/format';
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
      <PageHeader title="Support requests" description="Each request belongs to one sent report." actions={<Button asChild><Link to="/cbo/assigned-reports"><Plus /> From a sent report</Link></Button>} />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search reference or title' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[{ key: 'status', label: 'Statuses', value: list.filters.status, options: [...ACTIVE, 'RESOLVED' as const].map((s) => ({ value: s, label: REQUEST_STATUS[s].label })), onChange: (v) => list.setFilter('status', v) }]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => `/cbo/support-requests/${r.id}`} getRowClassName={(r) => (r.status === 'UNRESOLVED' ? 'bg-red-50/40' : undefined)}
        empty={<EmptyState icon={ListChecks} title={list.hasFilters ? 'No requests match' : 'No support requests yet'} description={list.hasFilters ? 'Try a different filter.' : 'Accept a sent report, then create its support request from that report.'}
          action={!list.hasFilters && <Button asChild variant="outline"><Link to="/cbo/assigned-reports">Assigned reports</Link></Button>} />} />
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
  district: z.string().trim().min(2, 'District is required').max(80),
  subcounty: z.string().trim().max(80),
  community: z.string().trim().min(2, 'Community is required').max(120),
  peopleAffected: z.string().trim().regex(/^\d+$/, 'Enter a whole number').refine((v) => Number(v) >= 1 && Number(v) <= 100000, 'Between 1 and 100,000'),
  expectedAssistanceDate: z.string(),
  additionalInformation: z.string().trim().max(4000),
});
type RequestValues = z.infer<typeof requestSchema>;

export function CboNewSupportRequestPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [documents, setDocuments] = useState<StoredFile[]>([]);
  const form = useForm<RequestValues>({
    resolver: zodResolver(requestSchema),
    defaultValues: {
      reportId: params.get('report') ?? '', title: '', description: '', urgency: undefined, category: '', requiredServices: [], responseWindowHours: '',
      district: '', subcounty: '', community: '', peopleAffected: '', expectedAssistanceDate: '', additionalInformation: '',
    },
  });
  const reportId = form.watch('reportId');
  const report = useQuery({ queryKey: [...cboKeys.reports, reportId], queryFn: () => cboService.getReport(reportId), enabled: !!reportId });

  // Prefill from the verified case when one is chosen.
  useEffect(() => {
    const r = report.data;
    if (!r) return;
    form.setValue('category', r.category);
    if (!form.getValues('district')) form.setValue('district', r.district);
    if (!form.getValues('community')) form.setValue('community', r.community);
    if (!form.getValues('peopleAffected')) form.setValue('peopleAffected', String(r.peopleAffected));
    if (!form.getValues('description')) form.setValue('description', r.description);
    if (!form.getValues('title')) form.setValue('title', `${categoryLabel(r.category)} support in ${r.community}`);
  }, [report.data, form]);

  const create = useActionMutation({
    mutationFn: (v: RequestValues) => cboService.createSupportRequest({
      reportId: v.reportId, title: v.title, description: v.description, urgency: v.urgency as Urgency, requiredServices: v.requiredServices,
      category: v.category as SupportCategory, responseWindowHours: v.responseWindowHours ? Number(v.responseWindowHours) : undefined,
      district: v.district, subcounty: v.subcounty || undefined, community: v.community, peopleAffected: Number(v.peopleAffected),
      expectedAssistanceDate: v.expectedAssistanceDate || undefined, additionalInformation: v.additionalInformation || undefined,
      documentIds: documents.map((d) => d.id),
    }),
    success: (r) => `${r.referenceNumber} created`,
    successDescription: 'Now choose the NGOs to send it to.',
    invalidate: [cboKeys.requests, cboKeys.reports, cboKeys.dashboard],
    onSuccess: (r) => navigate(`/cbo/referral-tracking/new?request=${r.id}`),
    onError: (err) => applyServerErrors(form, err),
  });

  const lockedReport = params.get('report') ?? '';

  return (
    <>
      <PageHeader title={report.data ? `Support request for ${report.data.referenceNumber}` : 'New support request'} description="This request belongs to one sent report. Next, you will choose the NGOs to ask, review it, and send it." />
      {!lockedReport ? (
        <SectionCard><EmptyState icon={ClipboardCheck} title="Open a sent report first" description="A support request is created from one assigned report. Accept that report, then use Create support request on it."
          action={<Button asChild variant="outline"><Link to="/cbo/assigned-reports">Assigned reports</Link></Button>} /></SectionCard>
      ) : report.isLoading ? <PageSkeleton /> : report.error || !report.data ? (
        <SectionCard><ErrorState error={report.error} title={report.error instanceof ApiError && report.error.isNotFound ? 'Report not found' : undefined} onRetry={() => void report.refetch()} /></SectionCard>
      ) : report.data.supportRequest ? (
        <SectionCard><EmptyState icon={ClipboardCheck} title={`This report already has ${report.data.supportRequest.referenceNumber}`} description="Each sent report has one support request. Open it to send it to more NGOs."
          action={<Button asChild><Link to={`/cbo/support-requests/${report.data.supportRequest.id}`}>Open {report.data.supportRequest.referenceNumber}</Link></Button>} /></SectionCard>
      ) : (
        <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
          <SectionCard>
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => create.mutate(v))} noValidate className="space-y-5">
                <input type="hidden" {...form.register('reportId')} />
                <TextField control={form.control} name="title" label="Title" placeholder="e.g. Food and school support for a child-headed household" />
                <TextareaField control={form.control} name="description" label="Problem description" rows={6} maxLength={4000} description="NGOs see this. Do not include the reporter’s name or phone number." />
                <div className="grid gap-5 sm:grid-cols-2">
                  <DistrictField control={form.control} name="district" label="District" />
                  <TextField control={form.control} name="subcounty" label="Subcounty" optional />
                  <TextField control={form.control} name="community" label="Community" />
                  <TextField control={form.control} name="peopleAffected" label="People affected" inputMode="numeric" />
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <SelectField control={form.control} name="category" label="Main category" options={CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} />
                  <FormField control={form.control} name="urgency" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Urgency</FormLabel>
                      <FormControl>
                        <RadioGroup value={field.value ?? ''} onValueChange={field.onChange} className="grid grid-cols-4 gap-1.5">
                          {(Object.keys(URGENCY) as Urgency[]).map((u) => (
                            <label key={u} className={cn('flex cursor-pointer items-center justify-center rounded-lg border px-2 py-2 text-xs font-semibold transition-colors',
                              field.value === u ? (u === 'CRITICAL' ? 'border-red-400 bg-red-50 text-red-800' : 'border-brand-500 bg-brand-50 text-brand-800') : 'border-mist-300 text-ink-muted hover:border-brand-200')}>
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
                <div className="grid gap-5 sm:grid-cols-2">
                  <TextField control={form.control} name="expectedAssistanceDate" label="Expected assistance date" type="date" optional />
                  <TextField control={form.control} name="responseWindowHours" label="Response window (hours)" optional inputMode="numeric" description="Leave empty to use the platform default." />
                </div>
                <TextareaField control={form.control} name="additionalInformation" label="Additional information" optional rows={3} maxLength={4000} />
                <DocumentField purpose="SUPPORT_REQUEST" value={documents} onChange={setDocuments} description="PDF, JPG, PNG or DOCX, up to 10 MB each. NGOs you refer this request to can open them." />
                <div className="flex justify-end gap-2 border-t border-mist-200 pt-5">
                  <Button type="button" variant="outline" onClick={() => navigate(-1)}>Cancel</Button>
                  <Button type="submit" disabled={create.isPending}>{create.isPending ? <Loader2 className="animate-spin" /> : null} Create and choose NGOs <ArrowRight /></Button>
                </div>
              </form>
            </Form>
          </SectionCard>
          <SectionCard title="The report">
            {report.isLoading ? <div className="h-40 animate-pulse rounded-xl bg-mist-100" /> : report.data ? (
              <div className="space-y-3 text-sm">
                <CategoryTag category={report.data.category} />
                <p className="text-ink-muted">{report.data.community}, {report.data.district} · {report.data.peopleAffected} affected</p>
                <p className="whitespace-pre-line text-ink">{report.data.description}</p>
                {report.data.verificationNotes && <p className="rounded-lg bg-brand-50 p-3 text-ink ring-1 ring-brand-100"><span className="block text-[11px] font-semibold tracking-wide text-brand-700 uppercase">Administrator verification</span>{report.data.verificationNotes}</p>}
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
  const can = useCan();
  const q = useQuery({ queryKey: [...cboKeys.requests, id], queryFn: () => cboService.getSupportRequest(id) });
  const [replyTo, setReplyTo] = useState<SupportRequestDetail['referrals'][number] | null>(null);
  const [cancel, setCancel] = useState<SupportRequestDetail['referrals'][number] | null>(null);
  const [outcome, setOutcome] = useState(false);
  const [note, setNote] = useState<'FOLLOW_UP' | 'ALTERNATIVE_PROVIDER_REQUEST' | null>(null);

  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Support request not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const r = q.data;
  const closed = r.status === 'RESOLVED' || r.status === 'CLOSED';
  const manage = can('CASES_MANAGE') && !closed;
  const addNgos = manage && <Button asChild variant="outline"><Link to={`/cbo/referral-tracking/new?request=${r.id}`}><Layers /> {r.referrals.length ? 'Send to more NGOs' : 'Choose NGOs'}</Link></Button>;
  const fileById = new Map((r.files ?? []).map((f) => [f.id, f]));
  const files = (ids: string[] | undefined) => (ids ?? []).flatMap((i) => (fileById.has(i) ? [fileById.get(i)!] : []));

  return (
    <>
      <RequestHeader request={r} actions={<>{addNgos}{manage && <Button onClick={() => setOutcome(true)}><CheckCircle2 /> Record outcome</Button>}</>} />
      <UnresolvedBanner request={r}>{manage && <Button asChild variant="destructive"><Link to={`/cbo/referral-tracking/new?request=${r.id}`}>Find other NGOs</Link></Button>}</UnresolvedBanner>
      {r.status === 'OPEN' && manage && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 p-5 text-sm text-amber-800 ring-1 ring-amber-100">
          <span>This request has not been sent to any NGO yet.</span>
          <Button asChild variant="accent" size="sm"><Link to={`/cbo/referral-tracking/new?request=${r.id}`}>Choose NGOs <ArrowRight /></Link></Button>
        </div>
      )}
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <CaseIntelligencePanel requestId={r.id} canManage={manage} />
          {r.progressBrief && <SectionCard title="Case progress" description="Follow-ups identified from referral and intervention records.">
            <p className="text-sm text-ink-muted">{r.progressBrief.completed} completed interventions · {r.progressBrief.declined} declined referrals</p>
            {r.progressBrief.open && (r.progressBrief.actions.length === 0 ? <p className="mt-2 text-sm">No referral follow-ups to show.</p> :
              <ul className="mt-3 divide-y divide-mist-200">{r.progressBrief.actions.map((item) => (
                <li key={item.referralId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <div>
                    <p className="font-medium">{item.provider}</p>
                    <p className={item.overdue ? 'font-medium text-red-700' : 'text-ink-muted'}>
                      {{ INFORMATION_NEEDED: 'NGO asked for information', AWAITING_RESPONSE: 'Awaiting NGO response',
                         AWAITING_INTERVENTION: 'Accepted, awaiting intervention', INTERVENTION_IN_PROGRESS: 'Intervention in progress' }[item.kind]}
                      {item.dueAt && ` · ${item.overdue ? 'Overdue since' : 'Due'} ${formatDate(item.dueAt)}`}
                    </p>
                  </div>
                  <Link className="font-medium text-brand-700 hover:underline" to={`/cbo/referral-tracking/${item.referralId}`}>Open referral</Link>
                </li>
              ))}</ul>)}
          </SectionCard>}
          <SectionCard title="NGO responses" description="Each NGO decides on its own. You can reply when an NGO asks for more information, or withdraw a referral it has not answered.">
            <ReferralTally referrals={r.referrals} />
            <div className="mt-4">
              <ReferralBoard referrals={r.referrals} ngoHref={(id) => `/cbo/ngo-directory/${id}`}
                emptyAction={addNgos}
                renderActions={(ref) => (
                  <>
                    <Button asChild size="xs" variant="ghost"><Link to={`/cbo/referral-tracking/${ref.id}`}>Details</Link></Button>
                    {ref.intervention && <Button asChild size="xs" variant="ghost"><Link to={`/cbo/interventions/${ref.intervention.id}`}>Intervention</Link></Button>}
                    {manage && ref.status === 'MORE_INFORMATION_REQUIRED' && <Button size="xs" onClick={() => setReplyTo(ref)}><MessageSquareReply /> Reply</Button>}
                    {manage && (ref.status === 'PENDING' || ref.status === 'MORE_INFORMATION_REQUIRED') && <Button size="xs" variant="outline" onClick={() => setCancel(ref)}><X /> Withdraw</Button>}
                  </>
                )} />
            </div>
          </SectionCard>
          <RequestDetails request={r} showReporter reportTo={`/cbo/assigned-reports/${r.report.id}`} />
          <SectionCard title="Request details">
            <DetailList columns={2} items={[
              { label: 'Subcounty', value: r.subcounty || null },
              { label: 'Expected assistance date', value: r.expectedAssistanceDate ? formatDate(r.expectedAssistanceDate) : null },
              ...(r.additionalInformation ? [{ label: 'Additional information', value: r.additionalInformation, wide: true }] : []),
            ]} />
            <div className="mt-4"><p className="mb-2 text-sm font-medium text-ink">Supporting documents</p><FileList files={files(r.documentIds)} /></div>
          </SectionCard>
          <SectionCard title="Case outcomes" description="Outcomes you confirmed, newest first.">
            {!r.outcomes?.length ? <p className="text-sm text-ink-muted">No outcome recorded yet. A request is only resolved when you confirm an organisation has completed its support.</p> : (
              <ol className="space-y-3">
                {r.outcomes.map((o) => (
                  <li key={o.id} className="rounded-xl border border-mist-200 p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2"><StatusBadge meta={OUTCOME_STATUS[o.status]} size="sm" /><span className="text-xs text-ink-subtle">{formatDateTime(o.createdAt)}{o.confirmedBy && ` · ${o.confirmedBy.fullName}`}</span></div>
                    <p className="mt-2 whitespace-pre-line text-ink">{o.description}</p>
                    <DetailList className="mt-3" columns={2} items={[
                      { label: 'Assistance received', value: o.assistanceReceived },
                      { label: 'People supported', value: formatNumber(o.peopleSupported) },
                      { label: 'Intervention', value: o.intervention ? `${o.intervention.ngo.name}: ${o.intervention.assistanceProvided}` : null },
                      { label: 'Follow-up', value: o.followUpRequired ? `Required${o.followUpDate ? ` by ${formatDate(o.followUpDate)}` : ''}` : 'Not required' },
                      ...(o.remainingNeeds ? [{ label: 'Remaining needs', value: o.remainingNeeds, wide: true }] : []),
                    ]} />
                    {o.documentIds.length > 0 && <div className="mt-3"><FileList files={files(o.documentIds)} /></div>}
                  </li>
                ))}
              </ol>
            )}
          </SectionCard>
          <SectionCard title="Escalation history" action={manage && <div className="flex gap-1.5"><Button size="sm" variant="outline" onClick={() => setNote('FOLLOW_UP')}>Add follow-up note</Button><Button size="sm" variant="outline" onClick={() => setNote('ALTERNATIVE_PROVIDER_REQUEST')}>Ask for alternative providers</Button></div>}>
            <History items={(r.escalationHistory ?? []).slice().reverse().map((n) => ({ id: n.id, label: <><span className="font-medium">{ESCALATION_NOTE_KIND[n.kind]}</span><span className="block whitespace-pre-line text-ink-muted">{n.note}</span></>, at: n.createdAt, by: n.author?.fullName }))} />
          </SectionCard>
        </div>
        <RequestTimeline request={r} />
      </div>
      {replyTo && <ReplyDialog requestId={r.id} referral={replyTo} onClose={() => setReplyTo(null)} />}
      {cancel && <CancelReferralDialog requestId={r.id} referral={cancel} onClose={() => setCancel(null)} />}
      {outcome && <OutcomeDialog request={r} onClose={() => setOutcome(false)} />}
      {note && <EscalationNoteDialog requestId={r.id} kind={note} onClose={() => setNote(null)} />}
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

export function CancelReferralDialog({ requestId, referral, onClose }: { requestId: string; referral: { id: string; ngo: { name: string } }; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const cancel = useActionMutation({
    mutationFn: () => cboReferralService.cancel(referral.id, reason),
    success: `Referral to ${referral.ngo.name} withdrawn`,
    invalidate: [[...cboKeys.requests, requestId], cboKeys.requests, ['cbo', 'referrals'], cboKeys.dashboard],
    onSuccess: onClose,
  });
  return (
    <ConfirmDialog open onOpenChange={(o) => !o && onClose()} pending={cancel.isPending} confirmDisabled={reason.trim().length < 5} tone="destructive" confirmLabel="Withdraw referral" onConfirm={() => cancel.mutate()}
      title={`Withdraw the referral to ${referral.ngo.name}?`} description="Only referrals the organisation has not yet accepted or declined can be withdrawn. The organisation is told why.">
      <div className="space-y-2">
        <Label htmlFor="cancel-reason">Reason</Label>
        <Textarea id="cancel-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
        <p className="text-xs text-ink-subtle">At least 5 characters.</p>
      </div>
    </ConfirmDialog>
  );
}

export function EscalationNoteDialog({ requestId, kind, onClose }: { requestId: string; kind: 'FOLLOW_UP' | 'ALTERNATIVE_PROVIDER_REQUEST'; onClose: () => void }) {
  const [note, setNote] = useState('');
  const save = useActionMutation({
    mutationFn: () => cboService.addEscalationNote(requestId, kind, note),
    success: kind === 'FOLLOW_UP' ? 'Follow-up note saved' : 'Request sent to the administrator',
    invalidate: [[...cboKeys.requests, requestId], ['cbo', 'escalations']],
    onSuccess: onClose,
  });
  return (
    <ConfirmDialog open onOpenChange={(o) => !o && onClose()} pending={save.isPending} confirmDisabled={note.trim().length < 10} confirmLabel={kind === 'FOLLOW_UP' ? 'Save note' : 'Send to administrator'} onConfirm={() => save.mutate()}
      title={kind === 'FOLLOW_UP' ? 'Add a follow-up note' : 'Ask for alternative providers'}
      description={kind === 'FOLLOW_UP' ? 'Record what you did to follow up. It stays in the request’s escalation history.' : 'The administrators are notified and can contact other organisations for this request.'}>
      <div className="space-y-2">
        <Label htmlFor="escalation-note">{kind === 'FOLLOW_UP' ? 'Note' : 'What is needed'}</Label>
        <Textarea id="escalation-note" rows={4} value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} />
        <p className="text-xs text-ink-subtle">At least 10 characters.</p>
      </div>
    </ConfirmDialog>
  );
}

const outcomeSchema = z.object({
  status: z.enum(['SUCCESSFULLY_SUPPORTED', 'PARTIALLY_SUPPORTED', 'UNRESOLVED', 'REFERRED_TO_ANOTHER_PROVIDER', 'CLOSED_WITH_EXPLANATION'], 'Choose the outcome'),
  interventionId: z.string(),
  assistanceReceived: z.string().trim().min(3, 'Describe the assistance received').max(2000),
  peopleSupported: z.string().trim().regex(/^\d+$/, 'Enter a whole number'),
  description: z.string().trim().min(10, 'Describe the outcome in at least 10 characters').max(4000),
  remainingNeeds: z.string().trim().max(2000),
  followUpRequired: z.boolean(),
  followUpDate: z.string(),
  confirmed: z.boolean().refine((v) => v, 'Confirm that you have checked this outcome'),
})
  .refine((v) => !v.followUpRequired || v.followUpDate, { message: 'Choose a follow-up date', path: ['followUpDate'] })
  .refine((v) => v.status === 'SUCCESSFULLY_SUPPORTED' || v.status === 'CLOSED_WITH_EXPLANATION' || v.remainingNeeds.length >= 5, { message: 'Describe the needs that remain', path: ['remainingNeeds'] });
type OutcomeValues = z.infer<typeof outcomeSchema>;

/** Records the CBO's confirmed outcome. Successful support needs a completed intervention; an accepted referral is not enough. */
function OutcomeDialog({ request, onClose }: { request: SupportRequestDetail; onClose: () => void }) {
  const interventions = request.referrals.flatMap((r) => (r.intervention ? [{ ...r.intervention, ngo: r.ngo }] : []));
  const completed = interventions.filter((i) => i.status === 'COMPLETED');
  const [documents, setDocuments] = useState<StoredFile[]>([]);
  const form = useForm<OutcomeValues>({
    resolver: zodResolver(outcomeSchema),
    defaultValues: { status: undefined, interventionId: completed[0]?.id ?? '', assistanceReceived: '', peopleSupported: String(request.peopleAffected), description: '', remainingNeeds: '', followUpRequired: false, followUpDate: '', confirmed: false },
  });
  const status = form.watch('status');
  const followUp = form.watch('followUpRequired');
  const save = useActionMutation({
    mutationFn: (v: OutcomeValues) => cboService.recordOutcome(request.id, {
      status: v.status, interventionId: v.interventionId || undefined, assistanceReceived: v.assistanceReceived, peopleSupported: Number(v.peopleSupported),
      description: v.description, remainingNeeds: v.remainingNeeds || undefined, followUpRequired: v.followUpRequired, followUpDate: v.followUpRequired ? v.followUpDate : undefined,
      documentIds: documents.map((d) => d.id), confirmed: true,
    }),
    success: (_o, v) => (v.status === 'SUCCESSFULLY_SUPPORTED' ? `${request.referenceNumber} resolved` : v.status === 'CLOSED_WITH_EXPLANATION' ? `${request.referenceNumber} closed` : 'Outcome recorded'),
    successDescription: (_o, v) => (v.status === 'SUCCESSFULLY_SUPPORTED' ? undefined : v.status === 'CLOSED_WITH_EXPLANATION' ? 'The administrator has been told why.' : 'The request stays open and the administrator has been alerted.'),
    invalidate: [cboKeys.requests, cboKeys.dashboard, ['cbo', 'outcomes']],
    onSuccess: onClose,
    onError: (err) => applyServerErrors(form, err),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Record the outcome</DialogTitle>
          <DialogDescription>Only you can confirm what this request achieved. Check with the people supported first.</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4">
            <SelectField control={form.control} name="status" label="Outcome" options={(Object.keys(OUTCOME_STATUS) as CaseOutcomeStatus[]).map((k) => ({
              value: k, label: k === 'SUCCESSFULLY_SUPPORTED' && completed.length === 0 ? `${OUTCOME_STATUS[k].label} (needs a completed intervention)` : OUTCOME_STATUS[k].label,
            }))} />
            {status === 'SUCCESSFULLY_SUPPORTED' && completed.length === 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 ring-1 ring-amber-100">No organisation has completed its intervention yet. An accepted referral is not an outcome.</p>}
            {interventions.length > 0 && (
              <SelectField control={form.control} name="interventionId" label="Related intervention" optional
                options={interventions.map((i) => ({ value: i.id, label: `${i.ngo.name}: ${i.assistanceProvided} (${i.status.toLowerCase().replaceAll('_', ' ')})` }))} />
            )}
            <TextField control={form.control} name="assistanceReceived" label="Assistance received" />
            <TextField control={form.control} name="peopleSupported" label="People supported" inputMode="numeric" className="sm:w-48" />
            <TextareaField control={form.control} name="description" label="Outcome description" rows={4} maxLength={4000} />
            <TextareaField control={form.control} name="remainingNeeds" label="Remaining needs" optional={status === 'SUCCESSFULLY_SUPPORTED' || status === 'CLOSED_WITH_EXPLANATION'} rows={2} maxLength={2000} />
            <FormField control={form.control} name="followUpRequired" render={({ field }) => (
              <FormItem className="flex items-center gap-2 space-y-0"><FormControl><Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} /></FormControl><FormLabel className="font-normal">Follow-up required</FormLabel></FormItem>
            )} />
            {followUp && <TextField control={form.control} name="followUpDate" label="Follow-up date" type="date" className="sm:w-56" />}
            <DocumentField purpose="CASE_OUTCOME" value={documents} onChange={setDocuments} label="Evidence" />
            <FormField control={form.control} name="confirmed" render={({ field }) => (
              <FormItem><div className="flex items-start gap-2"><FormControl><Checkbox checked={field.value} onCheckedChange={(v) => field.onChange(v === true)} className="mt-0.5" /></FormControl><FormLabel className="font-normal">I confirm this outcome was checked with the people supported.</FormLabel></div><FormMessage /></FormItem>
            )} />
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>Cancel</Button>
              <Button type="submit" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Record outcome</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
