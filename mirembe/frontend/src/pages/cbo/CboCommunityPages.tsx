// Community Intelligence (CBO only): local needs assessments and community trends. Both come from
// the CBO's own records and are labelled as CBO-reported information, never as official statistics.
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { ClipboardList, Loader2, Pencil, Plus, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { DetailList } from '@/components/common/DetailList';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { MetricStrip } from '@/components/dashboard/Metrics';
import { ColumnChart, HBarChart } from '@/components/charts/Charts';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import { DistrictField, SelectField, TextareaField, TextField, applyServerErrors, districtOptions } from '@/components/forms/fields';
import { DocumentField, FileList, useCan } from '@/components/cbo/CboParts';
import { CATEGORIES, categoryLabel } from '@/constants/categories';
import { URGENCY } from '@/constants/status';
import { OUTCOME_STATUS } from '@/constants/cbo';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { needsService } from '@/services/cboService';
import { ApiError } from '@/services/api';
import type { SupportCategory, Urgency } from '@/types/api';
import type { NeedsAssessment, StoredFile, TrendSeries } from '@/types/cbo';
import { formatDate, formatDateTime, formatNumber } from '@/utils/format';

export const NEEDS_DISCLAIMER = 'CBO-reported information, not official national statistics.';
const needsKeys = { all: ['cbo', 'needs-assessments'] as const };
const PRIORITIES = Object.keys(URGENCY) as Urgency[];

function Disclaimer() {
  return <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 ring-1 ring-amber-100">{NEEDS_DISCLAIMER}</p>;
}

// ---------------------------------------------------------------- List
export function CboNeedsAssessmentsPage() {
  const can = useCan();
  const list = useListState(['category', 'priority', 'district'] as const);
  const q = useQuery({
    queryKey: [...needsKeys.all, list.page, list.search, list.filters],
    queryFn: () => needsService.list({
      page: list.page, pageSize: list.pageSize, search: list.search || undefined, category: (list.filters.category || undefined) as SupportCategory | undefined,
      priority: (list.filters.priority || undefined) as Urgency | undefined, district: list.filters.district || undefined,
    }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<NeedsAssessment, unknown>[]>(() => [
    { header: 'Assessment', cell: ({ row }) => <div className="max-w-80 min-w-0"><Link to={`/cbo/needs-assessments/${row.original.id}`} className="font-medium text-ink hover:text-brand-700">{row.original.title}</Link><p className="text-xs text-ink-subtle">{formatDate(row.original.assessmentDate)}</p></div> },
    { header: 'Need', cell: ({ row }) => <CategoryTag category={row.original.category} short /> },
    { header: 'Location', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <div><p className="text-ink">{row.original.subcounty}</p><p className="text-xs text-ink-subtle">{row.original.district}</p></div> },
    { header: 'People affected (est.)', meta: { className: 'hidden lg:table-cell text-right' }, cell: ({ row }) => <span className="tabular">{row.original.estimatedAffected === null ? '—' : formatNumber(row.original.estimatedAffected)}</span> },
    { header: 'Priority', cell: ({ row }) => <StatusBadge meta={URGENCY[row.original.priority]} size="sm" /> },
  ], []);
  return (
    <>
      <PageHeader title="Local needs assessments" description="Needs your organisation has observed in its community."
        actions={can('NEEDS_MANAGE') && <Button asChild><Link to="/cbo/needs-assessments/new"><Plus /> New assessment</Link></Button>} />
      <Disclaimer />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search title or subcounty' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[
          { key: 'category', label: 'Needs', value: list.filters.category, options: CATEGORIES.map((c) => ({ value: c.value, label: c.label })), onChange: (v) => list.setFilter('category', v) },
          { key: 'priority', label: 'Priority', value: list.filters.priority, options: PRIORITIES.map((p) => ({ value: p, label: URGENCY[p].label })), onChange: (v) => list.setFilter('priority', v) },
          { key: 'district', label: 'Districts', value: list.filters.district, options: districtOptions, onChange: (v) => list.setFilter('district', v) },
        ]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(a) => `/cbo/needs-assessments/${a.id}`}
        empty={<EmptyState icon={ClipboardList} title={list.hasFilters ? 'Nothing matches' : 'No assessments recorded yet'} description="Record what you observe in your community: the need, where, how many people, and how you know." />} />
    </>
  );
}

// ---------------------------------------------------------------- Detail
export function CboNeedsAssessmentPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const can = useCan();
  const q = useQuery({ queryKey: [...needsKeys.all, id], queryFn: () => needsService.get(id) });
  const archive = useActionMutation({ mutationFn: () => needsService.archive(id), success: 'Assessment archived', invalidate: [needsKeys.all], onSuccess: () => navigate('/cbo/needs-assessments') });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Assessment not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const a = q.data;
  return (
    <>
      <PageHeader title={a.title} description={`${categoryLabel(a.category)} · ${a.subcounty}, ${a.district} · assessed ${formatDate(a.assessmentDate)}`}
        actions={can('NEEDS_MANAGE') && !a.archivedAt && <span className="flex gap-2"><Button asChild variant="outline"><Link to={`/cbo/needs-assessments/${a.id}/edit`}><Pencil /> Edit</Link></Button><Button variant="outline" disabled={archive.isPending} onClick={() => archive.mutate()}>Archive</Button></span>} />
      <Disclaimer />
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <SectionCard title="Assessment">
          <DetailList columns={2} items={[
            { label: 'Challenge observed', value: a.description, wide: true },
            { label: 'Priority', value: <StatusBadge meta={URGENCY[a.priority]} size="sm" /> },
            { label: 'Estimated people affected', value: a.estimatedAffected === null ? null : formatNumber(a.estimatedAffected) },
            { label: 'Age group', value: a.ageGroup },
            { label: 'Gender breakdown', value: a.genderBreakdown },
            { label: 'Parish / village', value: [a.parish, a.village].filter(Boolean).join(' · ') || null },
            { label: 'Evidence source', value: a.evidenceSource, wide: true },
            { label: 'Existing interventions', value: a.existingInterventions, wide: true },
            { label: 'Unmet needs', value: a.unmetNeeds, wide: true },
            { label: 'Recommended support', value: a.recommendedSupport, wide: true },
          ]} />
        </SectionCard>
        <div className="space-y-4">
          <SectionCard title="Documents"><FileList files={a.files} /></SectionCard>
          <SectionCard title="Recorded"><p className="text-sm text-ink-muted">{formatDateTime(a.createdAt)}{a.createdBy && ` by ${a.createdBy.fullName}`}</p></SectionCard>
          {(a.relatedPublished?.length ?? 0) > 0 && (
            <SectionCard title="Related published figures" description={a.relatedPublishedNote}>
              <ul className="space-y-2 text-sm">
                {a.relatedPublished?.map((item) => (
                  <li key={item.id}>
                    <a href={item.source.url} target="_blank" rel="noreferrer" className="font-medium text-brand-700 hover:underline">{item.title}</a>
                    <p className="text-xs text-ink-muted">{item.classificationLabel} · {item.geographicArea} · {item.dataPeriod} · {item.source.organization}</p>
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Form (new and edit)
const today = () => new Date().toISOString().slice(0, 10);
const schema = z.object({
  title: z.string().trim().min(5, 'Give the assessment a title').max(150),
  district: z.string().trim().min(2, 'District is required'),
  subcounty: z.string().trim().min(2, 'Subcounty is required').max(80),
  parish: z.string().trim().max(80),
  village: z.string().trim().max(80),
  assessmentDate: z.string().min(1, 'Choose the date').refine((v) => v <= today(), 'The assessment date cannot be in the future'),
  category: z.string().min(1, 'Choose the need'),
  description: z.string().trim().min(20, 'Describe the challenge in at least 20 characters').max(4000),
  estimatedAffected: z.string().trim().regex(/^\d*$/, 'Enter a whole number'),
  ageGroup: z.string().trim().max(80),
  genderBreakdown: z.string().trim().max(200),
  evidenceSource: z.string().trim().min(5, 'Say how you know (e.g. household visits, local leaders)').max(1000),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], 'Choose the priority'),
  existingInterventions: z.string().trim().max(2000),
  unmetNeeds: z.string().trim().min(5, 'Describe the unmet needs').max(2000),
  recommendedSupport: z.string().trim().min(5, 'Recommend the support needed').max(2000),
});
type Values = z.infer<typeof schema>;

export function CboNeedsAssessmentFormPage() {
  const { id } = useParams();
  const existing = useQuery({ queryKey: [...needsKeys.all, id], queryFn: () => needsService.get(id!), enabled: !!id });
  if (id && existing.isLoading) return <PageSkeleton />;
  if (id && (existing.error || !existing.data)) return <SectionCard><ErrorState error={existing.error} onRetry={() => void existing.refetch()} /></SectionCard>;
  return <NeedsForm existing={existing.data} />;
}

function NeedsForm({ existing }: { existing?: NeedsAssessment }) {
  const navigate = useNavigate();
  const [documents, setDocuments] = useState<StoredFile[]>(existing?.files ?? []);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: existing?.title ?? '', district: existing?.district ?? '', subcounty: existing?.subcounty ?? '', parish: existing?.parish ?? '', village: existing?.village ?? '',
      assessmentDate: existing?.assessmentDate.slice(0, 10) ?? '', category: existing?.category ?? '', description: existing?.description ?? '',
      estimatedAffected: existing?.estimatedAffected == null ? '' : String(existing.estimatedAffected), ageGroup: existing?.ageGroup ?? '', genderBreakdown: existing?.genderBreakdown ?? '',
      evidenceSource: existing?.evidenceSource ?? '', priority: existing?.priority, existingInterventions: existing?.existingInterventions ?? '',
      unmetNeeds: existing?.unmetNeeds ?? '', recommendedSupport: existing?.recommendedSupport ?? '',
    },
  });
  const save = useActionMutation({
    mutationFn: (v: Values) => {
      const input = {
        ...v, category: v.category as SupportCategory, parish: v.parish || undefined, village: v.village || undefined, ageGroup: v.ageGroup || undefined, genderBreakdown: v.genderBreakdown || undefined,
        existingInterventions: v.existingInterventions || undefined, estimatedAffected: v.estimatedAffected === '' ? undefined : Number(v.estimatedAffected),
        documentIds: documents.map((d) => d.id),
      };
      return existing ? needsService.update(existing.id, input) : needsService.create(input);
    },
    success: existing ? 'Assessment updated' : 'Assessment recorded',
    invalidate: [needsKeys.all, ['cbo', 'community-trends']],
    onSuccess: (a) => navigate(`/cbo/needs-assessments/${a.id}`),
    onError: (err) => applyServerErrors(form, err),
  });
  return (
    <>
      <PageHeader title={existing ? 'Edit needs assessment' : 'New needs assessment'} description="Record a need your organisation has observed. Do not include names or contact details of individuals." />
      <Disclaimer />
      <Form {...form}>
        <form onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4">
          <SectionCard title="Where and when">
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField control={form.control} name="title" label="Title" className="sm:col-span-2" />
              <DistrictField control={form.control} name="district" label="District" />
              <TextField control={form.control} name="subcounty" label="Subcounty" />
              <TextField control={form.control} name="parish" label="Parish" optional />
              <TextField control={form.control} name="village" label="Village" optional />
              <TextField control={form.control} name="assessmentDate" label="Assessment date" type="date" max={today()} />
            </div>
          </SectionCard>
          <SectionCard title="The need">
            <div className="grid gap-5 sm:grid-cols-2">
              <SelectField control={form.control} name="category" label="Category" options={CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} />
              <SelectField control={form.control} name="priority" label="Priority" options={PRIORITIES.map((p) => ({ value: p, label: URGENCY[p].label }))} />
              <TextareaField control={form.control} name="description" label="Challenge observed" rows={5} maxLength={4000} className="sm:col-span-2" />
              <TextField control={form.control} name="estimatedAffected" label="Estimated people affected" optional inputMode="numeric" />
              <TextField control={form.control} name="ageGroup" label="Age group" optional placeholder="e.g. 10–17 years" />
              <TextField control={form.control} name="genderBreakdown" label="Gender breakdown" optional placeholder="Only if you recorded it" />
              <TextareaField control={form.control} name="evidenceSource" label="Evidence source" rows={2} maxLength={1000} className="sm:col-span-2" description="How you know: household visits, local leaders, school records…" />
              <TextareaField control={form.control} name="existingInterventions" label="Existing interventions" optional rows={2} maxLength={2000} className="sm:col-span-2" />
              <TextareaField control={form.control} name="unmetNeeds" label="Unmet needs" rows={2} maxLength={2000} className="sm:col-span-2" />
              <TextareaField control={form.control} name="recommendedSupport" label="Recommended support" rows={2} maxLength={2000} className="sm:col-span-2" />
            </div>
            <div className="mt-5"><DocumentField purpose="NEEDS_ASSESSMENT" value={documents} onChange={setDocuments} /></div>
          </SectionCard>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => navigate(-1)} disabled={save.isPending}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} {existing ? 'Save changes' : 'Record assessment'}</Button>
          </div>
        </form>
      </Form>
    </>
  );
}

// ---------------------------------------------------------------- Community trends
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });

function SeriesCard({ series }: { series: TrendSeries }) {
  return (
    <SectionCard title={series.label} description={`${formatNumber(series.total)} in total`}>
      {series.enoughForTrend
        ? <ColumnChart data={series.points.map((p) => ({ label: monthLabel(p.month), value: p.count }))} height={200} name={series.label} />
        : <p className="py-6 text-center text-sm text-ink-muted">Not enough records to show a trend yet. A trend needs records in at least two different months.</p>}
    </SectionCard>
  );
}

export function CboCommunityTrendsPage() {
  const q = useQuery({ queryKey: ['cbo', 'community-trends'], queryFn: needsService.trends });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard>;
  const t = q.data;
  const b = t.breakdowns;
  const empty = Object.values(t.series).every((s) => s.total === 0);
  return (
    <>
      <PageHeader title="Community trends" description="Counts from your organisation’s own records on Mirembe, by month. No figures are estimated or projected." />
      <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 ring-1 ring-amber-100">{t.source} {NEEDS_DISCLAIMER} Counted {formatDateTime(t.generatedAt)}.</p>
      {empty ? (
        <SectionCard><EmptyState icon={TrendingUp} title="No records yet" description="Trends appear once your organisation has assigned reports, support requests, needs assessments or outcomes." /></SectionCard>
      ) : (
        <div className="space-y-4">
          <MetricStrip items={[
            { label: t.series.assignedReports.label, value: t.series.assignedReports.total },
            { label: t.series.supportRequests.label, value: t.series.supportRequests.total },
            { label: t.series.needsAssessments.label, value: t.series.needsAssessments.total },
            { label: t.series.caseOutcomes.label, value: t.series.caseOutcomes.total },
          ]} />
          <div className="grid gap-4 *:min-w-0 lg:grid-cols-2">
            <SeriesCard series={t.series.assignedReports} />
            <SeriesCard series={t.series.supportRequests} />
            <SeriesCard series={t.series.needsAssessments} />
            <SeriesCard series={t.series.caseOutcomes} />
          </div>
          <div className="grid gap-4 *:min-w-0 lg:grid-cols-2">
            <SectionCard title="Reports by need"><HBarChart data={b.reportsByCategory.map((x) => ({ label: categoryLabel(x.key), value: x.count }))} emptyMessage="No reports yet" /></SectionCard>
            <SectionCard title="Support requests by need"><HBarChart data={b.requestsByCategory.map((x) => ({ label: categoryLabel(x.key), value: x.count }))} emptyMessage="No requests yet" /></SectionCard>
            <SectionCard title="Assessed needs by category"><HBarChart data={b.assessmentsByCategory.map((x) => ({ label: categoryLabel(x.key), value: x.count }))} emptyMessage="No assessments yet" /></SectionCard>
            <SectionCard title="Assessed needs by subcounty"><HBarChart data={b.assessmentsBySubcounty.map((x) => ({ label: x.key, value: x.count }))} emptyMessage="No assessments yet" /></SectionCard>
            <SectionCard title="Assessed needs by priority"><HBarChart data={b.assessmentsByPriority.map((x) => ({ label: URGENCY[x.key].label, value: x.count }))} emptyMessage="No assessments yet" /></SectionCard>
            <SectionCard title="Outcomes"><HBarChart data={b.outcomesByStatus.map((x) => ({ label: OUTCOME_STATUS[x.key].label, value: x.count }))} emptyMessage="No outcomes yet" /></SectionCard>
          </div>
        </div>
      )}
    </>
  );
}
