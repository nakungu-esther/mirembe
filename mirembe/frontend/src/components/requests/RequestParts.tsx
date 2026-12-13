import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Clock, HandHeart, Mail, MessageCircleQuestion, MessageSquareReply, Phone, Send } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CategoryTag } from '@/components/common/CategoryTag';
import { DetailList } from '@/components/common/DetailList';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { INTERVENTION_STATUS, REFERRAL_STATUS, REQUEST_STATUS, UNRESOLVED_REASON, URGENCY } from '@/constants/status';
import { cn } from '@/lib/utils';
import type { ReferralStatus, SupportRequestDetail } from '@/types/api';
import { formatDate, formatDateTime, formatNumber, formatRelative, pluralize } from '@/utils/format';

type DetailReferral = SupportRequestDetail['referrals'][number];

/** Header block for a support request: reference, title, status and urgency. */
export function RequestHeader({ request, actions }: { request: SupportRequestDetail; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="tabular text-sm font-semibold text-ink-subtle">{request.referenceNumber}</span>
          <StatusBadge meta={REQUEST_STATUS[request.status]} />
          <StatusBadge meta={{ ...URGENCY[request.urgency], label: `${URGENCY[request.urgency].label} urgency` }} size="sm" />
        </div>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-[28px]">{request.title}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
          <CategoryTag category={request.category} />
          <span>{request.community}, {request.district}</span>
          <span>{pluralize(request.peopleAffected, 'person', 'people')} affected</span>
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** Shown while a request is unresolved or escalated: it must never be missed. */
export function UnresolvedBanner({ request, children }: { request: SupportRequestDetail; children?: ReactNode }) {
  if (request.status !== 'UNRESOLVED' && request.status !== 'ESCALATED') return null;
  const escalated = request.status === 'ESCALATED';
  return (
    <div role="status" className="mb-6 flex flex-col gap-4 rounded-xl border border-red-200 bg-gradient-to-r from-red-50 to-white p-5 sm:flex-row sm:items-center">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-red-100 text-red-700"><AlertTriangle className="size-5" /></span>
      <div className="flex-1 text-sm">
        <p className="font-semibold text-red-900">{escalated ? 'Escalated by the administrator' : 'This request is unresolved'}</p>
        <p className="mt-0.5 text-red-800/80">
          {request.unresolvedReason ? UNRESOLVED_REASON[request.unresolvedReason] : 'No NGO has taken this request on yet'}
          {request.unresolvedAt && ` · flagged ${formatRelative(request.unresolvedAt)}`}.
          {escalated && request.escalationNotes && <> Note: “{request.escalationNotes}”</>}
        </p>
      </div>
      {children}
    </div>
  );
}

/** Counts per referral status, used above the referral board. */
export function ReferralTally({ referrals }: { referrals: { status: ReferralStatus }[] }) {
  const count = (s: ReferralStatus) => referrals.filter((r) => r.status === s).length;
  const items: [string, number, string][] = [
    ['Sent', referrals.length, 'text-ink'],
    ['Accepted', count('ACCEPTED'), 'text-emerald-700'],
    ['Pending', count('PENDING'), 'text-amber-700'],
    ['Need info', count('MORE_INFORMATION_REQUIRED'), 'text-brand-600'],
    ['Declined', count('DECLINED'), 'text-red-600'],
  ];
  return (
    <dl className="grid grid-cols-5 divide-x divide-mist-200 rounded-xl border border-mist-300 bg-mist-50">
      {items.map(([label, n, color]) => (
        <div key={label} className="px-2 py-3 text-center">
          <dd className={cn('tabular text-xl font-bold', color)}>{formatNumber(n)}</dd>
          <dt className="text-[11px] font-medium tracking-wide text-ink-subtle uppercase">{label}</dt>
        </div>
      ))}
    </dl>
  );
}

/**
 * One card per NGO the request was sent to. Each NGO's answer is shown independently,
 * along with any question it asked and the intervention it is delivering.
 */
export function ReferralBoard({ referrals, renderActions, emptyAction, ngoHref }: {
  referrals: DetailReferral[];
  renderActions?: (r: DetailReferral) => ReactNode;
  emptyAction?: ReactNode;
  /** Opens the organisation that received this referral. */
  ngoHref?: (ngoId: string) => string;
}) {
  if (referrals.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-mist-300 px-6 py-10 text-center">
        <Send className="size-6 text-ink-subtle" />
        <p className="text-sm font-medium text-ink">No NGOs have been contacted yet</p>
        {emptyAction}
      </div>
    );
  }
  return (
    <ul className="grid gap-3 xl:grid-cols-2">
      {referrals.map((r) => (
        <li key={r.id} className={cn('flex flex-col rounded-xl border bg-white p-4', r.status === 'DECLINED' ? 'border-mist-300 bg-mist-50/60' : 'border-mist-300')}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600"><HandHeart className="size-4" /></span>
              <div className="min-w-0">
                {ngoHref
                  ? <Link to={ngoHref(r.ngo.id)} className="truncate font-semibold text-brand-700 hover:underline">{r.ngo.name}</Link>
                  : <p className="truncate font-semibold text-ink">{r.ngo.name}</p>}
                <p className="text-xs text-ink-subtle">Sent {formatDate(r.createdAt)}{r.respondedAt && ` · answered ${formatRelative(r.respondedAt)}`}</p>
              </div>
            </div>
            <StatusBadge meta={REFERRAL_STATUS[r.status]} size="sm" />
          </div>

          {r.status === 'DECLINED' && r.declineReason && <Note tone="danger" label="Reason for declining">{r.declineReason}</Note>}
          {r.status === 'ACCEPTED' && r.responseNote && <Note tone="success" label="Note">{r.responseNote}</Note>}
          {r.informationRequest && (
            <Note tone="info" label="Question from the NGO" icon={MessageCircleQuestion}>{r.informationRequest}</Note>
          )}
          {r.informationReply && <Note tone="neutral" label="CBO reply" icon={MessageSquareReply}>{r.informationReply}</Note>}

          {r.intervention && (
            <div className="mt-3 rounded-lg bg-mist-50 p-3 ring-1 ring-mist-200">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate font-medium text-ink">{r.intervention.assistanceProvided}</span>
                <StatusBadge meta={INTERVENTION_STATUS[r.intervention.status]} size="sm" />
              </div>
              <div className="mt-2.5 flex items-center gap-3">
                <Progress value={r.intervention.progress} className="h-1.5" />
                <span className="tabular w-9 text-right text-xs font-semibold text-brand-800">{r.intervention.progress}%</span>
              </div>
              {r.intervention.outcome && <p className="mt-2 text-xs text-ink-muted">Outcome: {r.intervention.outcome}</p>}
              {r.intervention.updates && r.intervention.updates.length > 0 && (
                <ul className="mt-3 space-y-2 border-t border-mist-200 pt-3">
                  {r.intervention.updates.slice(0, 3).map((u) => (
                    <li key={u.id} className="text-xs text-ink-muted"><span className="text-ink-subtle">{formatDateTime(u.createdAt)}:</span> {u.note}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
            <div className="flex gap-3 text-xs text-ink-subtle">
              {r.ngo.email && <a href={`mailto:${r.ngo.email}`} className="inline-flex items-center gap-1 hover:text-brand-700"><Mail className="size-3" />{r.ngo.email}</a>}
              {r.ngo.phone && <span className="inline-flex items-center gap-1"><Phone className="size-3" />{r.ngo.phone}</span>}
            </div>
            {renderActions?.(r)}
          </div>
        </li>
      ))}
    </ul>
  );
}

const NOTE_TONE = {
  danger: 'bg-red-50/70 text-red-900 ring-red-100',
  success: 'bg-brand-50/70 text-ink ring-brand-100',
  info: 'bg-brand-50 text-brand-800 ring-brand-100',
  neutral: 'bg-mist-100 text-ink ring-mist-300',
};

export function Note({ tone, label, icon: Icon, children }: { tone: keyof typeof NOTE_TONE; label: string; icon?: typeof Mail; children: ReactNode }) {
  return (
    <div className={cn('mt-3 rounded-lg px-3 py-2.5 text-sm ring-1', NOTE_TONE[tone])}>
      <p className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide uppercase opacity-70">{Icon && <Icon className="size-3" />}{label}</p>
      <p className="whitespace-pre-line">{children}</p>
    </div>
  );
}

/** The verified case and key details of a support request. */
export function RequestDetails({ request, showReporter, reportTo }: { request: SupportRequestDetail; showReporter?: boolean; reportTo?: string }) {
  const verification = request.report.verifications[0];
  return (
    <SectionCard title="Request details">
      <p className="text-sm whitespace-pre-line text-ink">{request.description}</p>
      {request.requiredServices.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-1.5">
          {request.requiredServices.map((s) => <li key={s} className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-800 ring-1 ring-brand-100">{s}</li>)}
        </ul>
      )}
      <DetailList className="mt-6 border-t border-mist-200 pt-5" items={[
        { label: 'CBO', value: request.cbo.name },
        { label: 'Created by', value: request.createdBy.fullName },
        { label: 'Report', value: reportTo ? <Link to={reportTo} className="font-semibold text-brand-700 hover:underline">{request.report.referenceNumber}</Link> : request.report.referenceNumber },
        { label: 'Reported', value: formatDate(request.report.createdAt) },
        ...(showReporter ? [{ label: 'Reporter', value: [request.report.reporterName, request.report.reporterContact].filter(Boolean).join(' · ') || null }] : []),
        { label: 'Response window', value: `${request.responseWindowHours} hours` },
        { label: 'Response deadline', value: request.responseDeadline ? <Deadline at={request.responseDeadline} /> : null },
        ...(verification ? [{ label: `Verified ${formatDate(verification.verificationDate)}`, value: verification.findings, wide: true }] : []),
      ]} />
    </SectionCard>
  );
}

export function Deadline({ at }: { at: string }) {
  const past = new Date(at).getTime() < Date.now();
  return (
    <span className={cn('inline-flex items-center gap-1.5', past ? 'text-red-700' : 'text-ink')}>
      <Clock className="size-3.5" /> {formatDateTime(at)} <span className="text-ink-subtle">({formatRelative(at)})</span>
    </span>
  );
}

/** Key dates of the request's life, newest last. */
export function RequestTimeline({ request }: { request: SupportRequestDetail }) {
  const events = [
    { at: request.createdAt, label: 'Support request created' },
    request.dispatchedAt && { at: request.dispatchedAt, label: `Sent to ${pluralize(request.referrals.length, 'NGO')}` },
    ...request.referrals.filter((r) => r.respondedAt).map((r) => ({ at: r.respondedAt!, label: `${r.ngo.name}: ${REFERRAL_STATUS[r.status].label.toLowerCase()}` })),
    request.unresolvedAt && { at: request.unresolvedAt, label: 'Flagged as unresolved', danger: true },
    request.escalatedAt && { at: request.escalatedAt, label: `Escalated${request.escalatedBy ? ` by ${request.escalatedBy.fullName}` : ''}`, danger: true },
    request.outcomeConfirmedAt && { at: request.outcomeConfirmedAt, label: request.status === 'RESOLVED' ? 'Outcome confirmed: need addressed' : 'Outcome recorded' },
  ].filter(Boolean) as { at: string; label: string; danger?: boolean }[];
  events.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  return (
    <SectionCard title="Timeline">
      <ol className="space-y-4">
        {events.map((e, i) => (
          <li key={i} className="flex gap-3 text-sm">
            <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', e.danger ? 'bg-red-500' : 'bg-brand-500')} />
            <div><p className="text-ink">{e.label}</p><p className="text-xs text-ink-subtle">{formatDateTime(e.at)}</p></div>
          </li>
        ))}
      </ol>
      {request.outcomeSummary && <Note tone={request.status === 'RESOLVED' ? 'success' : 'neutral'} label="Outcome">{request.outcomeSummary}</Note>}
    </SectionCard>
  );
}

export function RefLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} className="tabular font-semibold text-brand-700 hover:text-ink hover:underline">{children}</Link>;
}
