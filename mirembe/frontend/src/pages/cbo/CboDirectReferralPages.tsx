import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/common/PageHeader';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { ErrorState } from '@/components/common/ErrorState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { DetailList } from '@/components/common/DetailList';
import { StatusBadge } from '@/components/common/StatusBadge';
import { FileList, History, useCan } from '@/components/cbo/CboParts';
import { Pagination } from '@/components/tables/DataTable';
import { CATEGORIES, categoryLabel } from '@/constants/categories';
import { REFERRAL_STATUS, URGENCY, INTERVENTION_STATUS } from '@/constants/status';
import { actionLabel } from '@/constants/cbo';
import { useActionMutation } from '@/hooks/useActionMutation';
import { cboReferralService, fileService } from '@/services/cboService';
import { directReferralService, type DirectInput, type DirectDetail } from '@/services/directReferralService';
import type { ReferralStatus, SupportCategory, Urgency } from '@/types/api';
import { formatDate, formatDateTime } from '@/utils/format';

const root = '/cbo/direct-referrals';
const createPath = '/cbo/create-direct-referral';
const key = ['cbo', 'direct-referrals'];
const selectStyle = 'h-10 w-full rounded-lg border border-mist-300 bg-white px-3 text-sm text-ink';
const fieldStyle = 'grid gap-1.5 text-sm font-medium';
const statuses = Object.keys(REFERRAL_STATUS) as ReferralStatus[];

export function CboDirectReferralsPage({ mode = 'list' }: { mode?: 'list' | 'tracking' | 'follow-ups' }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ReferralStatus | ''>('');
  const canManage = useCan()('CASES_MANAGE');
  const filters = { page, search: search.trim() || undefined, status: status || undefined, followedUp: mode === 'follow-ups' ? 'true' as const : undefined };
  const query = useQuery({ queryKey: [...key, filters], queryFn: () => directReferralService.list(filters) });
  const title = { list: 'Direct referrals', tracking: 'Referral tracking', 'follow-ups': 'Referral follow-ups' }[mode];
  return <>
    <PageHeader title={title} description={mode === 'follow-ups' ? 'See NGO questions awaiting a reply and referrals you have followed up on.' : 'Track cases your organisation referred directly to an NGO.'}
      actions={canManage ? <Button asChild><Link to={createPath}><Send /> Create direct referral</Link></Button> : undefined} />
    <SectionCard>
      <div className="mb-4 flex flex-wrap gap-3">
        <Input className="sm:max-w-xs" aria-label="Search case reference or NGO" placeholder="Search by case reference or NGO"
          value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        <select className={selectStyle + ' sm:w-auto'} aria-label="Referral status" value={status}
          onChange={(event) => { setStatus(event.target.value as ReferralStatus | ''); setPage(1); }}>
          <option value="">All statuses</option>{statuses.map((item) => <option key={item} value={item}>{REFERRAL_STATUS[item].label}</option>)}
        </select>
      </div>
      {query.isPending ? <p role="status">Loading referrals...</p> : query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> :
        !query.data?.data.length ? <p className="text-sm text-ink-muted">No referrals match these filters.</p> :
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-brand-50 text-brand-800"><tr>{['Case reference', 'NGO and service', 'Status', 'Sent', 'Follow-ups', 'Actions'].map((label) => <th key={label} scope="col" className="px-4 py-3">{label}</th>)}</tr></thead>
            <tbody className="divide-y divide-mist-200">
              {query.data.data.map((referral) => <tr key={referral.id} className="hover:bg-brand-50/40">
                <td className="px-4 py-3 font-semibold">{referral.caseReference}</td>
                <td className="px-4 py-3">{referral.ngo.name}<span className="block text-ink-muted">{referral.service.name}</span></td>
                <td className="px-4 py-3"><StatusBadge meta={REFERRAL_STATUS[referral.status]} /></td>
                <td className="px-4 py-3">{formatDate(referral.createdAt)}{mode === 'tracking' && referral.respondedAt && <span className="block text-ink-muted">Answered {formatDate(referral.respondedAt)}</span>}</td>
                <td className="px-4 py-3">{referral._count?.followUps ?? 0}</td>
                <td className="px-4 py-3"><Button variant="outline" size="sm" asChild><Link to={root + '/' + referral.id}>View details</Link></Button></td>
              </tr>)}
            </tbody>
          </table>
          <Pagination meta={query.data.meta} onPageChange={setPage} />
        </div>}
    </SectionCard>
  </>;
}
export const CboDirectReferralTrackingPage = () => <CboDirectReferralsPage mode="tracking" />;
export const CboDirectReferralFollowUpsPage = () => <CboDirectReferralsPage mode="follow-ups" />;

export function CboCreateDirectReferralPage() {
  const [params] = useSearchParams();
  const alternativeId = params.get('alternativeFor') ?? '';
  const original = useQuery({ queryKey: [...key, alternativeId], queryFn: () => directReferralService.get(alternativeId), enabled: !!alternativeId });
  if (alternativeId && original.isPending) return <PageSkeleton />;
  if (alternativeId && (original.error || original.data?.status !== 'DECLINED')) return <SectionCard title="Alternative referral unavailable">
    {original.error ? <ErrorState error={original.error} onRetry={() => void original.refetch()} /> : <p>You can send an alternative referral after an NGO declines.</p>}
  </SectionCard>;
  return <DirectForm key={alternativeId} original={alternativeId ? original.data : undefined} />;
}

function DirectForm({ original }: { original?: DirectDetail }) {
  const navigate = useNavigate();
  const [category, setCategory] = useState<SupportCategory | ''>(original?.category ?? '');
  const [ngoId, setNgoId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const uploaded = useRef(new Map<File, string>());
  const providers = useQuery({ queryKey: [...key, 'providers', category], queryFn: () => directReferralService.providers(category as SupportCategory), enabled: !!category });
  const available = providers.data?.filter((ngo) => ngo.id !== original?.ngoId) ?? [];
  const services = available.find((ngo) => ngo.id === ngoId)?.services ?? [];
  const send = useActionMutation({
    mutationFn: async (input: DirectInput) => {
      const documentIds = [];
      for (const file of files) {
        const id = uploaded.current.get(file) ?? (await fileService.upload(file, 'DIRECT_REFERRAL')).id;
        uploaded.current.set(file, id);
        documentIds.push(id);
      }
      return directReferralService.create({ ...input, documentIds });
    },
    success: 'Direct referral sent', invalidate: [['cbo']], onSuccess: (referral) => navigate(root + '/' + referral.id),
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!category || !ngoId || !serviceId || files.length > 10) return;
    const values = new FormData(event.currentTarget);
    const value = (name: string) => String(values.get(name) ?? '');
    send.mutate({ category, ngoId, serviceId, caseReference: value('caseReference'),
      reason: value('reason'), needDescription: value('needDescription'), district: value('district'),
      subcounty: value('subcounty'), community: value('community'), urgency: value('urgency') as Urgency,
      peopleAffected: Number(value('peopleAffected')), preferredDate: value('preferredDate'), documentIds: [],
      consent: values.has('consent'), message: value('message'), alternativeForId: original?.id });
  }

  return <>
    <PageHeader title={original ? 'Refer to another organisation' : 'Create direct referral'}
      description="Connect a person or household with one NGO or rehabilitation centre. Use a case code and share only what that organisation needs." />
    <form onSubmit={submit}>
      <fieldset disabled={send.isPending} className="space-y-5">
        <SectionCard title="Case and service">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={fieldStyle}>Case or person reference<Input name="caseReference" required minLength={2} maxLength={120} defaultValue={original?.caseReference} readOnly={!!original} placeholder="Use an internal case code" /></label>
            <label className={fieldStyle}>Referral category<select required className={selectStyle} value={category} onChange={(event) => { setCategory(event.target.value as SupportCategory); setNgoId(''); setServiceId(''); }}>
              <option value="">Choose a category</option>{CATEGORIES.map((item) => <option key={item.value} value={item.value}>{categoryLabel(item.value)}</option>)}
            </select></label>
            <label className={fieldStyle}>Organisation<select required className={selectStyle} disabled={!category || providers.isFetching} value={ngoId} onChange={(event) => { setNgoId(event.target.value); setServiceId(''); }}>
              <option value="">{providers.isFetching ? 'Loading organisations...' : 'Choose an NGO or rehabilitation centre'}</option>
              {available.map((ngo) => <option key={ngo.id} value={ngo.id}>{ngo.name} · {ngo.type === 'REHABILITATION_CENTRE' ? 'Rehabilitation centre' : 'NGO'} · {ngo.district}</option>)}
            </select></label>
            <label className={fieldStyle}>Service<select required className={selectStyle} disabled={!ngoId} value={serviceId} onChange={(event) => setServiceId(event.target.value)}>
              <option value="">Choose a service</option>{services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
            </select></label>
            <label className={fieldStyle}>Reason for referral<Textarea name="reason" required minLength={5} maxLength={2000} rows={3} defaultValue={original?.reason} /></label>
            <label className={fieldStyle}>Description of need<Textarea name="needDescription" required minLength={10} maxLength={4000} rows={3} defaultValue={original?.needDescription} /></label>
          </div>
          {providers.error && <ErrorState error={providers.error} onRetry={() => void providers.refetch()} />}
          {category && providers.isSuccess && !available.length && <p className="mt-2 text-sm text-ink-muted">No verified NGO or rehabilitation centre offers an active service in this category.</p>}
        </SectionCard>
        <SectionCard title="Location and timing">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className={fieldStyle}>District<Input name="district" required minLength={2} maxLength={80} defaultValue={original?.district} /></label>
            <label className={fieldStyle}>Subcounty<Input name="subcounty" required minLength={2} maxLength={80} defaultValue={original?.subcounty} /></label>
            <label className={fieldStyle}>Community<Input name="community" required minLength={2} maxLength={120} defaultValue={original?.community} /></label>
            <label className={fieldStyle}>Urgency<select name="urgency" className={selectStyle} defaultValue={original?.urgency ?? 'MEDIUM'}>
              {(Object.keys(URGENCY) as Urgency[]).map((item) => <option key={item} value={item}>{URGENCY[item].label}</option>)}</select></label>
            <label className={fieldStyle}>People affected<Input name="peopleAffected" type="number" required min={1} max={100000} defaultValue={original?.peopleAffected ?? 1} /></label>
            <label className={fieldStyle}>Preferred assistance date<Input name="preferredDate" type="date" required defaultValue={original?.preferredDate.slice(0, 10)} /></label>
          </div>
        </SectionCard>
        <SectionCard title="What to share">
          <div className="grid gap-4">
            <label className={fieldStyle}>Message (optional)<Textarea name="message" maxLength={2000} rows={3} /></label>
            <label className={fieldStyle}>Supporting documents (optional)<Input type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => setFiles(Array.from(event.target.files ?? []))} /></label>
            {files.length > 10 && <p role="alert" className="text-sm text-red-700">Choose up to 10 files.</p>}
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" required className="mt-1 accent-brand-700" />
              I have consent to share the necessary information and selected documents with this organisation.</label>
          </div>
        </SectionCard>
        <div className="flex flex-wrap justify-end gap-2">
          <Button asChild variant="outline"><Link to={original ? root + '/' + original.id : root}>Back</Link></Button>
          <Button type="submit" disabled={!serviceId || files.length > 10 || send.isPending}><Send /> {send.isPending ? 'Sending...' : 'Send direct referral'}</Button>
        </div>
      </fieldset>
    </form>
  </>;
}

export function CboDirectReferralDetailPage() {
  const { id = '' } = useParams();
  const canManage = useCan()('CASES_MANAGE');
  const query = useQuery({ queryKey: [...key, id], queryFn: () => directReferralService.get(id) });
  const [message, setMessage] = useState('');
  const [reason, setReason] = useState('');
  const follow = useActionMutation({ mutationFn: () => directReferralService.followUp(id, message.trim()), success: 'Follow-up sent', invalidate: [key], onSuccess: () => setMessage('') });
  const cancel = useActionMutation({ mutationFn: () => cboReferralService.cancel(id, reason.trim()), success: 'Referral cancelled', invalidate: [key], onSuccess: () => setReason('') });
  if (query.isPending) return <PageSkeleton />;
  if (query.error || !query.data) return <SectionCard><ErrorState error={query.error} onRetry={() => void query.refetch()} /></SectionCard>;
  const r = query.data;
  const awaiting = r.status === 'PENDING' || r.status === 'MORE_INFORMATION_REQUIRED';
  return <>
    <PageHeader title={'Referral to ' + r.ngo.name} description={r.caseReference + ' / ' + r.service.name}
      actions={<Button asChild variant="outline"><Link to={root}>All direct referrals</Link></Button>} />
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,0.7fr)]">
      <div className="space-y-5">
        <SectionCard title="Referral details">
          <DetailList items={[
            { label: 'Category', value: categoryLabel(r.category) }, { label: 'Urgency', value: URGENCY[r.urgency].label },
            { label: 'Location', value: [r.community, r.subcounty, r.district].join(', ') }, { label: 'People affected', value: String(r.peopleAffected) },
            { label: 'Preferred assistance date', value: formatDate(r.preferredDate) }, { label: 'Consent recorded', value: formatDateTime(r.consentedAt) },
          ]} />
          <div className="mt-5 space-y-3 whitespace-pre-wrap break-words text-sm">
            <div><h3 className="font-semibold">Reason</h3><p>{r.reason}</p></div>
            <div><h3 className="font-semibold">Need</h3><p>{r.needDescription}</p></div>
            {r.message && <div><h3 className="font-semibold">Message to the NGO</h3><p>{r.message}</p></div>}
          </div>
          {!!r.files.length && <div className="mt-4"><FileList files={r.files} /></div>}
        </SectionCard>
        <SectionCard title="Referral follow-ups">
          {canManage && (awaiting || r.status === 'ACCEPTED') && <form className="mb-4 space-y-2" onSubmit={(event) => { event.preventDefault(); if (message.trim().length >= 3 && !follow.isPending) follow.mutate(); }}>
            <label className="block text-sm font-medium" htmlFor="follow-up">{r.status === 'MORE_INFORMATION_REQUIRED' ? 'Reply to the NGO question' : 'Message to the NGO'}</label>
            <Textarea id="follow-up" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={2000} rows={3} />
            <Button type="submit" disabled={message.trim().length < 3 || follow.isPending}>Send follow-up</Button>
          </form>}
          {r.followUps.length ? <ul className="divide-y divide-mist-200">{r.followUps.map((item) => <li key={item.id} className="py-3 text-sm">
            <p className="text-ink-muted">{item.author.fullName} / {formatDateTime(item.createdAt)}</p><p className="whitespace-pre-wrap break-words">{item.message}</p>
          </li>)}</ul> : <p className="text-sm text-ink-muted">No follow-ups sent.</p>}
        </SectionCard>
      </div>
      <div className="space-y-5">
        <SectionCard title="NGO response">
          <StatusBadge meta={REFERRAL_STATUS[r.status]} />
          {r.respondedAt && <p className="mt-2 text-sm text-ink-muted">{formatDateTime(r.respondedAt)}</p>}
          {[r.informationRequest, r.responseNote, r.declineReason, r.cancellationReason].filter(Boolean).map((note, index) => <p key={index} className="mt-2 whitespace-pre-wrap break-words text-sm">{note}</p>)}
          {r.status === 'DECLINED' && canManage && <Button className="mt-4" asChild><Link to={createPath + '?alternativeFor=' + id}>Refer to another NGO</Link></Button>}
          {r.alternativeForId && <Link className="mt-2 block text-sm text-brand-700 hover:underline" to={root + '/' + r.alternativeForId}>View original referral</Link>}
          {r.alternatives.map((alternative) => <Link key={alternative.id} to={root + '/' + alternative.id} className="mt-2 block text-sm text-brand-700 hover:underline">{alternative.ngo.name} / {REFERRAL_STATUS[alternative.status].label}</Link>)}
          {awaiting && canManage && <form className="mt-4 space-y-2 border-t border-mist-200 pt-4" onSubmit={(event) => { event.preventDefault(); if (reason.trim().length >= 5 && !cancel.isPending) cancel.mutate(); }}>
            <label htmlFor="cancel-reason" className="text-sm font-medium">Reason for withdrawal</label>
            <Input id="cancel-reason" value={reason} maxLength={2000} onChange={(event) => setReason(event.target.value)} />
            <Button type="submit" variant="destructive-outline" disabled={reason.trim().length < 5 || cancel.isPending}>Withdraw referral</Button>
          </form>}
        </SectionCard>
        {r.intervention && <SectionCard title="NGO intervention"><StatusBadge meta={INTERVENTION_STATUS[r.intervention.status]} /><p className="mt-2 text-sm">{r.intervention.assistanceProvided}</p><p className="text-sm text-ink-muted">Progress: {r.intervention.progress}%</p></SectionCard>}
        <SectionCard title="Activity history"><History items={r.history.map((event) => ({ id: event.id, at: event.createdAt, label: actionLabel(event.action) }))} /></SectionCard>
      </div>
    </div>
  </>;
}
