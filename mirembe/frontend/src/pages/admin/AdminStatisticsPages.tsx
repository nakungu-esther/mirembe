// National social statistics management. Administrators only (the API refuses everyone else).
// CBOs can see a statistic after its source has been verified. Any later
// edit sends it back for review. Mirembe's own platform figures are never entered here.
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Archive, BarChart3, CheckCircle2, ExternalLink, Loader2, Pencil, Plus, RefreshCw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DetailList } from '@/components/common/DetailList';
import { MetricStrip } from '@/components/dashboard/Metrics';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { TableToolbar } from '@/components/tables/TableToolbar';
import {
  GEOGRAPHIC_LEVELS, STATISTIC_CATEGORIES, STATISTIC_STATUS, STATISTIC_UNITS, VALUE_QUALIFIERS, formatStatisticValue, statisticCategoryLabel,
} from '@/constants/statistics';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { ApiError } from '@/services/api';
import { statisticsKeys, statisticsService } from '@/services/statisticsService';
import type {
  AdminStatistic, GeographicLevel, StatisticCategory, StatisticInput, StatisticUnit, StatisticValueQualifier, StatisticVerificationStatus,
} from '@/types/statistics';
import { formatDate, formatDateTime } from '@/utils/format';

// ---------------------------------------------------------------- list

import type { ReviewCandidate } from './AdminStatisticsIngestionPage';

/** /admin/statistics */
export function AdminStatisticsPage() {
  const list = useListState(['status', 'category', 'outdated'] as const);
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: [...statisticsKeys.admin(), 'list', list.page, list.search, list.filters],
    queryFn: () => statisticsService.adminList({
      page: list.page, pageSize: list.pageSize, search: list.search || undefined,
      status: (list.filters.status || undefined) as StatisticVerificationStatus | undefined,
      category: (list.filters.category || undefined) as StatisticCategory | undefined,
      outdated: list.filters.outdated === 'true' ? true : undefined,
    }),
    placeholderData: (prev) => prev,
  });
  const counts = q.data?.meta.countsByStatus ?? {};
  const columns: ColumnDef<AdminStatistic>[] = [
    { header: 'Statistic', cell: ({ row: { original: s } }) => (
      <div className="min-w-0 max-w-md">
        <Link to={`/admin/statistics/${s.id}`} className="font-semibold text-brand-700 hover:underline">{s.title}</Link>
        <p className="truncate text-xs text-ink-muted">{s.geographicArea}{s.breakdownValue ? ` · ${s.breakdownValue}` : ''} · {s.populationGroup}</p>
      </div>
    ) },
    { header: 'Value', cell: ({ row: { original: s } }) => <span className="tabular font-semibold whitespace-nowrap">{formatStatisticValue(s)}</span> },
    { header: 'Data period', cell: ({ row: { original: s } }) => (
      <span className="text-sm whitespace-nowrap">{s.dataPeriod}{s.outdated && <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">Dated</span>}</span>
    ) },
    { header: 'Source', cell: ({ row: { original: s } }) => <span className="line-clamp-2 max-w-56 text-sm text-ink-muted">{s.source.organization} ({s.source.publicationYear})</span> },
    { header: 'Status', cell: ({ row: { original: s } }) => (
      <div className="space-y-1">
        <StatusBadge meta={STATISTIC_STATUS[s.verificationStatus]} size="sm" />
        {s.lastVerifiedAt && <p className="text-xs text-ink-muted">Checked {formatDate(s.lastVerifiedAt)}</p>}
      </div>
    ) },
  ];
  return (
    <>
      <PageHeader title="Social statistics" description="Review source evidence before making figures visible in the CBO workspace."
        actions={<Button onClick={() => setAdding(true)}><Plus /> Add statistic</Button>} />
      <div className="mb-4"><Button variant="outline" asChild><Link to="/admin/statistics/ingestion">Manage sources and imports</Link></Button></div>
      <MetricStrip className="mb-5" items={[
        { label: 'Awaiting review', value: counts.PENDING_REVIEW ?? 0, hint: 'Awaiting source review' },
        { label: 'Verified', value: counts.VERIFIED ?? 0, hint: 'Visible to CBOs' },
        { label: 'Rejected', value: counts.REJECTED ?? 0 },
        { label: 'Archived', value: counts.ARCHIVED ?? 0 },
      ]} />
      <TableToolbar search={{ value: list.search, onChange: list.setSearch, placeholder: 'Search title, area, population or source' }} hasFilters={list.hasFilters} onClear={list.clear}
        filters={[
          { key: 'status', label: 'Any status', value: list.filters.status, options: Object.entries(STATISTIC_STATUS).map(([v, m]) => ({ value: v, label: m.label })), onChange: (v) => list.setFilter('status', v) },
          { key: 'category', label: 'All categories', value: list.filters.category, options: STATISTIC_CATEGORIES, onChange: (v) => list.setFilter('category', v) },
          { key: 'outdated', label: 'Any data year', value: list.filters.outdated, options: [{ value: 'true', label: 'Dated (over 5 years old)' }], onChange: (v) => list.setFilter('outdated', v) },
        ]} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        empty={<EmptyState icon={BarChart3} title={list.hasFilters ? 'No statistics match' : 'No statistics yet'}
          description={list.hasFilters ? 'Try a different filter.' : 'Add a published figure with a link to its source document.'} />} />
      {adding && <StatisticFormDialog onClose={() => setAdding(false)} onSaved={(s) => navigate(`/admin/statistics/${s.id}`)} />}
    </>
  );
}

// ---------------------------------------------------------------- detail

/** /admin/statistics/:id — source details, review, edit, replace and archive. */
export function AdminStatisticDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: [...statisticsKeys.admin(), 'detail', id], queryFn: () => statisticsService.adminGet(id) });
  const [dialog, setDialog] = useState<null | 'verify' | 'reject' | 'edit' | 'replace' | 'archive'>(null);
  const navigate = useNavigate();
  if (q.isLoading) return <PageSkeleton />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const s = q.data;
  const open = s.verificationStatus !== 'ARCHIVED';
  return (
    <>
      <PageHeader eyebrow={statisticCategoryLabel(s.category)} title={s.title} description={s.description}
        actions={open && (
          <>
            {(s.verificationStatus === 'PENDING_REVIEW' || s.verificationStatus === 'VERIFIED') && (
              <Button onClick={() => setDialog('verify')}><CheckCircle2 /> {s.verificationStatus === 'VERIFIED' ? 'Re-verify' : 'Verify'}</Button>
            )}
            {s.verificationStatus === 'PENDING_REVIEW' && <Button variant="outline" onClick={() => setDialog('reject')}><XCircle /> Reject</Button>}
            <Button variant="outline" onClick={() => setDialog('edit')}><Pencil /> Edit</Button>
            {s.verificationStatus === 'VERIFIED' && !s.supersededBy && <Button variant="outline" onClick={() => setDialog('replace')}><RefreshCw /> Add newer figure</Button>}
            <Button variant="ghost" onClick={() => setDialog('archive')}><Archive /> Archive</Button>
          </>
        )} />

      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          <SectionCard title="Figure">
            <p className="tabular text-3xl font-bold text-brand-800">{formatStatisticValue(s)}</p>
            <DetailList className="mt-5" items={[
              { label: 'Indicator code', value: <code className="text-sm">{s.indicatorCode}</code> },
              { label: 'Unit', value: STATISTIC_UNITS[s.unit] },
              { label: 'Geographic level', value: GEOGRAPHIC_LEVELS[s.geographicLevel] },
              { label: 'Area', value: `${s.geographicArea}, ${s.country}` },
              { label: 'Population group', value: s.populationGroup, wide: true },
              { label: 'Age range', value: s.ageRange },
              { label: 'Breakdown', value: s.breakdownDimension ? `${s.breakdownDimension}: ${s.breakdownValue}` : null },
              { label: 'Data period', value: <>{s.dataPeriod}{s.outdated && <span className="ml-2 text-xs font-medium text-amber-800">Dated (over 5 years old)</span>}</> },
              { label: 'Data year / published', value: `${s.dataYear} / ${s.publicationYear}` },
              { label: 'Methodology', value: s.methodology, wide: true },
              { label: 'Caveats', value: s.caveats, wide: true },
              { label: 'Headline figure', value: s.isHeadline ? 'Yes' : 'No' },
            ]} />
          </SectionCard>
          <SectionCard title="Change history">
            {s.history.length === 0 ? <p className="text-sm text-ink-muted">No recorded changes.</p> : (
              <ol className="space-y-2 text-sm">
                {s.history.map((h) => (
                  <li key={h.id} className="flex flex-wrap justify-between gap-2 border-b border-mist-100 pb-2 last:border-0">
                    <span><span className="font-medium text-ink">{h.action.replace('statistic.', '').replace(/^\w/, (c) => c.toUpperCase())}</span>{h.actor && <span className="text-ink-muted"> by {h.actor.fullName}</span>}</span>
                    <span className="text-xs text-ink-subtle">{formatDateTime(h.createdAt)}</span>
                  </li>
                ))}
              </ol>
            )}
          </SectionCard>
        </div>
        <div className="space-y-5">
          <SectionCard title="Review">
            <div className="space-y-3 text-sm">
              <StatusBadge meta={STATISTIC_STATUS[s.verificationStatus]} />
              <p className="text-ink-muted">{s.lastVerifiedAt ? <>Last checked against the source on <span className="font-medium text-ink">{formatDateTime(s.lastVerifiedAt)}</span>{s.reviewedBy && <> by {s.reviewedBy.fullName}</>}.</> : 'Never verified.'}</p>
              {s.reviewNote && <p className="rounded-lg bg-mist-50 p-3 text-ink-muted">{s.reviewNote}</p>}
              {s.archiveReason && <p className="text-ink-muted">Archived {formatDate(s.archivedAt)}: {s.archiveReason}</p>}
              {s.supersededBy && <p className="text-ink-muted">Replacement: <Link className="font-medium text-brand-700 hover:underline" to={`/admin/statistics/${s.supersededBy.id}`}>{s.supersededBy.title} ({s.supersededBy.dataPeriod})</Link> · {STATISTIC_STATUS[s.supersededBy.verificationStatus].label}</p>}
              {s.supersedes.map((o) => <p key={o.id} className="text-ink-muted">Replaces <Link className="font-medium text-brand-700 hover:underline" to={`/admin/statistics/${o.id}`}>{o.title} ({o.dataPeriod})</Link>, which is archived when this one is verified.</p>)}
            </div>
          </SectionCard>
          <SectionCard title="Source">
            <div className="space-y-2 text-sm">
              <p className="font-medium text-ink">{s.source.title}</p>
              <p className="text-ink-muted">{s.source.organization} · {s.source.publicationYear}</p>
              {s.sourceLocation && <p className="text-ink-muted">Where in the source: <span className="text-ink">{s.sourceLocation}</span></p>}
              <a href={s.source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold break-all text-brand-700 hover:underline">
                Open source document <ExternalLink className="size-3.5 shrink-0" aria-hidden />
              </a>
              <p className="text-xs break-all text-ink-subtle">{s.source.url}</p>
            </div>
          </SectionCard>
        </div>
      </div>

      {dialog === 'verify' && <VerifyDialog statistic={s} onClose={() => setDialog(null)} />}
      {dialog === 'reject' && <ReasonDialog statistic={s} kind="reject" onClose={() => setDialog(null)} />}
      {dialog === 'archive' && <ReasonDialog statistic={s} kind="archive" onClose={() => setDialog(null)} />}
      {dialog === 'edit' && <StatisticFormDialog statistic={s} onClose={() => setDialog(null)} />}
      {dialog === 'replace' && <StatisticFormDialog replacing={s} onClose={() => setDialog(null)} onSaved={(n) => navigate(`/admin/statistics/${n.id}`)} />}
    </>
  );
}

const invalidateAll = [statisticsKeys.all];

function VerifyDialog({ statistic: s, onClose }: { statistic: AdminStatistic; onClose: () => void }) {
  const [checked, setChecked] = useState(false);
  const [note, setNote] = useState('');
  const verify = useActionMutation({
    mutationFn: () => statisticsService.review(s.id, { decision: 'VERIFY', sourceChecked: true, note: note.trim() || undefined }),
    success: 'Statistic verified', successDescription: 'CBOs can now view this statistic.', invalidate: invalidateAll, onSuccess: onClose,
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !verify.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Verify this statistic</DialogTitle>
          <DialogDescription>Open the source and find <span className="font-semibold text-ink">{formatStatisticValue(s)}</span> for {s.populationGroup.toLowerCase()} ({s.dataPeriod}){s.sourceLocation ? ` in ${s.sourceLocation}` : ''}.</DialogDescription>
        </DialogHeader>
        <a href={s.source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
          Open {s.source.title} <ExternalLink className="size-3.5" aria-hidden />
        </a>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={checked} onCheckedChange={(v) => setChecked(v === true)} className="mt-0.5" />
          <span>I opened the source document and the figure, period, population and area match what it says.</span>
        </label>
        <div className="space-y-1.5">
          <Label htmlFor="verify-note">Note (optional)</Label>
          <Textarea id="verify-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={verify.isPending}>Cancel</Button>
          <Button onClick={() => verify.mutate()} disabled={!checked || verify.isPending}>{verify.isPending && <Loader2 className="animate-spin" />} Verify</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReasonDialog({ statistic: s, kind, onClose }: { statistic: AdminStatistic; kind: 'reject' | 'archive'; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const act = useActionMutation({
    mutationFn: () => (kind === 'reject' ? statisticsService.review(s.id, { decision: 'REJECT', note: reason.trim() }) : statisticsService.archive(s.id, reason.trim())),
    success: kind === 'reject' ? 'Statistic rejected' : 'Statistic archived', invalidate: invalidateAll, onSuccess: onClose,
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !act.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{kind === 'reject' ? 'Reject this statistic' : 'Archive this statistic'}</DialogTitle>
          <DialogDescription>{kind === 'reject' ? 'Say what did not match the source, so it can be corrected.' : 'The figure will be removed from the CBO workspace. Its record and history are kept.'}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="reason">Reason</Label>
          <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={kind === 'reject' ? 1000 : 500} rows={3} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={act.isPending}>Cancel</Button>
          <Button variant={kind === 'reject' ? 'destructive' : 'default'} onClick={() => act.mutate()} disabled={reason.trim().length < 5 || act.isPending}>
            {act.isPending && <Loader2 className="animate-spin" />} {kind === 'reject' ? 'Reject' : 'Archive'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- add / edit / replace

type FormState = Omit<StatisticInput, 'value' | 'dataYear' | 'publicationYear' | 'source' | 'supersedesId' | 'ageRange' | 'breakdownDimension' | 'breakdownValue' | 'sourceLocation' | 'caveats'> & {
  value: string; dataYear: string; publicationYear: string; ageRange: string; breakdownDimension: string; breakdownValue: string; sourceLocation: string; caveats: string;
  sourceOrganization: string; sourceTitle: string; sourceUrl: string; sourcePublicationYear: string;
};

function initialState(from?: AdminStatistic, replacing?: AdminStatistic): FormState {
  const s = from ?? replacing;
  return {
    title: s?.title ?? '', description: s?.description ?? '', category: s?.category ?? 'EDUCATION', indicatorCode: s?.indicatorCode ?? '',
    value: from ? String(from.value) : '', valueQualifier: s?.valueQualifier ?? 'EXACT', unit: s?.unit ?? 'PERCENT', country: s?.country ?? 'Uganda',
    geographicLevel: s?.geographicLevel ?? 'NATIONAL', geographicArea: s?.geographicArea ?? '', populationGroup: s?.populationGroup ?? '',
    ageRange: s?.ageRange ?? '', breakdownDimension: s?.breakdownDimension ?? '', breakdownValue: s?.breakdownValue ?? '',
    dataPeriod: from?.dataPeriod ?? '', dataYear: from ? String(from.dataYear) : '', publicationYear: from ? String(from.publicationYear) : '',
    sourceLocation: from?.sourceLocation ?? '', methodology: s?.methodology ?? '', caveats: s?.caveats ?? '', isHeadline: s?.isHeadline ?? false,
    sourceOrganization: from?.source.organization ?? '', sourceTitle: from?.source.title ?? '', sourceUrl: from?.source.url ?? '',
    sourcePublicationYear: from?.source.publicationYear?.toString() ?? '',
  };
}

function toInput(f: FormState): StatisticInput {
  const opt = (v: string) => (v.trim() ? v.trim() : null);
  return {
    title: f.title.trim(), description: f.description.trim(), category: f.category, indicatorCode: f.indicatorCode.trim().toUpperCase(),
    value: Number(f.value), valueQualifier: f.valueQualifier, unit: f.unit, country: f.country.trim(), geographicLevel: f.geographicLevel,
    geographicArea: f.geographicArea.trim(), populationGroup: f.populationGroup.trim(), ageRange: opt(f.ageRange),
    breakdownDimension: opt(f.breakdownDimension), breakdownValue: opt(f.breakdownValue), dataPeriod: f.dataPeriod.trim(),
    dataYear: Number(f.dataYear), publicationYear: Number(f.publicationYear), sourceLocation: opt(f.sourceLocation), methodology: f.methodology.trim(),
    caveats: opt(f.caveats), isHeadline: f.isHeadline,
    source: { organization: f.sourceOrganization.trim(), title: f.sourceTitle.trim(), url: f.sourceUrl.trim(), publicationYear: Number(f.sourcePublicationYear || f.publicationYear) },
  };
}

/** Add a statistic, edit one (which sends it back for review), or add a newer figure replacing one. */
export function StatisticFormDialog({ statistic, replacing, candidate, onClose, onSaved }: {
  statistic?: AdminStatistic; replacing?: AdminStatistic; candidate?: ReviewCandidate; onClose: () => void; onSaved?: (s: AdminStatistic) => void;
}) {
  const [f, setF] = useState<FormState>(() => {
    const initial = initialState(statistic, replacing);
    if (!candidate) return initial;
    const source = candidate.publication;
    return { ...initial, value: candidate.value ?? '', unit: candidate.unit ?? initial.unit,
      category: candidate.suggestedCategory ?? initial.category, sourceLocation: candidate.sourceLocation,
      sourceOrganization: source.organization, sourceTitle: source.title, sourceUrl: source.url,
      publicationYear: source.publicationYear?.toString() ?? '', sourcePublicationYear: source.publicationYear?.toString() ?? '' };
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((p) => ({ ...p, [k]: v }));
  const save = useActionMutation({
    mutationFn: () => {
      const input = toInput(f);
      if (statistic) return statisticsService.update(statistic.id, input);
      return statisticsService.create({ ...input, ...(replacing ? { supersedesId: replacing.id } : {}), ...(candidate ? { candidateId: candidate.id } : {}) });
    },
    success: statistic ? 'Changes saved' : 'Statistic added',
    successDescription: 'It is ready for verification before appearing in the CBO workspace.',
    invalidate: [...invalidateAll, ['statistics', 'ingestion']],
    onSuccess: (s) => { onClose(); onSaved?.(s); },
    onError: (err) => {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors);
        setFormError(err.message);
        return true;
      }
      return false;
    },
  });
  const field = (k: string) => errors[k] ?? errors[`source.${k}`];
  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{statistic ? 'Edit statistic' : replacing ? 'Add a newer figure' : 'Add a statistic'}</DialogTitle>
          <DialogDescription>
            {statistic?.verificationStatus === 'VERIFIED' ? 'Saving changes sends this figure back for verification. ' : ''}
            {replacing ? 'CBOs continue to see the current figure until the replacement is verified. ' : ''}
            Enter the figure exactly as the source publishes it. Never estimate or combine figures.
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); setErrors({}); setFormError(null); save.mutate(); }}>
          <Fieldset legend="Indicator">
            <Field id="title" label="Indicator name" error={field('title')} wide><Input id="title" value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={200} required /></Field>
            <Field id="description" label="Description" error={field('description')} wide><Textarea id="description" rows={2} value={f.description} onChange={(e) => set('description', e.target.value)} maxLength={1000} required /></Field>
            <Field id="category" label="Category" error={field('category')}>
              <Choice id="category" value={f.category} onChange={(v) => set('category', v as StatisticCategory)} options={STATISTIC_CATEGORIES} />
            </Field>
            <Field id="indicatorCode" label="Indicator code" hint="Same code = same measure, so the figures can be charted together" error={field('indicatorCode')}>
              <Input id="indicatorCode" value={f.indicatorCode} onChange={(e) => set('indicatorCode', e.target.value.toUpperCase())} placeholder="UHIS_PRIMARY_DROPOUT_TOO_EXPENSIVE" required />
            </Field>
          </Fieldset>
          <Fieldset legend="Value">
            <Field id="value" label="Value" error={field('value')}><Input id="value" type="number" step="any" min={0} value={f.value} onChange={(e) => set('value', e.target.value)} required /></Field>
            <Field id="unit" label="Unit" error={field('unit')}><Choice id="unit" value={f.unit} onChange={(v) => set('unit', v as StatisticUnit)} options={Object.entries(STATISTIC_UNITS).map(([value, label]) => ({ value, label }))} /></Field>
            <Field id="valueQualifier" label="As published" error={field('valueQualifier')} wide>
              <Choice id="valueQualifier" value={f.valueQualifier} onChange={(v) => set('valueQualifier', v as StatisticValueQualifier)} options={Object.entries(VALUE_QUALIFIERS).map(([value, label]) => ({ value, label }))} />
            </Field>
          </Fieldset>
          <Fieldset legend="Who and where">
            <Field id="geographicLevel" label="Geographic level" error={field('geographicLevel')}>
              <Choice id="geographicLevel" value={f.geographicLevel} onChange={(v) => set('geographicLevel', v as GeographicLevel)} options={Object.entries(GEOGRAPHIC_LEVELS).map(([value, label]) => ({ value, label }))} />
            </Field>
            <Field id="geographicArea" label="Area" error={field('geographicArea')}><Input id="geographicArea" value={f.geographicArea} onChange={(e) => set('geographicArea', e.target.value)} placeholder="Uganda, Karamoja sub-region, Kampala…" required /></Field>
            <Field id="country" label="Country" error={field('country')}><Input id="country" value={f.country} onChange={(e) => set('country', e.target.value)} required /></Field>
            <Field id="ageRange" label="Age range (optional)" error={field('ageRange')}><Input id="ageRange" value={f.ageRange} onChange={(e) => set('ageRange', e.target.value)} placeholder="6–12 years" /></Field>
            <Field id="populationGroup" label="Population group" error={field('populationGroup')} wide><Input id="populationGroup" value={f.populationGroup} onChange={(e) => set('populationGroup', e.target.value)} required /></Field>
            <Field id="breakdownDimension" label="Breakdown (optional)" error={field('breakdownDimension')}><Input id="breakdownDimension" value={f.breakdownDimension} onChange={(e) => set('breakdownDimension', e.target.value)} placeholder="Sex" /></Field>
            <Field id="breakdownValue" label="Breakdown value" error={field('breakdownValue')}><Input id="breakdownValue" value={f.breakdownValue} onChange={(e) => set('breakdownValue', e.target.value)} placeholder="Female" /></Field>
          </Fieldset>
          <Fieldset legend="When">
            <Field id="dataPeriod" label="Data period, as published" error={field('dataPeriod')}><Input id="dataPeriod" value={f.dataPeriod} onChange={(e) => set('dataPeriod', e.target.value)} placeholder="2024/25" required /></Field>
            <Field id="dataYear" label="Year the data period ends" error={field('dataYear')}><Input id="dataYear" type="number" value={f.dataYear} onChange={(e) => set('dataYear', e.target.value)} required /></Field>
            <Field id="publicationYear" label="Publication year" error={field('publicationYear')}><Input id="publicationYear" type="number" value={f.publicationYear} onChange={(e) => set('publicationYear', e.target.value)} required /></Field>
          </Fieldset>
          <Fieldset legend="Source">
            <Field id="sourceOrganization" label="Source organisation" error={errors['source.organization']}><Input id="sourceOrganization" value={f.sourceOrganization} onChange={(e) => set('sourceOrganization', e.target.value)} required /></Field>
            <Field id="sourceTitle" label="Document title" error={errors['source.title']}><Input id="sourceTitle" value={f.sourceTitle} onChange={(e) => set('sourceTitle', e.target.value)} required /></Field>
            <Field id="sourceUrl" label="Direct link to the document (https)" error={errors['source.url']} wide><Input id="sourceUrl" type="url" value={f.sourceUrl} onChange={(e) => set('sourceUrl', e.target.value)} placeholder="https://www.ubos.org/…pdf" required /></Field>
            <Field id="sourcePublicationYear" label="Document publication year" error={errors['source.publicationYear']}><Input id="sourcePublicationYear" type="number" value={f.sourcePublicationYear} onChange={(e) => set('sourcePublicationYear', e.target.value)} placeholder={f.publicationYear} /></Field>
            <Field id="sourceLocation" label="Where in the document (optional)" error={field('sourceLocation')}><Input id="sourceLocation" value={f.sourceLocation} onChange={(e) => set('sourceLocation', e.target.value)} placeholder="Table 3.4, p. 26" /></Field>
          </Fieldset>
          <Fieldset legend="Method and limits">
            <Field id="methodology" label="Methodology or definition" error={field('methodology')} wide><Textarea id="methodology" rows={3} value={f.methodology} onChange={(e) => set('methodology', e.target.value)} maxLength={2000} required /></Field>
            <Field id="caveats" label="Caveats" hint="Required for community or study figures: say they are not national estimates" error={field('caveats')} wide>
              <Textarea id="caveats" rows={2} value={f.caveats} onChange={(e) => set('caveats', e.target.value)} maxLength={1000} />
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={f.isHeadline} onCheckedChange={(v) => set('isHeadline', v)} /> Show as a key figure on the public page</label>
          </Fieldset>
          {formError && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{formError}</p>}
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} {statistic ? 'Save and send for review' : 'Add for review'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Fieldset({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-3 border-t border-mist-200 pt-3 sm:col-span-2 sm:grid-cols-2">
      <legend className="pr-2 text-xs font-semibold tracking-wide text-ink-subtle uppercase">{legend}</legend>
      {children}
    </fieldset>
  );
}

function Field({ id, label, hint, error, wide, children }: { id: string; label: string; hint?: string; error?: string | false; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5'}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-ink-subtle">{hint}</p>}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}

function Choice({ id, value, onChange, options }: { id: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
    </Select>
  );
}
