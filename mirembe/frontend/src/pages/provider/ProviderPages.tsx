// Pages for organisations that receive referrals and deliver support: NGOs (/ngo) and
// rehabilitation centres (/rehabilitation). The two share these components; paths, wording and the
// API prefix come from useProvider(), and the server scopes every call to the caller's organisation.
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Activity, ArrowRight, CheckCircle2, Clock, Gauge, Inbox, Loader2, Mail, MapPin, MessageCircleQuestion, Phone, Plus,
  Stethoscope, TrendingUp, Users, XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { Form } from '@/components/ui/form';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton, StatGridSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { DetailList } from '@/components/common/DetailList';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { MetricStrip } from '@/components/dashboard/Metrics';
import { COUNSELLING_PATHS } from '@/constants/navigation';
import { counsellingTypeLabel, deliveryModeLabel } from '@/constants/counselling';
import { DashboardTrends } from '@/components/dashboard/Trends';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { DataTable } from '@/components/tables/DataTable';
import { SelectField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import { Deadline, Note, RefLink } from '@/components/requests/RequestParts';
import { INTERVENTION_STATUS, REFERRAL_STATUS, URGENCY } from '@/constants/status';
import { useCurrentUser } from '@/hooks/useAuth';
import { useActionMutation } from '@/hooks/useActionMutation';
import { useListState } from '@/hooks/useListState';
import { useProvider, type Provider } from '@/hooks/useProvider';
import { DocumentField, FileList } from '@/components/cbo/CboParts';
import { fileService } from '@/services/cboService';
import type { StoredFile } from '@/types/cbo';
import { ApiError } from '@/services/api';
import type { Intervention, InterventionStatus, NgoDashboard, NgoInterventionListItem, NgoReferral, ReferralStatus } from '@/types/api';
import { formatDate, formatDateTime, formatRelative, pluralize } from '@/utils/format';
import { cn } from '@/lib/utils';

const ACTIVE: InterventionStatus[] = ['NOT_STARTED', 'IN_PROGRESS', 'PARTIALLY_COMPLETED'];
const CLOSED: InterventionStatus[] = ['COMPLETED', 'UNSUCCESSFUL'];

// ---------------------------------------------------------------- Dashboard
/** Rehabilitation centres: counselling and assessment figures, with follow-ups that need attention. */
function RehabilitationFigures({ data }: { data: NonNullable<NgoDashboard['rehabilitation']> }) {
  const s = data.stats;
  const attention = s.overdueSessions + s.casesWithoutCounsellor;
  return (
    <div className="space-y-5">
      {attention > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white text-amber-700 ring-1 ring-amber-200"><Clock className="size-[18px]" /></span>
          <p className="flex-1 text-sm text-amber-950">
            {s.overdueSessions > 0 && <span className="font-semibold">{pluralize(s.overdueSessions, 'past session')} without a recorded outcome. </span>}
            {s.casesWithoutCounsellor > 0 && <span>{pluralize(s.casesWithoutCounsellor, 'active case')} {s.casesWithoutCounsellor === 1 ? 'has' : 'have'} no counsellor yet.</span>}
          </p>
          <Button asChild size="sm"><Link to={s.overdueSessions > 0 ? `${COUNSELLING_PATHS.sessions}?view=overdue` : `${COUNSELLING_PATHS.cases}?unassigned=true`}>Follow up <ArrowRight /></Link></Button>
        </div>
      )}
      <MetricStrip title="Counselling" items={[
        { label: 'Pending assessments', value: s.pendingAssessments, to: '/rehabilitation/referrals?status=PENDING', icon: Stethoscope },
        { label: 'Registered counsellors', value: s.registeredCounsellors, to: COUNSELLING_PATHS.counsellors, hint: s.credentialsAwaitingReview > 0 ? `${s.credentialsAwaitingReview} awaiting credential check` : undefined },
        { label: `Sessions in the next ${data.upcomingWindowDays} days`, value: s.upcomingSessions, to: COUNSELLING_PATHS.sessions, hint: s.followUpsScheduled > 0 ? `${pluralize(s.followUpsScheduled, 'follow-up')} scheduled` : undefined },
        { label: 'Active counselling cases', value: s.activeCounsellingCases, to: COUNSELLING_PATHS.cases },
      ]} />
      {data.nextSessions.length > 0 && (
        <SectionCard title="Upcoming sessions" flush action={<Button asChild variant="ghost" size="sm"><Link to={COUNSELLING_PATHS.sessions}>View schedule <ArrowRight /></Link></Button>}>
          <ul className="divide-y divide-mist-200">
            {data.nextSessions.map((x) => (
              <li key={x.id}>
                <Link to={COUNSELLING_PATHS.case(x.interventionId)} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-brand-50/60 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink">{formatDateTime(x.scheduledAt)}{x.isFollowUp && <span className="ml-2 text-xs font-normal text-ink-muted">Follow-up</span>}</p>
                    <p className="text-xs text-ink-muted">{counsellingTypeLabel(x.type)} · {deliveryModeLabel(x.deliveryMode)} · {x.counsellor.fullName}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
    </div>
  );
}

export function ProviderDashboardPage() {
  const user = useCurrentUser();
  const p = useProvider();
  const { paths, terms } = p;
  const q = useQuery({ queryKey: p.keys.dashboard, queryFn: p.api.dashboard });
  const rehab = p.role === 'REHABILITATION_CENTRE';
  return (
    <>
      <PageHeader eyebrow={user.organization?.name} title="Dashboard"
        description={rehab ? 'People referred to you for assessment, and the recovery programmes you are running.' : 'Referrals waiting for your answer, and the support you are delivering.'}
        actions={rehab ? <>
          <Button asChild variant="outline"><Link to={paths.progress ?? paths.active}><TrendingUp /> Progress tracking</Link></Button>
          <Button asChild><Link to={paths.incoming}><Inbox /> Referrals</Link></Button>
        </> : <>
          <Button asChild variant="outline"><Link to={paths.capacity}><Gauge /> Update capacity</Link></Button>
          <Button asChild><Link to={paths.incoming}><Inbox /> Incoming referrals</Link></Button>
        </>} />
      {q.isLoading ? <StatGridSkeleton count={4} /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : q.data && (() => {
        const s = q.data.stats;
        const waiting = Math.max(0, s.pendingResponses - s.moreInformationRequired);
        return (
          <div className="space-y-5">
            {waiting > 0 && (
              <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white text-amber-700 ring-1 ring-amber-200"><Clock className="size-[18px]" /></span>
                <p className="flex-1 text-sm text-amber-950">
                  <span className="font-semibold">{pluralize(waiting, 'referral')} waiting for your answer.</span>{' '}
                  {rehab ? 'Accept, decline or ask the CBO for assessment details.' : 'CBOs are waiting to hear whether you can help.'}
                </p>
                <Button asChild size="sm"><Link to={paths.incoming}>Answer now <ArrowRight /></Link></Button>
              </div>
            )}

            <StatGrid>
              {rehab ? <>
                <StatCard shade="orchid" label="New referrals" value={waiting} icon={Inbox} tone="attention" to={paths.incoming} hint={`${s.incomingReferrals} received`} />
                <StatCard shade="purple" label="In assessment" value={s.moreInformationRequired} icon={Stethoscope} tone="brand" to={paths.information} />
                <StatCard shade="violet" label="Active programmes" value={s.activeInterventions} icon={Activity} to={paths.active} />
                <StatCard shade="plum" label="Places available" value={s.availableCapacity} icon={Gauge} tone={s.availableCapacity === 0 ? 'danger' : 'brand'} to={paths.capacity} hint={s.availableCapacity === 0 ? 'Shown as full' : undefined} />
              </> : <>
                <StatCard shade="orchid" label="Waiting for your answer" value={waiting} icon={Clock} tone="attention" to={paths.incoming} hint={`${s.incomingReferrals} received`} />
                <StatCard shade="purple" label="Information requested" value={s.moreInformationRequired} icon={MessageCircleQuestion} tone="neutral" to={paths.information} />
                <StatCard shade="violet" label="Active interventions" value={s.activeInterventions} icon={Activity} to={paths.active} />
                <StatCard shade="plum" label="Available capacity" value={s.availableCapacity} icon={Gauge} tone={s.availableCapacity === 0 ? 'danger' : 'brand'} to={paths.capacity} hint={s.availableCapacity === 0 ? 'Shown as full' : 'more cases'} />
              </>}
            </StatGrid>

            {q.data.rehabilitation && <RehabilitationFigures data={q.data.rehabilitation} />}

            <div className="grid items-start gap-5 *:min-w-0 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <SectionCard title={rehab ? 'Latest referrals' : 'Referral inbox'} flush action={<Button asChild variant="ghost" size="sm"><Link to={paths.incoming}>View all <ArrowRight /></Link></Button>}>
                {q.data.recentReferrals.length === 0 ? <EmptyState compact icon={Inbox} title="No referrals yet" description={rehab ? 'CBOs refer people whose needs match the help you offer.' : 'CBOs send you verified requests that match the help you offer.'} /> : (
                  <ul className="divide-y divide-mist-200">
                    {q.data.recentReferrals.map((r) => (
                      <li key={r.id}>
                        <Link to={paths.referral(r.id)} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-brand-50/60 sm:px-5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-ink">{(r.supportRequest ?? r.directCase)?.title}</p>
                            <p className="tabular text-xs text-ink-muted">{(r.supportRequest ?? r.directCase)?.referenceNumber}{(r.supportRequest?.cbo ?? r.directCase?.cbo) ? ` · from ${(r.supportRequest?.cbo ?? r.directCase?.cbo)?.name}` : ''} · {(r.supportRequest ?? r.directCase)?.district} · {formatRelative(r.createdAt)}</p>
                          </div>
                          <StatusBadge meta={URGENCY[(r.supportRequest ?? r.directCase)?.urgency ?? 'MEDIUM']} size="sm" className="hidden sm:inline-flex" />
                          <StatusBadge meta={REFERRAL_STATUS[r.status]} size="sm" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </SectionCard>

              <div>
                <SectionCard title={terms.Interventions}>
                  <dl className="grid grid-cols-2 gap-2.5">
                    <MiniFigure label="Active" value={s.activeInterventions} to={paths.active} />
                    <MiniFigure label="Completed" value={s.completedInterventions} to={paths.completed} />
                  </dl>
                  <h3 className="mt-4 mb-2 text-[13px] font-semibold text-ink">Referrals you answered</h3>
                  <dl className="grid grid-cols-2 gap-2.5">
                    <MiniFigure label="Accepted" value={s.acceptedReferrals} to={paths.accepted} />
                    <MiniFigure label="Declined" value={s.declinedReferrals} to={paths.declined} />
                  </dl>
                  {rehab && paths.progress && (
                    <Button asChild variant="secondary" size="sm" className="mt-4 w-full"><Link to={paths.progress}><TrendingUp /> Check progress updates</Link></Button>
                  )}
                </SectionCard>
              </div>
            </div>

            <DashboardTrends queryKey={[...p.keys.dashboard, 'analytics']} load={p.api.analytics} variant="provider" analyticsPath={paths.reports} interventionsLabel={terms.Interventions} />
          </div>
        );
      })()}
    </>
  );
}

function MiniFigure({ label, value, to }: { label: string; value: number; to: string }) {
  return (
    <Link to={to} className="rounded-lg border border-mist-200 bg-mist-50 px-3 py-2 transition-colors hover:border-brand-300 hover:bg-brand-50">
      <dt className="text-xs font-medium text-ink-muted">{label}</dt>
      <dd className="tabular text-lg leading-7 font-bold text-ink">{value}</dd>
    </Link>
  );
}

// ---------------------------------------------------------------- Referral lists
const REFERRAL_FILTERS: { value: ReferralStatus; label: string }[] = [
  { value: 'PENDING', label: 'New' },
  { value: 'MORE_INFORMATION_REQUIRED', label: 'In assessment' },
  { value: 'ACCEPTED', label: 'Accepted' },
  { value: 'DECLINED', label: 'Declined' },
];

function ReferralList({ title, description, statuses, empty, filterable }: { title: string; description: string; statuses: ReferralStatus[]; empty: string; filterable?: boolean }) {
  const p = useProvider();
  const list = useListState([] as const);
  const [params, setParams] = useSearchParams();
  const chosen = params.get('status') as ReferralStatus | null;
  const active = filterable && chosen && REFERRAL_FILTERS.some((f) => f.value === chosen) ? [chosen] : statuses;
  const q = useQuery({
    queryKey: [...p.keys.referrals, active, list.page],
    queryFn: () => p.api.referrals.list({ status: active, page: list.page, pageSize: list.pageSize }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<NgoReferral, unknown>[]>(() => [
    { header: 'Request', cell: ({ row }) => <div className="max-w-80 min-w-0"><RefLink to={p.paths.referral(row.original.id)}>{(row.original.supportRequest ?? row.original.directCase)?.referenceNumber}</RefLink><p className="truncate text-xs text-ink-muted">{(row.original.supportRequest ?? row.original.directCase)?.title}</p></div> },
    { header: 'Need', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <CategoryTag category={(row.original.supportRequest ?? row.original.directCase)?.category ?? 'OTHER'} short /> },
    { header: 'Where', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{(row.original.supportRequest ?? row.original.directCase)?.community}, {(row.original.supportRequest ?? row.original.directCase)?.district}</span> },
    { header: 'From', meta: { className: 'hidden xl:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{(row.original.supportRequest ?? row.original.directCase)?.cbo.name}</span> },
    { header: 'Urgency', cell: ({ row }) => <StatusBadge meta={URGENCY[(row.original.supportRequest ?? row.original.directCase)?.urgency ?? 'MEDIUM']} size="sm" /> },
    { header: 'Received', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatRelative(row.original.createdAt)}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={REFERRAL_STATUS[row.original.status]} size="sm" /> },
  ], [p.paths]);
  return (
    <>
      <PageHeader title={title} description={description} />
      {filterable && (
        <div role="radiogroup" aria-label="Referral status" className="mb-4 flex flex-wrap gap-2">
          {REFERRAL_FILTERS.map((f) => {
            const on = active.length === 1 && active[0] === f.value;
            return (
              <button key={f.value} type="button" role="radio" aria-checked={on}
                onClick={() => { list.setPage(1); setParams(f.value === 'PENDING' ? {} : { status: f.value }, { replace: true }); }}
                className={cn('rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition-colors', on ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white text-ink-muted ring-mist-300 hover:text-brand-800')}>
                {f.label}
              </button>
            );
          })}
        </div>
      )}
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(r) => p.paths.referral(r.id)} empty={<EmptyState icon={Inbox} title={empty} />} />
    </>
  );
}

export const NgoIncomingReferralsPage = () => <ReferralList title="Incoming referrals" description="Requests sent to you by CBOs. Each one waits for your answer." statuses={['PENDING']} empty="No referrals waiting for an answer" />;
export const NgoInformationRequestsPage = () => <ReferralList title="Information requests" description="Referrals where you asked the CBO a question. You can still accept or decline them." statuses={['MORE_INFORMATION_REQUIRED']} empty="No open questions" />;
export const ProviderAcceptedReferralsPage = () => <ReferralList title="Accepted referrals" description="Requests you agreed to support." statuses={['ACCEPTED']} empty="No accepted referrals yet" />;
export const NgoDeclinedReferralsPage = () => <ReferralList title="Declined referrals" description="Requests you could not support, with the reason you gave." statuses={['DECLINED']} empty="No declined referrals" />;
export const RehabReferralsPage = () => <ReferralList filterable title="Referrals" description="Cases referred to your centre by CBOs. New referrals wait for your decision." statuses={['PENDING']} empty="No referrals with this status" />;
export const RehabAssessmentsPage = () => (
  <ReferralList title="Assessments" description="Referrals you are assessing: you asked the referring CBO for more information before deciding on admission. You can still accept or decline them."
    statuses={['MORE_INFORMATION_REQUIRED']} empty="No referrals in assessment" />
);

// ---------------------------------------------------------------- Referral detail
type Action = 'accept' | 'decline' | 'info';

export function ProviderReferralDetailPage() {
  const { id = '' } = useParams();
  const p = useProvider();
  const q = useQuery({ queryKey: [...p.keys.referrals, id], queryFn: () => p.api.referrals.get(id) });
  const [action, setAction] = useState<Action | null>(null);
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? 'Referral not found' : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const r = q.data;
  const sr = r.supportRequest;
  const context = sr ?? r.directCase;
  if (!context) return <SectionCard><EmptyState title="Referral details unavailable" icon={Inbox} /></SectionCard>;
  const canRespond = r.status === 'PENDING' || r.status === 'MORE_INFORMATION_REQUIRED';
  const rehab = p.role === 'REHABILITATION_CENTRE';

  return (
    <>
      <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular text-sm font-semibold text-ink-subtle">{context.referenceNumber}</span>
            <StatusBadge meta={REFERRAL_STATUS[r.status]} />
            <StatusBadge meta={{ ...URGENCY[context.urgency], label: `${URGENCY[context.urgency].label} urgency` }} size="sm" />
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-[28px]">{context.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
            <CategoryTag category={context.category} />
            <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{context.community}, {context.district}</span>
            <span className="inline-flex items-center gap-1"><Users className="size-3.5" />{pluralize(sr?.peopleAffected ?? r.peopleAffected ?? 0, 'person', 'people')}</span>
          </div>
        </div>
        {canRespond && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setAction('info')}>{rehab ? <Stethoscope /> : <MessageCircleQuestion />} {rehab ? 'Request assessment information' : 'Ask for information'}</Button>
            <Button variant="destructive-outline" onClick={() => setAction('decline')}><XCircle /> Decline</Button>
            <Button onClick={() => setAction('accept')}><CheckCircle2 /> {rehab ? 'Accept for admission' : 'Accept'}</Button>
          </div>
        )}
      </header>

      {canRespond && sr?.responseDeadline && (
        <div className="mb-6 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-100">
          <Clock className="size-4" /> Please answer by <Deadline at={sr.responseDeadline} />. Other organisations may also have been asked; each answers independently.
        </div>
      )}

      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <SectionCard title="What is needed">
            <p className="text-[15px] leading-relaxed whitespace-pre-line text-ink">{sr?.description ?? r.needDescription}</p>
            {r.directCase && <DetailList items={[
              { label: 'Referral reason', value: r.reason }, { label: 'Requested service', value: r.service?.name },
              { label: 'Subcounty', value: r.subcounty }, { label: 'Preferred assistance date', value: r.preferredDate && formatDate(r.preferredDate) },
              { label: 'Message from CBO', value: r.message },
            ]} />}
            {sr && sr.requiredServices.length > 0 && <ul className="mt-4 flex flex-wrap gap-1.5">{sr.requiredServices.map((s) => <li key={s} className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-800 ring-1 ring-brand-100">{s}</li>)}</ul>}
            {r.informationRequest && <Note tone="info" label="Your question" icon={MessageCircleQuestion}>{r.informationRequest}</Note>}
            {r.informationReply && <Note tone="neutral" label="CBO reply">{r.informationReply}</Note>}
            {r.status === 'DECLINED' && r.declineReason && <Note tone="danger" label="You declined">{r.declineReason}</Note>}
            {r.status === 'ACCEPTED' && r.responseNote && <Note tone="success" label="Your note">{r.responseNote}</Note>}
          </SectionCard>
          {!!r.documents?.length && <SectionCard title="Supporting documents"><FileList files={r.documents} /></SectionCard>}
          {!!r.followUps?.length && <SectionCard title="CBO follow-ups"><ul className="divide-y divide-mist-200">
            {r.followUps.map((item) => <li key={item.id} className="py-2 text-sm">
              <time className="text-ink-muted">{formatDateTime(item.createdAt)}</time><p className="whitespace-pre-wrap break-words">{item.message}</p>
            </li>)}
          </ul></SectionCard>}
          {r.status === 'ACCEPTED' && (r.intervention
            ? <InterventionProgress intervention={r.intervention} provider={p} />
            : <CreateIntervention referralId={r.id} provider={p} />)}
        </div>
        <div className="space-y-6">
          <SectionCard title="Referred by">
            <p className="font-semibold text-ink">{context.cbo.name}</p>
            <p className="text-sm text-ink-muted">{context.cbo.district}</p>
            <div className="mt-3 space-y-1.5 text-sm">
              <a href={`mailto:${context.cbo.email}`} className="flex items-center gap-2 text-brand-700 hover:underline"><Mail className="size-4" />{context.cbo.email}</a>
              {context.cbo.phone && <a href={`tel:${context.cbo.phone.replace(/\s/g, '')}`} className="flex items-center gap-2 text-brand-700 hover:underline"><Phone className="size-4" />{context.cbo.phone}</a>}
            </div>
            <p className="mt-4 border-t border-mist-200 pt-3 text-xs text-ink-subtle">{sr ? 'Mirembe verified the report before referral.' : 'The referring CBO coordinates follow-up for this case.'}</p>
          </SectionCard>
          <SectionCard title="Referral">
            <DetailList columns={1} items={[
              { label: 'Received', value: formatDateTime(r.createdAt) },
              { label: 'Answered', value: r.respondedAt ? `${formatDateTime(r.respondedAt)}${r.respondedBy ? ` by ${r.respondedBy.fullName}` : ''}` : null },
              { label: 'Request created', value: formatDate(sr?.createdAt ?? r.createdAt) },
            ]} />
            {r.intervention && <Button asChild variant="outline" size="sm" className="mt-4 w-full"><Link to={p.paths.intervention(r.intervention.id)}>Open {p.terms.intervention} <ArrowRight /></Link></Button>}
          </SectionCard>
        </div>
      </div>
      {action && <RespondDialog referral={r} action={action} provider={p} onClose={() => setAction(null)} />}
    </>
  );
}

function actionCopy(action: Action, rehab: boolean) {
  const subject = rehab ? 'recovery programme' : 'intervention';
  return {
    accept: { title: rehab ? 'Accept this referral for admission?' : 'Accept this referral?', description: `You commit to supporting this request. The CBO is notified and you can record the ${subject} next.`, label: 'Accept referral', field: 'Note for the CBO', min: 0, required: false, tone: 'default' as const },
    decline: { title: 'Decline this referral?', description: 'The CBO is notified with your reason and can ask other organisations. This cannot be undone.', label: 'Decline', field: 'Reason', min: 5, required: true, tone: 'destructive' as const },
    info: {
      title: rehab ? 'Request information for your assessment' : 'Ask the CBO for more information',
      description: 'The CBO is notified and its reply appears here. You can still accept or decline afterwards.',
      label: 'Send question', field: 'What do you need to know?', min: 10, required: true, tone: 'default' as const,
    },
  }[action];
}

function RespondDialog({ referral, action, provider: p, onClose }: { referral: NgoReferral; action: Action; provider: Provider; onClose: () => void }) {
  const [text, setText] = useState('');
  const c = actionCopy(action, p.role === 'REHABILITATION_CENTRE');
  const respond = useActionMutation({
    mutationFn: () => action === 'accept' ? p.api.referrals.accept(referral.id, text || undefined) : action === 'decline' ? p.api.referrals.decline(referral.id, text) : p.api.referrals.requestInformation(referral.id, text),
    success: action === 'accept' ? 'Referral accepted' : action === 'decline' ? 'Referral declined' : 'Question sent to the CBO',
    invalidate: [p.keys.all],
    onSuccess: onClose,
  });
  return (
    <ConfirmDialog open onOpenChange={(o) => !o && onClose()} pending={respond.isPending} tone={c.tone} title={c.title} description={c.description} confirmLabel={c.label}
      confirmDisabled={c.required && text.trim().length < c.min} onConfirm={() => respond.mutate()}>
      <div className="space-y-2">
        <Label htmlFor="respond-text">{c.field} {!c.required && <span className="font-normal text-ink-subtle">(optional)</span>}</Label>
        <Textarea id="respond-text" rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />
        {c.min > 0 && <p className="text-xs text-ink-subtle">At least {c.min} characters.</p>}
      </div>
    </ConfirmDialog>
  );
}

// ---------------------------------------------------------------- Interventions / recovery programmes
const today = () => new Date().toISOString().slice(0, 10);
const STATUS_OPTIONS = (Object.keys(INTERVENTION_STATUS) as InterventionStatus[]).map((s) => ({ value: s, label: INTERVENTION_STATUS[s].label }));
const pct = z.string().trim().regex(/^\d{1,3}$/, 'A number from 0 to 100').refine((v) => Number(v) <= 100, 'A number from 0 to 100');

const createSchema = z.object({
  assistanceProvided: z.string().trim().min(3, 'Describe the assistance').max(500),
  description: z.string().trim().max(4000),
  status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'PARTIALLY_COMPLETED']),
  progress: pct,
  startDate: z.string(),
  expectedCompletionDate: z.string(),
}).refine((v) => v.status !== 'NOT_STARTED' || Number(v.progress) === 0, { message: 'Must be 0 until the work starts', path: ['progress'] });
const updateSchema = z.object({
  note: z.string().trim().min(3, 'Write a short progress note').max(4000),
  status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'PARTIALLY_COMPLETED', 'COMPLETED', 'UNSUCCESSFUL']),
  progress: pct,
  outcome: z.string().trim().max(4000),
  expectedCompletionDate: z.string(),
  challenges: z.string().trim().max(4000),
  evidenceSummary: z.string().trim().max(4000),
}).refine((v) => !['COMPLETED', 'UNSUCCESSFUL'].includes(v.status) || v.outcome.length >= 3, { message: 'Record the outcome', path: ['outcome'] });

function CreateIntervention({ referralId, provider: p }: { referralId: string; provider: Provider }) {
  const rehab = p.role === 'REHABILITATION_CENTRE';
  const form = useForm<z.infer<typeof createSchema>>({ resolver: zodResolver(createSchema), defaultValues: { assistanceProvided: '', description: '', status: 'NOT_STARTED', progress: '0', startDate: '', expectedCompletionDate: '' } });
  const create = useActionMutation({
    mutationFn: (v: z.infer<typeof createSchema>) => p.api.interventions.create(referralId, { assistanceProvided: v.assistanceProvided, description: v.description || undefined, status: v.status, progress: Number(v.progress), startDate: v.startDate || undefined, expectedCompletionDate: v.expectedCompletionDate || undefined }),
    success: `${p.terms.Intervention} recorded`, successDescription: 'The CBO can now follow its progress.', invalidate: [p.keys.all],
    onError: (err) => applyServerErrors(form, err),
  });
  return (
    <SectionCard title={`Record the ${p.terms.intervention}`} description={rehab ? 'Describe the programme you will run. The CBO sees its status and progress, not clinical notes.' : 'Tell the CBO what support you will provide.'}>
      <Form {...form}>
        <form onSubmit={form.handleSubmit((v) => create.mutate(v))} noValidate className="space-y-4">
          <TextField control={form.control} name="assistanceProvided" label={rehab ? 'Programme' : 'Assistance'} placeholder={rehab ? 'e.g. Twelve-week residential recovery programme' : 'e.g. Two-week food parcel and nutrition screening'} />
          <TextareaField control={form.control} name="description" label="Details" optional rows={3} maxLength={4000} />
          <div className="grid gap-4 sm:grid-cols-3">
            <SelectField control={form.control} name="status" label="Status" options={STATUS_OPTIONS.slice(0, 3)} />
            <TextField control={form.control} name="progress" label="Progress (%)" inputMode="numeric" />
            <TextField control={form.control} name="startDate" label="Start date" type="date" optional max={today()} />
          </div>
          <TextField control={form.control} name="expectedCompletionDate" label="Expected completion" type="date" optional className="sm:w-1/3" />
          <div className="flex justify-end"><Button type="submit" disabled={create.isPending}>{create.isPending ? <Loader2 className="animate-spin" /> : <Plus />} Record {p.terms.intervention}</Button></div>
        </form>
      </Form>
    </SectionCard>
  );
}

function InterventionProgress({ intervention: i, provider: p }: { intervention: Intervention; provider: Provider }) {
  const closed = CLOSED.includes(i.status);
  const blank = (x: Intervention) => ({
    note: '', status: x.status, progress: String(x.progress), outcome: x.outcome ?? '', expectedCompletionDate: x.expectedCompletionDate?.slice(0, 10) ?? '',
    challenges: x.challenges ?? '', evidenceSummary: x.evidenceSummary ?? '',
  });
  const form = useForm<z.infer<typeof updateSchema>>({ resolver: zodResolver(updateSchema), defaultValues: blank(i) });
  const [evidence, setEvidence] = useState<StoredFile[]>([]);
  const attached = useQuery({
    queryKey: ['files', 'INTERVENTION_EVIDENCE'], queryFn: () => fileService.list('INTERVENTION_EVIDENCE'), enabled: !!i.evidenceFileIds?.length,
  });
  const status = form.watch('status');
  useEffect(() => { if (status === 'COMPLETED') form.setValue('progress', '100'); }, [status, form]);
  const update = useActionMutation({
    mutationFn: (v: z.infer<typeof updateSchema>) => p.api.interventions.update(i.id, {
      note: v.note, status: v.status, progress: Number(v.progress), outcome: v.outcome || undefined, expectedCompletionDate: v.expectedCompletionDate || undefined,
      challenges: v.challenges || undefined, evidenceSummary: v.evidenceSummary || undefined, evidenceFileIds: evidence.length ? evidence.map((f) => f.id) : undefined,
    }),
    success: (x) => (x.status === 'COMPLETED' ? `${p.terms.Intervention} completed` : 'Progress updated'),
    successDescription: (x) => (x.status === 'COMPLETED' ? 'The CBO will confirm the outcome with the household.' : undefined),
    invalidate: [p.keys.all],
    onSuccess: (x) => { form.reset(blank(x)); setEvidence([]); },
    onError: (err) => applyServerErrors(form, err),
  });
  return (
    <SectionCard title={p.terms.Intervention} action={<StatusBadge meta={INTERVENTION_STATUS[i.status]} />}>
      <p className="font-medium text-ink">{i.assistanceProvided}</p>
      {i.description && <p className="mt-1 text-sm text-ink-muted">{i.description}</p>}
      <div className="mt-4 flex items-center gap-3"><Progress value={i.progress} className="h-2" aria-label="Progress" /><span className="tabular w-11 text-right text-sm font-semibold">{i.progress}%</span></div>
      {i.updateRequestedAt && !closed && <Note tone="info" label={`The CBO asked for an update ${formatRelative(i.updateRequestedAt)}`}>{i.updateRequestNote ?? 'Please post a progress update.'}</Note>}
      <DetailList className="mt-4" columns={3} items={[
        { label: 'Started', value: i.startDate ? formatDate(i.startDate) : null },
        { label: 'Expected completion', value: i.expectedCompletionDate ? formatDate(i.expectedCompletionDate) : null },
        { label: 'Completed', value: i.completionDate ? formatDate(i.completionDate) : null },
        { label: 'Outcome', value: i.outcome },
        { label: 'Challenges', value: i.challenges },
        { label: 'Evidence summary', value: i.evidenceSummary },
      ]} />
      {!!i.evidenceFileIds?.length && <div className="mt-4"><p className="mb-2 text-sm font-medium text-ink">Evidence</p><FileList files={attached.data?.filter((f) => i.evidenceFileIds!.includes(f.id))} /></div>}
      {!closed && (
        <Form {...form}>
          <form onSubmit={form.handleSubmit((v) => update.mutate(v))} noValidate className="mt-6 space-y-4 border-t border-mist-200 pt-5">
            <p className="text-sm font-semibold text-ink">Post an update</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField control={form.control} name="status" label="Status" options={STATUS_OPTIONS} />
              <TextField control={form.control} name="progress" label="Progress (%)" inputMode="numeric" disabled={status === 'COMPLETED'} />
            </div>
            <TextareaField control={form.control} name="note" label="What happened" rows={3} maxLength={4000}
              description={p.role === 'REHABILITATION_CENTRE' ? 'Visible to the referring CBO. Do not include clinical details.' : undefined} />
            {CLOSED.includes(status) && <TextareaField control={form.control} name="outcome" label="Outcome" rows={2} maxLength={4000} description={`Closing the ${p.terms.intervention} cannot be undone.`} />}
            <TextField control={form.control} name="expectedCompletionDate" label="Expected completion" type="date" optional className="sm:w-1/2" />
            <TextareaField control={form.control} name="challenges" label="Challenges" optional rows={2} maxLength={4000} />
            <TextareaField control={form.control} name="evidenceSummary" label="Evidence summary" optional rows={2} maxLength={4000} />
            <DocumentField purpose="INTERVENTION_EVIDENCE" value={evidence} onChange={setEvidence} label="Add evidence"
              description={p.role === 'REHABILITATION_CENTRE' ? 'The referring CBO can open these. Do not upload clinical records.' : 'The referring CBO can open these.'} />
            <div className="flex justify-end"><Button type="submit" disabled={update.isPending}>{update.isPending && <Loader2 className="animate-spin" />} Save update</Button></div>
          </form>
        </Form>
      )}
      {i.updates && i.updates.length > 0 && (
        <div className="mt-6 border-t border-mist-200 pt-5">
          <p className="mb-3 text-sm font-semibold text-ink">History</p>
          <ol className="space-y-3">
            {i.updates.map((u) => (
              <li key={u.id} className="flex gap-3 text-sm">
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-500" />
                <div><p className="text-ink">{u.note}</p><p className="text-xs text-ink-subtle">{formatDateTime(u.createdAt)} · {INTERVENTION_STATUS[u.status].label} · {u.progress}%{u.author && ` · ${u.author.fullName}`}</p></div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </SectionCard>
  );
}

function InterventionList({ title, description, statuses, empty }: { title: string; description: string; statuses: InterventionStatus[]; empty: string }) {
  const p = useProvider();
  const list = useListState([] as const);
  const q = useQuery({
    queryKey: [...p.keys.interventions, statuses, list.page],
    queryFn: () => p.api.interventions.list({ status: statuses, page: list.page, pageSize: list.pageSize }),
    placeholderData: (prev) => prev,
  });
  const columns = useMemo<ColumnDef<NgoInterventionListItem, unknown>[]>(() => [
    { header: p.role === 'REHABILITATION_CENTRE' ? 'Programme' : 'Support', cell: ({ row }) => <div className="max-w-72 min-w-0"><Link to={p.paths.intervention(row.original.id)} className="font-medium text-ink hover:underline">{row.original.assistanceProvided}</Link><p className="tabular text-xs text-ink-subtle">{(row.original.referral.supportRequest ?? row.original.referral.directCase)?.referenceNumber}</p></div> },
    { header: 'Where', meta: { className: 'hidden lg:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{(row.original.referral.supportRequest ?? row.original.referral.directCase)?.community}, {(row.original.referral.supportRequest ?? row.original.referral.directCase)?.district}</span> },
    { header: 'CBO', meta: { className: 'hidden xl:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{(row.original.referral.supportRequest ?? row.original.referral.directCase)?.cbo.name}</span> },
    { header: 'Progress', meta: { className: 'hidden md:table-cell w-48' }, cell: ({ row }) => <div className="flex items-center gap-2"><Progress value={row.original.progress} className="h-1.5" /><span className="tabular w-9 text-right text-xs font-semibold">{row.original.progress}%</span></div> },
    { header: 'Updated', meta: { className: 'hidden md:table-cell' }, cell: ({ row }) => <span className="text-ink-muted">{formatRelative(row.original.updatedAt)}</span> },
    { header: 'Status', cell: ({ row }) => <StatusBadge meta={INTERVENTION_STATUS[row.original.status]} size="sm" /> },
  ], [p.paths, p.role]);
  return (
    <>
      <PageHeader title={title} description={description} />
      <DataTable columns={columns} data={q.data?.data} isLoading={q.isLoading} error={q.error} onRetry={() => void q.refetch()} meta={q.data?.meta} onPageChange={list.setPage}
        rowHref={(i) => p.paths.intervention(i.id)} empty={<EmptyState icon={Activity} title={empty} />} />
    </>
  );
}

export const NgoInterventionsPage = () => <InterventionList title="Interventions" description="Support you are delivering now. Post updates so the CBO can follow." statuses={ACTIVE} empty="No active interventions" />;
export const NgoCompletedInterventionsPage = () => <InterventionList title="Completed interventions" description="Closed interventions and their outcomes." statuses={CLOSED} empty="No completed interventions yet" />;
export const RehabProgrammesPage = () => <InterventionList title="Recovery programmes" description="Programmes running for referred clients. Post updates so the referring CBO can follow." statuses={ACTIVE} empty="No active recovery programmes" />;
export const RehabCompletedProgrammesPage = () => <InterventionList title="Completed programmes" description="Closed recovery programmes and their outcomes." statuses={CLOSED} empty="No completed programmes yet" />;

// ---------------------------------------------------------------- Intervention / programme detail
export function ProviderInterventionDetailPage() {
  const { id = '' } = useParams();
  const p = useProvider();
  const q = useQuery({ queryKey: [...p.keys.interventions, 'detail', id], queryFn: () => p.api.interventions.get(id) });
  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} title={q.error instanceof ApiError && q.error.isNotFound ? `${p.terms.Intervention} not found` : undefined} onRetry={() => void q.refetch()} /></SectionCard>;
  const i = q.data;
  const sr = i.referral.supportRequest;
  const context = sr ?? i.referral.directCase;
  if (!context) return <SectionCard><EmptyState title="Referral details unavailable" icon={Inbox} /></SectionCard>;
  return (
    <>
      <header className="mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="tabular text-sm font-semibold text-ink-subtle">{context.referenceNumber}</span>
          <StatusBadge meta={INTERVENTION_STATUS[i.status]} />
        </div>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-[28px]">{i.assistanceProvided}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
          <CategoryTag category={context.category} />
          <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{context.community}, {context.district}</span>
          {sr && <span className="inline-flex items-center gap-1"><Users className="size-3.5" />{pluralize(sr.peopleAffected, 'person', 'people')}</span>}
        </div>
      </header>
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <InterventionProgress intervention={i} provider={p} />
        <div className="space-y-6">
          <SectionCard title={sr ? 'Support request' : 'Direct referral'}>
            <p className="font-medium text-ink">{context.title}</p>
            {sr && <p className="mt-1 line-clamp-6 text-sm whitespace-pre-line text-ink-muted">{sr.description}</p>}
            <Button asChild variant="outline" size="sm" className="mt-4 w-full"><Link to={p.paths.referral(i.referral.id)}>Open referral <ArrowRight /></Link></Button>
          </SectionCard>
          <SectionCard title="Referring CBO">
            <p className="font-semibold text-ink">{context.cbo.name}</p>
            <div className="mt-3 space-y-1.5 text-sm">
              <a href={`mailto:${context.cbo.email}`} className="flex items-center gap-2 text-brand-700 hover:underline"><Mail className="size-4" />{context.cbo.email}</a>
              {context.cbo.phone && <a href={`tel:${context.cbo.phone.replace(/\s/g, '')}`} className="flex items-center gap-2 text-brand-700 hover:underline"><Phone className="size-4" />{context.cbo.phone}</a>}
            </div>
          </SectionCard>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Progress tracking (rehabilitation)
export function RehabProgressTrackingPage() {
  const p = useProvider();
  const q = useQuery({
    queryKey: [...p.keys.interventions, 'progress'],
    queryFn: () => p.api.interventions.list({ status: ACTIVE, pageSize: 100, sortBy: 'updatedAt', sortOrder: 'asc' }),
  });
  const items = q.data?.data ?? [];
  const stale = (iso: string) => Date.now() - new Date(iso).getTime() > 14 * 86_400_000;
  return (
    <>
      <PageHeader title="Progress tracking" description="Every running programme, least recently updated first. Programmes without an update for two weeks are flagged so the referring CBO is not left without news." />
      {q.isLoading ? <StatGridSkeleton count={3} /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : items.length === 0 ? (
        <SectionCard><EmptyState icon={TrendingUp} title="No programmes running" description="Accepted referrals appear here once you record a recovery programme." action={<Button asChild variant="outline"><Link to={p.paths.accepted}>Accepted referrals</Link></Button>} /></SectionCard>
      ) : (
        <>
          {q.data && q.data.meta.total > items.length && <p className="mb-3 text-sm text-ink-muted">Showing the {items.length} least recently updated of {q.data.meta.total} programmes.</p>}
          <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {items.map((i) => (
              <li key={i.id}>
                <Link to={p.paths.intervention(i.id)} className="block h-full rounded-xl border border-mist-200 bg-white p-5 shadow-card transition-shadow hover:shadow-raised">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="tabular text-xs font-semibold text-ink-subtle">{(i.referral.supportRequest ?? i.referral.directCase)?.referenceNumber}</p>
                      <p className="truncate font-semibold text-ink">{i.assistanceProvided}</p>
                    </div>
                    <StatusBadge meta={INTERVENTION_STATUS[i.status]} size="sm" />
                  </div>
                  <div className="mt-4 flex items-center gap-3"><Progress value={i.progress} className="h-2" aria-label={`${i.assistanceProvided} progress`} /><span className="tabular w-11 text-right text-sm font-semibold">{i.progress}%</span></div>
                  <p className={cn('mt-3 text-xs', stale(i.updatedAt) ? 'font-semibold text-amber-700' : 'text-ink-subtle')}>
                    {stale(i.updatedAt) ? 'No update for over two weeks · ' : 'Updated '}{formatRelative(i.updatedAt)}
                  </p>
                  <p className="mt-1 text-xs text-ink-subtle">Referred by {(i.referral.supportRequest ?? i.referral.directCase)?.cbo.name}</p>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
