import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/common/PageHeader';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { PageSkeleton } from '@/components/common/LoadingState';
import { ErrorState } from '@/components/common/ErrorState';
import { Pagination } from '@/components/tables/DataTable';
import { useActionMutation } from '@/hooks/useActionMutation';
import { api, data } from '@/services/api';
import type { ApiData, Paged } from '@/types/api';
import type { StatisticCategory, StatisticUnit } from '@/types/statistics';
import { formatDateTime } from '@/utils/format';
import { StatisticFormDialog } from './AdminStatisticsPages';

const root = '/admin/statistics/ingestion';
const key = ['statistics', 'ingestion'];
const connectors = ['UGANDA_OPEN_DATA', 'WORDPRESS_MEDIA', 'KNOEMA_CATALOGUE', 'SDMX_API', 'CKAN_API', 'CSV_FILE', 'EXCEL_FILE', 'PDF_FILE'];
const kinds = ['NATIONAL_STATISTICS_OFFICE', 'OPEN_DATA_PLATFORM', 'GOVERNMENT_MINISTRY', 'UN_AGENCY', 'RESEARCH_INSTITUTION'];
const stateStyle = 'w-full rounded-lg border border-mist-300 bg-white p-2 text-sm';
const label = (v: string) => v.toLowerCase().replaceAll('_', ' ');

interface SourceInput {
  name: string; organization: string; kind: string; connector: string; baseUrl: string;
  allowedHosts: string[]; config: Record<string, unknown>; frequency: string; autoVerify: boolean; isActive: boolean;
}
interface Source extends SourceInput { id: string; lastSuccessAt: string | null; nextSyncAt: string | null; lastError: string | null }
interface Publication { id: string; title: string; organization: string; url: string; publicationYear: number | null; discoveryStatus: string; statusNote: string | null }
export interface ReviewCandidate {
  id: string; rawValue: string; value: string | null; unit: StatisticUnit | null; suggestedCategory: StatisticCategory | null;
  evidence: string; sourceLocation: string; reason: string; publication: Pick<Publication, 'title' | 'organization' | 'url' | 'publicationYear'>;
}
interface Job {
  id: string; status: string; source: { name: string }; createdAt: string; errorMessage: string | null; attempt: number;
  statisticsCreated: number; statisticsVerified: number; candidatesCreated: number;
}
interface JobDetail extends Job { logs: { id: string; createdAt: string; level: string; message: string }[] }

const tabs = ['Sources', 'Publications', 'Review candidates', 'Sync history'] as const;
type Tab = typeof tabs[number];
const actions = {
  sources: async () => data(await api.get<ApiData<Source[]>>(root + '/sources')),
  publications: async (page: number) => (await api.get<Paged<Publication>>(root + '/publications', { params: { page } })).data,
  candidates: async (page: number) => (await api.get<Paged<ReviewCandidate>>(root + '/candidates', { params: { page } })).data,
  jobs: async (page: number) => (await api.get<Paged<Job>>(root + '/jobs', { params: { page } })).data,
  job: async (id: string) => data(await api.get<ApiData<JobDetail>>(root + '/jobs/' + id)),
};

export function AdminStatisticsIngestionPage() {
  const [tab, setTab] = useState<Tab>('Sources');
  return <>
    <PageHeader title="Statistics ingestion" description="Manage trusted sources, inspect published evidence, and review synchronisation results."
      actions={<Button variant="outline" asChild><Link to="/admin/statistics">Social statistics</Link></Button>} />
    <nav aria-label="Ingestion sections" className="mb-5 flex flex-wrap gap-2">
      {tabs.map((name) => <Button key={name} aria-pressed={tab === name} variant={tab === name ? 'default' : 'outline'} onClick={() => setTab(name)}>{name}</Button>)}
    </nav>
    {tab === 'Sources' && <Sources />}
    {tab === 'Publications' && <Publications />}
    {tab === 'Review candidates' && <Candidates />}
    {tab === 'Sync history' && <Jobs />}
  </>;
}

function Sources() {
  const query = useQuery({ queryKey: [...key, 'sources'], queryFn: actions.sources, refetchInterval: 15000 });
  const [editing, setEditing] = useState<Source | 'new' | null>(null);
  const sync = useActionMutation({ mutationFn: (id: string) => api.post(root + '/sources/' + id + '/sync'),
    success: 'Synchronisation queued', invalidate: [key] });
  return <SectionCard title="Trusted sources">
    <Button className="mb-4" onClick={() => setEditing('new')}>Add source</Button>
    {editing && <SourceEditor key={editing === 'new' ? 'new' : editing.id} source={editing === 'new' ? undefined : editing} close={() => setEditing(null)} />}
    {query.isPending ? <PageSkeleton /> : query.error ? <ErrorState error={query.error} /> :
      !query.data?.length ? <p className="text-sm text-ink-muted">No trusted sources configured.</p> :
      <ul className="divide-y divide-mist-200">{query.data.map((source) => <li key={source.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div><p className="font-semibold">{source.name}</p><p className="text-sm text-ink-muted">{label(source.connector)} / {label(source.frequency)} / {source.isActive ? 'Enabled' : 'Disabled'}</p>
          <p className="text-sm">Last successful sync {source.lastSuccessAt ? formatDateTime(source.lastSuccessAt) : 'Not yet run'}</p>
          {source.lastError && <p className="break-words text-sm text-red-700">{source.lastError}</p>}
        </div>
        <div className="flex gap-2"><Button variant="outline" onClick={() => setEditing(source)}>Edit</Button>
          <Button disabled={!source.isActive || sync.isPending} onClick={() => sync.mutate(source.id)}>Sync now</Button></div>
      </li>)}</ul>}
  </SectionCard>;
}

function SourceEditor({ source, close }: { source?: Source; close: () => void }) {
  const [error, setError] = useState('');
  const save = useActionMutation({
    mutationFn: (input: SourceInput) => source ? api.put(root + '/sources/' + source.id, input) : api.post(root + '/sources', input),
    success: 'Source saved', invalidate: [key], onSuccess: close,
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? '');
    let config: Record<string, unknown>;
    try { config = JSON.parse(value('config')); }
    catch { setError('Enter valid JSON for connector settings.'); return; }
    setError('');
    save.mutate({ name: value('name'), organization: value('organization'), kind: value('kind'),
      connector: value('connector'), baseUrl: value('baseUrl'), allowedHosts: value('allowedHosts').split(',').map((host) => host.trim()).filter(Boolean),
      config, frequency: value('frequency'), autoVerify: form.has('autoVerify'), isActive: form.has('isActive') });
  }
  return <form onSubmit={submit} className="mb-4 grid gap-3 rounded-xl border border-mist-200 bg-brand-50/30 p-4 sm:grid-cols-2">
    <label className="grid gap-1 text-sm">Source name<Input name="name" required defaultValue={source?.name} /></label>
    <label className="grid gap-1 text-sm">Publisher<Input name="organization" required defaultValue={source?.organization} /></label>
    <label className="grid gap-1 text-sm">Source kind<select name="kind" className={stateStyle} defaultValue={source?.kind}>{kinds.map((kind) => <option key={kind} value={kind}>{label(kind)}</option>)}</select></label>
    <label className="grid gap-1 text-sm">Connector<select name="connector" className={stateStyle} defaultValue={source?.connector}>{connectors.map((connector) => <option key={connector} value={connector}>{label(connector)}</option>)}</select></label>
    <label className="grid gap-1 text-sm">HTTPS catalogue or API address<Input name="baseUrl" type="url" required defaultValue={source?.baseUrl} /></label>
    <label className="grid gap-1 text-sm">Allowed hosts (comma-separated)<Input name="allowedHosts" required defaultValue={source?.allowedHosts.join(', ')} /></label>
    <label className="grid gap-1 text-sm">Frequency<select name="frequency" className={stateStyle} defaultValue={source?.frequency ?? 'WEEKLY'}><option value="DAILY">Daily</option><option value="WEEKLY">Weekly</option></select></label>
    <label className="grid gap-1 text-sm sm:col-span-2">Connector settings (JSON)<Textarea name="config" rows={5} defaultValue={JSON.stringify(source?.config ?? {}, null, 2)} /></label>
    <label className="flex items-center gap-2 text-sm"><input name="isActive" type="checkbox" defaultChecked={source?.isActive ?? true} /> Enable scheduled sync</label>
    <label className="flex items-center gap-2 text-sm"><input name="autoVerify" type="checkbox" defaultChecked={source?.autoVerify ?? false} /> Auto-verify eligible structured records</label>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <div className="flex gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={close}>Cancel</Button><Button type="submit" disabled={save.isPending}>Save source</Button></div>
  </form>;
}

function Publications() {
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: [...key, 'publications', page], queryFn: () => actions.publications(page) });
  if (query.isPending) return <PageSkeleton />;
  if (query.error) return <ErrorState error={query.error} />;
  return <SectionCard title="Discovered publications">
    {!query.data?.data.length && <p className="text-sm text-ink-muted">No publications discovered yet.</p>}
    <ul className="divide-y divide-mist-200">{query.data?.data.map((publication) => <li key={publication.id} className="py-3">
      <a className="font-semibold text-brand-700 hover:underline" href={publication.url} target="_blank" rel="noreferrer">{publication.title}</a>
      <p className="text-sm text-ink-muted">{publication.organization} / {publication.publicationYear ?? 'Publication year unavailable'} / {label(publication.discoveryStatus)}</p>
      {publication.statusNote && <p className="text-sm">{publication.statusNote}</p>}
    </li>)}</ul>
    {query.data && <Pagination meta={query.data.meta} onPageChange={setPage} />}
  </SectionCard>;
}

function Jobs() {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState('');
  const query = useQuery({ queryKey: [...key, 'jobs', page], queryFn: () => actions.jobs(page), refetchInterval: 10000 });
  const detail = useQuery({ queryKey: [...key, 'job', selected], queryFn: () => actions.job(selected), enabled: !!selected, refetchInterval: 10000 });
  if (query.isPending) return <PageSkeleton />;
  if (query.error) return <ErrorState error={query.error} />;
  return <SectionCard title="Synchronisation history">
    {!query.data?.data.length && <p className="text-sm text-ink-muted">No synchronisation jobs yet.</p>}
    <ul className="divide-y divide-mist-200">{query.data?.data.map((job) => <li key={job.id} className="flex flex-wrap justify-between gap-3 py-3">
      <div><p className="font-semibold">{job.source.name}</p><p className="text-sm">{label(job.status)} / {formatDateTime(job.createdAt)} / Attempt {job.attempt}</p>
        <p className="text-sm text-ink-muted">{job.statisticsCreated} imported / {job.statisticsVerified} verified / {job.candidatesCreated} review candidates</p>
        {job.errorMessage && <p className="text-sm text-red-700">{job.errorMessage}</p>}</div>
      <Button variant="outline" onClick={() => setSelected(selected === job.id ? '' : job.id)}>{selected === job.id ? 'Hide log' : 'View log'}</Button>
      {selected === job.id && <div className="w-full rounded-lg bg-mist-50 p-3 text-sm">
        {detail.isPending ? <p>Loading log...</p> : detail.error ? <ErrorState error={detail.error} /> : !detail.data?.logs.length ? <p>No log entries yet.</p> :
          <ul className="divide-y divide-mist-200">{detail.data.logs.map((log) => <li key={log.id} className="py-2"><time className="text-ink-muted">{formatDateTime(log.createdAt)} / {log.level}</time><p className="break-words">{log.message}</p></li>)}</ul>}
      </div>}
    </li>)}</ul>
    {query.data && <Pagination meta={query.data.meta} onPageChange={setPage} />}
  </SectionCard>;
}

function Candidates() {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ReviewCandidate | null>(null);
  const [rejecting, setRejecting] = useState('');
  const [note, setNote] = useState('');
  const navigate = useNavigate();
  const query = useQuery({ queryKey: [...key, 'candidates', page], queryFn: () => actions.candidates(page) });
  const reject = useActionMutation({ mutationFn: () => api.post(root + '/candidates/' + rejecting + '/reject', { note }),
    success: 'Candidate rejected', invalidate: [key], onSuccess: () => { setRejecting(''); setNote(''); } });
  if (query.isPending) return <PageSkeleton />;
  if (query.error) return <ErrorState error={query.error} />;
  return <SectionCard title="Candidates awaiting review">
    {!query.data?.data.length && <p className="text-sm text-ink-muted">No candidates awaiting review.</p>}
    <ul className="divide-y divide-mist-200">{query.data?.data.map((candidate) => <li key={candidate.id} className="space-y-2 py-4">
      <p className="font-semibold">{candidate.rawValue} / {candidate.sourceLocation}</p>
      <a className="text-sm text-brand-700 hover:underline" href={candidate.publication.url} target="_blank" rel="noreferrer">{candidate.publication.title}</a>
      <blockquote className="whitespace-pre-wrap border-l-2 border-brand-200 pl-3 text-sm">{candidate.evidence}</blockquote>
      <p className="text-sm text-ink-muted">{candidate.reason}</p>
      <div className="flex gap-2"><Button onClick={() => setSelected(candidate)}>Complete statistic</Button><Button variant="outline" onClick={() => { setRejecting(candidate.id); setNote(''); }}>Reject</Button></div>
      {rejecting === candidate.id && <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); if (!reject.isPending && note.trim().length >= 5) reject.mutate(); }}>
        <label className="grid gap-1 text-sm">Reason for rejection<Textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={2000} minLength={5} required /></label>
        <Button type="submit" disabled={reject.isPending}>Confirm rejection</Button>
      </form>}
    </li>)}</ul>
    {query.data && <Pagination meta={query.data.meta} onPageChange={setPage} />}
    {selected && <StatisticFormDialog candidate={selected} onClose={() => setSelected(null)} onSaved={(item) => navigate('/admin/statistics/' + item.id)} />}
  </SectionCard>;
}
