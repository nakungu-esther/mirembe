import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Ban, CalendarX, Check, CheckCircle2, Circle, Clock, FileText, History, Loader2, Plus, RefreshCw, Search, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { ErrorState } from '@/components/common/ErrorState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { SelectField, TextField, applyServerErrors } from '@/components/forms/fields';
import { DOCUMENT_TYPE, ORG_STATUS } from '@/constants/status';
import { ORG_PATHS, ROLE_BASE, ROLE_LABEL } from '@/constants/navigation';
import { registrationRows } from './SharedPages';
import type { OrgRole } from '@/types/api';
import { useAuth, useCurrentUser } from '@/hooks/useAuth';
import { useActionMutation } from '@/hooks/useActionMutation';
import { organizationService } from '@/services/organizationService';
import { cn } from '@/lib/utils';
import { VerificationWorkflow } from '@/components/verification/VerificationWorkflow';
import type { VerificationDocument, VerificationDocumentType, VerificationInfo } from '@/types/api';
import { formatDate, formatDateTime } from '@/utils/format';

export const verificationKey = ['organization', 'verification'] as const;

/**
 * The organisation's registration area: its verification status, what the administrator still
 * needs, and the documents it has submitted. Usable before verification; the API keeps every
 * operational feature closed until an administrator approves the organisation.
 */
export function VerificationPage() {
  const user = useCurrentUser();
  const { reload } = useAuth();
  const q = useQuery({ queryKey: verificationKey, queryFn: organizationService.verification, refetchInterval: 60_000 });
  const status = q.data?.verificationStatus;

  // When the administrator decides, refresh the session so the workspace unlocks (or locks) at once.
  useEffect(() => {
    if (status && user.organization && status !== user.organization.verificationStatus) void reload();
  }, [status, user.organization, reload]);

  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !q.data) return <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard>;
  const v = q.data;
  const base = ROLE_BASE[user.role];
  const paths = ORG_PATHS[v.type as OrgRole];
  const editable = v.verificationStatus !== 'VERIFIED';
  const registration = registrationRows(v.registrationDetails);
  const primaryNumber = ['CBO registration number', 'NGO Bureau number', 'Legal registration number'];
  const hasPrimaryNumber = registration.some((row) => primaryNumber.includes(row.label) && row.value === v.registrationNumber);

  return (
    <div className="@container space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-linear-to-br from-brand-600 via-brand-700 to-brand-900 px-4 py-5 text-white shadow-card sm:px-6 sm:py-6">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/15 sm:size-12"><ShieldCheck aria-hidden="true" className="size-5" /></span>
          <div className="min-w-0">
            <h1 className="text-2xl leading-tight font-bold tracking-tight text-white sm:text-[28px]">Verification</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="wrap-anywhere text-sm font-medium text-brand-100">{v.name}</span>
              <StatusBadge meta={ORG_STATUS[v.verificationStatus]} />
            </div>
            {!editable && (
              <p className="mt-2 text-sm text-brand-100">
                {v.verifiedAt ? `Verified on ${formatDate(v.verifiedAt)}.` : 'Your organisation is verified.'}
                {v.verificationExpiresAt && <> Valid until {formatDate(v.verificationExpiresAt)}.</>}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="on-dark" size="sm" onClick={() => void q.refetch()} disabled={q.isFetching}>
            <RefreshCw aria-hidden="true" className={q.isFetching ? 'motion-safe:animate-spin' : undefined} /> Check status
          </Button>
          {!editable && <Button asChild variant="accent" size="sm"><Link to={`${base}/dashboard`}>Go to dashboard <ArrowRight /></Link></Button>}
        </div>
      </header>

      {editable && <StatusPanel info={v} />}
      <VerificationWorkflow data={v.workflow} type={v.type} canEdit={user.role !== 'CBO' || !!user.permissions?.includes('PROFILE_MANAGE')} onChange={() => { void q.refetch(); }} />

      <div className="grid items-start gap-4 *:min-w-0 @min-[46rem]:grid-cols-[minmax(0,1.75fr)_minmax(16rem,1fr)]">
        <div className="space-y-4">
          {v.verificationDocuments.some((document) => !document.fileId) && <Documents info={{ ...v, verificationDocuments: v.verificationDocuments.filter((document) => !document.fileId) }} editable={false} />}
          <SectionCard title={<span className="flex items-center gap-2"><FileText aria-hidden="true" className="size-4 text-brand-600" /> Registration details</span>} className="border-brand-200 [&>header]:bg-brand-50/80" action={editable && <Button asChild variant="ghost" size="sm"><Link to={paths.profile}>Edit profile <ArrowRight /></Link></Button>}>
            <div className="@container space-y-4">
              <RegistrationRows rows={[
                { label: 'Organisation', value: v.name },
                { label: 'Type', value: ROLE_LABEL[v.type as OrgRole] },
                { label: 'Registration number', value: hasPrimaryNumber ? null : v.registrationNumber },
                ...registration,
                { label: 'District', value: v.district },
              ]} />
              <div>
                <h3 className="mb-1 text-xs font-semibold text-brand-800">Contact details</h3>
                <RegistrationRows rows={[
                  { label: 'Email', value: v.email },
                  { label: 'Contact person', value: v.contactPerson },
                  { label: 'Phone', value: v.phone },
                  { label: 'Address', value: v.address },
                ]} />
              </div>
              {v.description && (
                <div className="border-t border-mist-200 pt-3">
                  <h3 className="text-xs font-semibold text-brand-800">About the organisation</h3>
                  <p className="mt-1.5 wrap-anywhere text-sm leading-relaxed whitespace-pre-line text-ink-muted">{v.description}</p>
                </div>
              )}
            </div>
          </SectionCard>
        </div>
        <aside className="space-y-4">
          <Timeline info={v} />
          {editable && (
            <SectionCard title="Review checklist" className="border-brand-200 [&>header]:bg-brand-50/80">
              <ul className="space-y-3">
                {v.checklist.map((c) => (
                  <li key={c.key} className="flex items-start gap-3 text-sm">
                    {c.done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-brand-600" /> : <Circle className="mt-0.5 size-4 shrink-0 text-ink-subtle" />}
                    <span className={c.done ? 'text-ink' : 'text-ink-muted'}>{c.label}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2 border-t border-mist-200 pt-4">
                <Button asChild variant="outline" size="sm"><Link to={paths.profile}>Profile</Link></Button>
                <Button asChild variant="outline" size="sm"><Link to={paths.services}>Services</Link></Button>
              </div>
            </SectionCard>
          )}
        </aside>
      </div>
    </div>
  );
}

function RegistrationRows({ rows }: { rows: { label: string; value?: string | null }[] }) {
  return (
    <dl className="divide-y divide-mist-200 text-sm">
      {rows.filter(({ value }) => value?.trim()).map(({ label, value }) => (
        <div key={label} className="grid gap-0.5 py-2 @min-[27rem]:grid-cols-[9rem_minmax(0,1fr)] @min-[27rem]:gap-3">
          <dt className="text-xs leading-5 font-medium text-ink-muted">{label}</dt>
          <dd className="wrap-anywhere font-medium text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function StatusPanel({ info }: { info: VerificationInfo }) {
  const [confirm, setConfirm] = useState(false);
  const resubmit = useActionMutation({
    mutationFn: organizationService.resubmit,
    success: 'Sent for review again',
    successDescription: 'The administrator has been notified.',
    invalidate: [verificationKey],
    onSuccess: () => setConfirm(false),
  });
  const s = info.verificationStatus;
  if (s === 'EXPIRED' || s === 'UNAVAILABLE') {
    const expired = s === 'EXPIRED';
    return (
      <div className={cn('rounded-xl border px-4 py-3.5 sm:px-5', expired ? 'border-red-200 bg-gradient-to-r from-red-50 to-white' : 'border-mist-300 bg-gradient-to-r from-mist-200/60 to-white')}>
        <div className="flex flex-wrap items-start gap-3">
          <span className={cn('grid size-10 shrink-0 place-items-center rounded-lg', expired ? 'bg-red-100 text-red-700' : 'bg-white text-ink-muted')}>{expired ? <CalendarX className="size-5" /> : <Ban className="size-5" />}</span>
          <div className="min-w-[min(100%,15rem)] flex-1">
            <p className={cn('font-semibold', expired ? 'text-red-900' : 'text-ink')}>{expired ? 'Your verification has expired' : 'Verification could not be completed'}</p>
            {expired
              ? <p className="mt-1 text-sm text-ink-muted">It relied on a permit or licence that expired{info.verificationExpiresAt ? ` on ${formatDate(info.verificationExpiresAt)}` : ''}. Case work is paused until you are verified again.</p>
              : info.unavailableReason && <p className="mt-2 rounded-lg bg-white/80 p-3 text-sm whitespace-pre-line text-ink ring-1 ring-mist-300"><span className="mb-1 block text-[11px] font-semibold tracking-wide text-ink-muted uppercase">Explanation from the administrator</span>{info.unavailableReason}</p>}
            <p className="mt-3 text-sm text-ink-muted">{expired ? 'Add your renewed permit or licence below, then send your registration for review.' : 'When the issue is resolved, or if you can provide other evidence, send your registration for review again.'}</p>
          </div>
          <Button onClick={() => setConfirm(true)}><RefreshCw /> Resubmit for review</Button>
        </div>
        <ConfirmDialog open={confirm} onOpenChange={setConfirm} pending={resubmit.isPending} onConfirm={() => resubmit.mutate()}
          title="Send your registration for review?" description="Your status returns to pending verification and an administrator is notified." confirmLabel="Resubmit" />
      </div>
    );
  }
  if (s === 'REJECTED') {
    return (
      <div className="rounded-xl border border-red-200 bg-gradient-to-r from-red-50 to-white px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-red-100 text-red-700"><ShieldAlert className="size-5" /></span>
          <div className="min-w-[min(100%,15rem)] flex-1">
            <p className="font-semibold text-red-900">Verification was not approved</p>
            {info.rejectionReason && <p className="mt-2 rounded-lg bg-white/80 p-3 text-sm whitespace-pre-line text-ink ring-1 ring-red-100"><span className="mb-1 block text-[11px] font-semibold tracking-wide text-red-700 uppercase">Reason from the administrator</span>{info.rejectionReason}</p>}
            <p className="mt-3 text-sm text-ink-muted">Correct your details or add the missing documents below, then send your registration for review again.</p>
          </div>
          <Button onClick={() => setConfirm(true)}><RefreshCw /> Resubmit for review</Button>
        </div>
        <ConfirmDialog open={confirm} onOpenChange={setConfirm} pending={resubmit.isPending} onConfirm={() => resubmit.mutate()}
          title="Send your registration for review again?" description="Make sure you have addressed the administrator’s reason. Your status will return to pending verification." confirmLabel="Resubmit" />
      </div>
    );
  }
  const review = s === 'UNDER_REVIEW';
  return (
    <div className={cn('flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3.5 sm:px-5', review ? 'border-brand-100 bg-gradient-to-r from-brand-50 to-white' : 'border-amber-100 bg-gradient-to-r from-amber-50 to-white')}>
      <span className={cn('grid size-10 shrink-0 place-items-center rounded-lg', review ? 'bg-white text-brand-700' : 'bg-white text-amber-600')}>{review ? <Search className="size-5" /> : <Clock className="size-5" />}</span>
      <div className="min-w-[min(100%,15rem)] flex-1">
        <p className="font-semibold text-ink">{review ? 'An administrator is reviewing your registration' : 'Waiting for an administrator'}</p>
        <p className="text-sm text-ink-muted">{review ? `Review started ${formatDate(info.reviewStartedAt)}. You will be notified of the decision.` : 'Add your supporting documents below so the review can start. Until you are verified, case work stays closed.'}</p>
      </div>
    </div>
  );
}

function Timeline({ info }: { info: VerificationInfo }) {
  const s = info.verificationStatus;
  const steps = [
    { label: 'Registered', at: info.createdAt, done: true },
    { label: 'Under review', at: info.reviewStartedAt, done: s === 'UNDER_REVIEW' || s === 'VERIFIED' || s === 'EXPIRED' || (!!info.reviewStartedAt && (s === 'REJECTED' || s === 'UNAVAILABLE')) },
    {
      label: ({ REJECTED: 'Not approved', EXPIRED: 'Verification expired', UNAVAILABLE: 'Verification unavailable' } as Record<string, string>)[s] ?? 'Verified',
      at: s === 'VERIFIED' ? info.verifiedAt : s === 'EXPIRED' ? info.verificationExpiresAt : null,
      done: s !== 'PENDING' && s !== 'UNDER_REVIEW', danger: s === 'REJECTED' || s === 'EXPIRED',
    },
  ];
  return (
    <SectionCard title={<span className="flex items-center gap-2"><History aria-hidden="true" className="size-4 text-brand-600" /> Verification progress</span>} className="border-brand-200 [&>header]:bg-brand-50/80">
      <ol>
        {steps.map((st, i) => (
          <li key={st.label} aria-current={i === (s === 'PENDING' || s === 'UNDER_REVIEW' ? 1 : 2) ? 'step' : undefined} className="relative flex gap-3 pb-4 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden className={cn('absolute top-6 left-[11px] h-[calc(100%-1rem)] w-0.5', steps[i + 1]!.done ? 'bg-brand-500' : 'bg-mist-300')} />}
            <span className={cn('relative z-10 grid size-6 shrink-0 place-items-center rounded-full ring-4 ring-white', st.danger ? 'bg-red-500 text-white' : st.done ? 'bg-brand-600 text-white' : 'bg-mist-200 text-ink-subtle')}>
              {st.danger ? <ShieldAlert aria-hidden="true" className="size-3" /> : st.done ? <Check aria-hidden="true" className="size-3" /> : <span className="text-[10px] font-bold">{i + 1}</span>}
            </span>
            <div className="text-sm"><p className={st.done ? 'font-semibold text-ink' : 'text-ink-subtle'}>{st.label}</p>{st.at && <p className="text-xs text-ink-subtle">{formatDateTime(st.at)}</p>}</div>
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}

const docSchema = z.object({
  type: z.enum(Object.keys(DOCUMENT_TYPE) as [VerificationDocumentType, ...VerificationDocumentType[]], 'Choose the document type'),
  title: z.string().trim().min(3, 'Name the document').max(120),
  reference: z.string().trim().min(3, 'Give the document number or a secure link').max(300),
  note: z.string().trim().max(500),
});
type DocValues = z.infer<typeof docSchema>;

function Documents({ info, editable }: { info: VerificationInfo; editable: boolean }) {
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<VerificationDocument | null>(null);
  const form = useForm<DocValues>({ resolver: zodResolver(docSchema), defaultValues: { type: undefined, title: '', reference: '', note: '' } });
  const add = useActionMutation({
    mutationFn: (x: DocValues) => organizationService.addDocument({ ...x, note: x.note || undefined }),
    success: 'Document added',
    invalidate: [verificationKey],
    onSuccess: () => { form.reset(); setAdding(false); },
    onError: (err) => applyServerErrors(form, err),
  });
  const remove = useActionMutation({
    mutationFn: (d: VerificationDocument) => organizationService.removeDocument(d.id),
    success: 'Document removed',
    invalidate: [verificationKey],
    onSuccess: () => setRemoving(null),
  });

  return (
    <SectionCard title={<span className="flex items-center gap-2"><FileText aria-hidden="true" className="size-4 text-brand-600" /> Supporting documents</span>}
      description={`${info.verificationDocuments.length} submitted`} className="border-brand-200 [&>header]:bg-brand-50/80"
      action={editable && !adding && <Button size="sm" onClick={() => setAdding(true)}><Plus /> Add document</Button>}>
      {editable && adding && (
        <Form {...form}>
          <form onSubmit={form.handleSubmit((x) => add.mutate(x))} noValidate className="mb-5 space-y-4 rounded-xl border border-brand-200 bg-brand-50/40 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField control={form.control} name="type" label="Document type" options={Object.entries(DOCUMENT_TYPE).map(([value, label]) => ({ value, label }))} />
              <TextField control={form.control} name="title" label="Title" placeholder="e.g. NGO Bureau certificate" />
            </div>
            <TextField control={form.control} name="reference" label="Document number or secure link" placeholder="e.g. INDR-123456, or a link to your shared folder"
              description="Mirembe stores a reference to the document, not the file. Share links only with access you control." />
            <TextField control={form.control} name="note" label="Note" optional />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => { setAdding(false); form.reset(); }}>Cancel</Button>
              <Button type="submit" disabled={add.isPending}>{add.isPending && <Loader2 className="animate-spin" />} Save document</Button>
            </div>
          </form>
        </Form>
      )}
      {info.verificationDocuments.length === 0 ? (
        !adding && <p className="flex items-center gap-2 text-sm text-ink-muted"><FileText className="size-4 text-ink-subtle" /> No documents yet. Add at least your registration certificate.</p>
      ) : (
        <ul className="divide-y divide-mist-200">
          {info.verificationDocuments.map((d) => (
            <li key={d.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600"><FileText className="size-4" /></span>
              <div className="min-w-0 flex-1 text-sm">
                <p className="wrap-anywhere font-semibold text-ink">{d.title}</p>
                <p className="text-xs text-ink-muted">{DOCUMENT_TYPE[d.type]} · <span className="wrap-anywhere font-medium text-brand-800">{d.reference}</span></p>
                {d.note && <p className="mt-1 wrap-anywhere text-xs text-ink-muted">{d.note}</p>}
                <p className="mt-1 wrap-anywhere text-[11px] text-ink-muted">Added {formatDate(d.createdAt)}{d.submittedBy && ` by ${d.submittedBy.fullName}`}</p>
              </div>
              {editable && <Button variant="ghost" size="icon-sm" onClick={() => setRemoving(d)} aria-label={`Remove ${d.title}`}><Trash2 className="text-red-600" /></Button>}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} pending={remove.isPending} tone="destructive" onConfirm={() => removing && remove.mutate(removing)}
        title={`Remove “${removing?.title}”?`} description="The administrator will no longer see this document." confirmLabel="Remove" />
    </SectionCard>
  );
}
