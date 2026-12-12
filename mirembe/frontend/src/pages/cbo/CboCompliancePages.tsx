// Reports and Compliance (CBO): activity reports, financial reports, work plans and budgets, and
// annual returns. Mirembe stores and tracks them; it never files them with a government authority.
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { BellRing, FileText, Loader2, Pencil, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DetailList } from '@/components/common/DetailList';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import { DocumentField, FileList, History, useCan } from '@/components/cbo/CboParts';
import { COMPLIANCE_NOTICE, COMPLIANCE_STATUS, COMPLIANCE_TYPE, actionLabel } from '@/constants/cbo';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { complianceService } from '@/services/cboService';
import { ApiError } from '@/services/api';
import type { ComplianceReport, ComplianceReportStatus, ComplianceReportType, StoredFile } from '@/types/cbo';
import { formatDate, formatDateTime } from '@/utils/format';

const complianceKeys = { all: ['cbo', 'compliance'] as const };
const TYPES = Object.keys(COMPLIANCE_TYPE) as ComplianceReportType[];
const money = (v: string | null | undefined) => (v == null ? null : `UGX ${Number(v).toLocaleString()}`);
const period = (r: Pick<ComplianceReport, 'periodStart' | 'periodEnd'>) => `${formatDate(r.periodStart)} – ${formatDate(r.periodEnd)}`;

function Notice() {
  return <p className="mb-4 rounded-lg bg-mist-50 p-3 text-sm text-ink-muted ring-1 ring-mist-200">{COMPLIANCE_NOTICE}</p>;
}

function Reminders() {
  const q = useQuery({ queryKey: [...complianceKeys.all, 'reminders'], queryFn: complianceService.reminders, staleTime: 5 * 60_000 });
  if (!q.data?.length) return null;
  return (
    <div className="mb-4 flex gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 ring-1 ring-amber-100">
      <BellRing className="size-5 shrink-0" aria-hidden />
      <ul className="space-y-0.5">
        {q.data.map((r) => (
          <li key={r.type}><span className="font-medium">{r.label} due.</span> {r.lastPeriodEnd ? `The last one covered a period ending ${formatDate(r.lastPeriodEnd)}.` : 'None has been recorded yet.'}</li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- Lists
export function CboComplianceListPage({ type }: { type?: ComplianceReportType }) {
  const can = useCan();
  const list = useListState(['status', 'type'] as const);
  const shownType = type ?? ((list.filters.type || undefined) as ComplianceReportType | undefined);
  const q = useQuery({
    queryKey: [...complianceKeys.all, type ?? 'all', list.page, list.filters],
    queryFn: () => complianceService.list({ page: list.page, pageSize: list.pageSize, type: shownType, status: (list.filters.status || undefined) as ComplianceReportStatus | undefined }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<ComplianceReport, unknown>[]>(() => [
    { header: 'Title', cell: ({ row }) => <div><Link to={`/cbo/compliance/${row.original.id}`} className="font-medium text-ink hover:text-brand-700">{row.original.title}</Link>{!type && <p className="text-xs text-ink-subtle">{COMPLIANCE_TYPE[row.original.type].label}</p>}</div> },
    { header: 'Period', cell: ({ row }) => <span className="text-ink-muted">{period(row.original)}</span> },
    { header: 'Submitted', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{row.original.submittedAt ? formatDate(row.original.submittedAt) : '—'}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={COMPLIANCE_STATUS[row.original.status]} size="sm" /> },
  ], [type]);
  const meta = type ? COMPLIANCE_TYPE[type] : null;
  return (
    <>
      <PageHeader title={meta?.plural ?? 'Reports and compliance'} description={meta?.description ?? 'Every report your organisation has stored on Mirembe.'}
        actions={can('COMPLIANCE_MANAGE') && <Button asChild><Link to={`/cbo/compliance/new${type ? `?type=${type}` : ''}`}><Plus /> New {meta ? meta.label.toLowerCase() : 'report'}</Link></Button>} />
      <Notice />
      <Reminders />
      <TableToolbar hasFilters={list.hasFilters} onClear={list.clear}
        filters={[
          ...(type ? [] : [{ key: 'type', label: 'Types', value: list.filters.type, options: TYPES.map((t) => ({ value: t, label: COMPLIANCE_TYPE[t].label })), onChange: (v: string) => list.setFilter('type', v) }]),
          { key: 'status', label: 'Statuses', value: list.filters.status, options: (Object.keys(COMPLIANCE_STATUS) as ComplianceReportStatus[]).map((s) => ({ value: s, label: COMPLIANCE_STATUS[s].label })), onChange: (v: string) => list.setFilter('status', v) },
        ]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => `/cbo/compliance/${r.id}`}
        empty={<EmptyState icon={FileText} title={list.hasFilters ? 'Nothing matches' : 'Nothing stored yet'} description="Store each report with its supporting documents. Drafts stay private to your organisation until you submit them." />} />
    </>
  );
}
export const CboActivityReportsPage = () => <CboComplianceListPage type="ACTIVITY_REPORT" />;
export const CboFinancialReportsPage = () => <CboComplianceListPage type="FINANCIAL_REPORT" />;
export const CboWorkPlansPage = () => <CboComplianceListPage type="WORK_PLAN_BUDGET" />;
export const CboAnnualReturnsPage = () => <CboComplianceListPage type="ANNUAL_RETURN" />;

// ---------------------------------------------------------------- Detail
export function CboComplianceDetailPage() {
  const { id = '' } = useParams();
  const can = useCan();
  const q = useQuery({ queryKey: [...complianceKeys.all, id], queryFn: () => complianceService.get(id) });
  const [submitting, setSubmitting] = useState(false);
  const submit = useActionMutation({
    mutationFn: () => complianceService.update(id, { submit: true }),
    success: 'Submitted to Mirembe', successDescription: 'The administrators can now review it.', invalidate: [complianceKeys.all], onSuccess: () => setSubmitting(false),
  });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Report not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const r = q.data;
  const editable = can('COMPLIANCE_MANAGE') && (r.status === 'DRAFT' || r.status === 'CHANGES_REQUESTED');
  return (
    <>
      <PageHeader title={r.title} description={`${COMPLIANCE_TYPE[r.type].label} · ${period(r)}`}
        actions={<>
          <StatusBadge meta={COMPLIANCE_STATUS[r.status]} />
          {editable && <Button asChild variant="outline"><Link to={`/cbo/compliance/${r.id}/edit`}><Pencil /> Edit</Link></Button>}
          {editable && <Button onClick={() => setSubmitting(true)}>Submit</Button>}
        </>} />
      <Notice />
      {r.status === 'CHANGES_REQUESTED' && r.reviewNote && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-100"><span className="font-medium">Changes requested:</span> {r.reviewNote}</p>}
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <SectionCard title="Report">
            <DetailList columns={2} items={[
              { label: 'Summary', value: r.summary, wide: true },
              { label: 'Total income', value: money(r.totalIncome) },
              { label: 'Total expenditure', value: money(r.totalExpenditure) },
              { label: 'Budget', value: money(r.budgetAmount) },
              { label: 'Created', value: `${formatDateTime(r.createdAt)}${r.createdBy ? ` by ${r.createdBy.fullName}` : ''}` },
              { label: 'Submitted', value: r.submittedAt ? formatDateTime(r.submittedAt) : null },
              { label: 'Reviewed', value: r.reviewedAt ? `${formatDateTime(r.reviewedAt)}${r.reviewedBy ? ` by ${r.reviewedBy.fullName}` : ''}` : null },
              ...(r.reviewNote && r.status !== 'CHANGES_REQUESTED' ? [{ label: 'Review note', value: r.reviewNote, wide: true }] : []),
            ]} />
          </SectionCard>
          <SectionCard title="History"><History items={(r.history ?? []).map((h) => ({ id: h.id, label: actionLabel(h.action), at: h.createdAt, by: h.actor?.fullName }))} /></SectionCard>
        </div>
        <SectionCard title="Documents"><FileList files={r.files} /></SectionCard>
      </div>
      {submitting && (
        <ConfirmSubmit pending={submit.isPending} onCancel={() => setSubmitting(false)} onConfirm={() => submit.mutate()} />
      )}
    </>
  );
}

function ConfirmSubmit({ pending, onCancel, onConfirm }: { pending: boolean; onCancel: () => void; onConfirm: () => void }) {
  return (
    <ConfirmDialog open onOpenChange={(o) => !o && onCancel()} pending={pending} confirmLabel="Submit" onConfirm={onConfirm}
      title="Submit this report to Mirembe?" description={`Mirembe administrators will be able to review it, and you cannot edit it unless they request changes. ${COMPLIANCE_NOTICE}`} />
  );
}

// ---------------------------------------------------------------- Form
const schema = z.object({
  type: z.enum(['ACTIVITY_REPORT', 'FINANCIAL_REPORT', 'WORK_PLAN_BUDGET', 'ANNUAL_RETURN']),
  title: z.string().trim().min(5, 'Give the report a title').max(150),
  periodStart: z.string().min(1, 'Choose the start date'),
  periodEnd: z.string().min(1, 'Choose the end date'),
  summary: z.string().trim().max(6000),
  totalIncome: z.string().trim().regex(/^\d*(\.\d{0,2})?$/, 'Enter an amount'),
  totalExpenditure: z.string().trim().regex(/^\d*(\.\d{0,2})?$/, 'Enter an amount'),
  budgetAmount: z.string().trim().regex(/^\d*(\.\d{0,2})?$/, 'Enter an amount'),
}).refine((v) => !v.periodStart || !v.periodEnd || v.periodEnd >= v.periodStart, { message: 'The period must end after it starts', path: ['periodEnd'] });
type Values = z.infer<typeof schema>;

export function CboComplianceFormPage() {
  const { id } = useParams();
  const existing = useQuery({ queryKey: [...complianceKeys.all, id], queryFn: () => complianceService.get(id!), enabled: !!id });
  if (id && existing.isLoading) return <PageSkeleton />;
  if (id && (existing.error || !existing.data)) return <SectionCard><ErrorState error={existing.error} onRetry={() => void existing.refetch()} /></SectionCard>;
  return <ComplianceForm existing={existing.data} />;
}

function ComplianceForm({ existing }: { existing?: ComplianceReport }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialType = (existing?.type ?? (TYPES.includes(params.get('type') as ComplianceReportType) ? params.get('type') : 'ACTIVITY_REPORT')) as ComplianceReportType;
  const [documents, setDocuments] = useState<StoredFile[]>(existing?.files ?? []);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      type: initialType, title: existing?.title ?? '', periodStart: existing?.periodStart.slice(0, 10) ?? '', periodEnd: existing?.periodEnd.slice(0, 10) ?? '',
      summary: existing?.summary ?? '', totalIncome: existing?.totalIncome ?? '', totalExpenditure: existing?.totalExpenditure ?? '', budgetAmount: existing?.budgetAmount ?? '',
    },
  });
  const type = form.watch('type');
  const save = useActionMutation({
    mutationFn: ({ v, submit }: { v: Values; submit: boolean }) => {
      const num = (x: string) => (x === '' ? undefined : Number(x));
      const input = {
        type: v.type, title: v.title, periodStart: v.periodStart, periodEnd: v.periodEnd, summary: v.summary || undefined,
        totalIncome: num(v.totalIncome), totalExpenditure: num(v.totalExpenditure), budgetAmount: num(v.budgetAmount), documentIds: documents.map((d) => d.id), submit,
      };
      return existing ? complianceService.update(existing.id, input) : complianceService.create(input);
    },
    success: (_r, { submit }) => (submit ? 'Submitted to Mirembe' : 'Draft saved'),
    invalidate: [complianceKeys.all],
    onSuccess: (r) => navigate(`/cbo/compliance/${r.id}`),
    onError: (err) => applyServerErrors(form, err),
  });
  return (
    <>
      <PageHeader title={existing ? `Edit ${COMPLIANCE_TYPE[type].label.toLowerCase()}` : `New ${COMPLIANCE_TYPE[type].label.toLowerCase()}`} description={COMPLIANCE_TYPE[type].description} />
      <Notice />
      <SectionCard>
        <Form {...form}>
          <form onSubmit={form.handleSubmit((v) => save.mutate({ v, submit: false }))} noValidate className="space-y-5">
            {!existing && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Type">
                {TYPES.map((t) => (
                  <Button key={t} type="button" size="sm" variant={type === t ? 'default' : 'outline'} aria-pressed={type === t} onClick={() => form.setValue('type', t)}>{COMPLIANCE_TYPE[t].label}</Button>
                ))}
              </div>
            )}
            <TextField control={form.control} name="title" label="Title" />
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField control={form.control} name="periodStart" label="Period start" type="date" />
              <TextField control={form.control} name="periodEnd" label="Period end" type="date" />
            </div>
            <TextareaField control={form.control} name="summary" label="Summary" optional rows={5} maxLength={6000} />
            {type === 'FINANCIAL_REPORT' && (
              <div className="grid gap-5 sm:grid-cols-2">
                <TextField control={form.control} name="totalIncome" label="Total income (UGX)" optional inputMode="decimal" />
                <TextField control={form.control} name="totalExpenditure" label="Total expenditure (UGX)" optional inputMode="decimal" />
              </div>
            )}
            {type === 'WORK_PLAN_BUDGET' && <TextField control={form.control} name="budgetAmount" label="Budget (UGX)" optional inputMode="decimal" className="sm:w-1/2" />}
            <DocumentField purpose="COMPLIANCE" value={documents} onChange={setDocuments} />
            <div className="flex flex-wrap justify-end gap-2 border-t border-mist-200 pt-5">
              <Button type="button" variant="outline" onClick={() => navigate(-1)} disabled={save.isPending}>Cancel</Button>
              <Button type="submit" variant="outline" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Save draft</Button>
              <Button type="button" disabled={save.isPending} onClick={form.handleSubmit((v) => save.mutate({ v, submit: true }))}>Save and submit</Button>
            </div>
          </form>
        </Form>
      </SectionCard>
    </>
  );
}
