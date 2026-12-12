import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Ban, CalendarX, Check, CheckCircle2, Circle, Clock, FileText, Loader2, Plus, RefreshCw, Search, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DetailList } from '@/components/common/DetailList';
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

  return (
    <>
      <PageHeader eyebrow="Registration" title="Verification" description="An administrator checks your registration documents with the issuing authority before you can work on cases."
        actions={<><StatusBadge meta={ORG_STATUS[v.verificationStatus]} /><Button variant="outline" size="sm" onClick={() => void q.refetch()} disabled={q.isFetching}><RefreshCw className={q.isFetching ? 'animate-spin' : ''} /> Check status</Button></>} />

      <StatusPanel info={v} base={base} />

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Documents info={v} editable={editable} />
          <SectionCard title="Registration details" action={editable && <Button asChild variant="ghost" size="sm"><Link to={paths.profile}>Edit profile <ArrowRight /></Link></Button>}>
            <DetailList items={[
              { label: 'Organisation', value: v.name },
              { label: 'Type', value: ROLE_LABEL[v.type as OrgRole] },
              { label: 'Registration number', value: v.registrationNumber },
              ...registrationRows(v.registrationDetails),
              { label: 'District', value: v.district },
              { label: 'Contact person', value: v.contactPerson },
              { label: 'Phone', value: v.phone },
              { label: 'Email', value: v.email },
              { label: 'Address', value: v.address },
              { label: 'Description', value: v.description, wide: true },
            ]} />
          </SectionCard>
        </div>
        <div className="space-y-6">
          <Timeline info={v} />
          {editable && (
            <SectionCard title="Checklist" description="What helps the administrator decide quickly.">
              <ul className="space-y-3">
                {v.checklist.map((c) => (
                  <li key={c.key} className="flex items-start gap-3 text-sm">
                    {c.done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-forest-600" /> : <Circle className="mt-0.5 size-4 shrink-0 text-ink-subtle" />}
                    <span className={c.done ? 'text-forest-900' : 'text-ink-muted'}>{c.label}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2 border-t border-cream-200 pt-4">
                <Button asChild variant="outline" size="sm"><Link to={paths.profile}>Profile</Link></Button>
                <Button asChild variant="outline" size="sm"><Link to={paths.services}>Services</Link></Button>
              </div>
            </SectionCard>
          )}
        </div>
      </div>
    </>
  );
}

function StatusPanel({ info, base }: { info: VerificationInfo; base: string }) {
  const [confirm, setConfirm] = useState(false);
  const resubmit = useActionMutation({
    mutationFn: organizationService.resubmit,
    success: 'Sent for review again',
    successDescription: 'The administrator has been notified.',
    invalidate: [verificationKey],
    onSuccess: () => setConfirm(false),
  });
  const s = info.verificationStatus;
  if (s === 'VERIFIED') {
    return (
      <div className="flex flex-col gap-4 rounded-2xl border border-forest-200 bg-gradient-to-r from-forest-50 to-white p-6 sm:flex-row sm:items-center">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-forest-600 text-white"><ShieldCheck className="size-6" /></span>
        <div className="flex-1">
          <p className="font-semibold text-forest-900">Your organisation is verified</p>
          <p className="text-sm text-ink-muted">Verified {formatDate(info.verifiedAt)}{info.verificationMethod === 'DOCUMENT_REVIEW' ? ' after an administrator reviewed your documents' : ''}. Your full workspace is open.</p>
          {info.verificationExpiresAt && <p className="mt-1 text-sm text-ink-muted">Valid until <strong className="text-forest-900">{formatDate(info.verificationExpiresAt)}</strong>, when your permit or licence expires. Add the renewed document before then.</p>}
        </div>
        <Button asChild><Link to={`${base}/dashboard`}>Go to dashboard <ArrowRight /></Link></Button>
      </div>
    );
  }
  if (s === 'EXPIRED' || s === 'UNAVAILABLE') {
    const expired = s === 'EXPIRED';
    return (
      <div className={cn('rounded-2xl border p-6', expired ? 'border-red-200 bg-gradient-to-r from-red-50 to-white' : 'border-cream-300 bg-gradient-to-r from-cream-200/60 to-white')}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <span className={cn('grid size-12 shrink-0 place-items-center rounded-2xl', expired ? 'bg-red-100 text-red-700' : 'bg-white text-ink-muted')}>{expired ? <CalendarX className="size-6" /> : <Ban className="size-6" />}</span>
          <div className="flex-1">
            <p className={cn('font-semibold', expired ? 'text-red-900' : 'text-forest-900')}>{expired ? 'Your verification has expired' : 'Verification could not be completed'}</p>
            {expired
              ? <p className="mt-1 text-sm text-ink-muted">It relied on a permit or licence that expired{info.verificationExpiresAt ? ` on ${formatDate(info.verificationExpiresAt)}` : ''}. Case work is paused until you are verified again.</p>
              : info.unavailableReason && <p className="mt-2 rounded-lg bg-white/80 p-3 text-sm whitespace-pre-line text-forest-900 ring-1 ring-cream-300"><span className="mb-1 block text-[11px] font-semibold tracking-wide text-ink-muted uppercase">Explanation from the administrator</span>{info.unavailableReason}</p>}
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
      <div className="rounded-2xl border border-red-200 bg-gradient-to-r from-red-50 to-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-red-100 text-red-700"><ShieldAlert className="size-6" /></span>
          <div className="flex-1">
            <p className="font-semibold text-red-900">Verification was not approved</p>
            {info.rejectionReason && <p className="mt-2 rounded-lg bg-white/80 p-3 text-sm whitespace-pre-line text-forest-900 ring-1 ring-red-100"><span className="mb-1 block text-[11px] font-semibold tracking-wide text-red-700 uppercase">Reason from the administrator</span>{info.rejectionReason}</p>}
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
    <div className={cn('flex flex-col gap-4 rounded-2xl border p-6 sm:flex-row sm:items-center', review ? 'border-[#D3E4EF] bg-gradient-to-r from-[#EAF2F7] to-white' : 'border-ember-100 bg-gradient-to-r from-ember-50 to-white')}>
      <span className={cn('grid size-12 shrink-0 place-items-center rounded-2xl', review ? 'bg-white text-[#1F4E6E]' : 'bg-white text-ember-600')}>{review ? <Search className="size-6" /> : <Clock className="size-6" />}</span>
      <div className="flex-1">
        <p className="font-semibold text-forest-900">{review ? 'An administrator is reviewing your registration' : 'Waiting for an administrator'}</p>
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
    <SectionCard title="Progress">
      <ol>
        {steps.map((st, i) => (
          <li key={st.label} className="relative flex gap-3 pb-5 last:pb-0">
            {i < steps.length - 1 && <span aria-hidden className={cn('absolute top-6 left-[11px] h-[calc(100%-1rem)] w-0.5', steps[i + 1]!.done ? 'bg-forest-500' : 'bg-cream-300')} />}
            <span className={cn('relative z-10 grid size-6 shrink-0 place-items-center rounded-full ring-4 ring-white', st.danger ? 'bg-red-500 text-white' : st.done ? 'bg-forest-600 text-white' : 'bg-cream-200 text-ink-subtle')}>
              {st.done ? <Check className="size-3" /> : <span className="text-[10px] font-bold">{i + 1}</span>}
            </span>
            <div className="text-sm"><p className={st.done ? 'font-semibold text-forest-900' : 'text-ink-subtle'}>{st.label}</p>{st.at && <p className="text-xs text-ink-subtle">{formatDateTime(st.at)}</p>}</div>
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
    <SectionCard title="Supporting documents" description="Registration certificate, operating permit and similar evidence."
      action={editable && !adding && <Button size="sm" onClick={() => setAdding(true)}><Plus /> Add document</Button>}>
      {adding && (
        <Form {...form}>
          <form onSubmit={form.handleSubmit((x) => add.mutate(x))} noValidate className="mb-5 space-y-4 rounded-xl border border-forest-200 bg-forest-50/40 p-4">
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
        <ul className="divide-y divide-cream-200 rounded-xl border border-cream-200">
          {info.verificationDocuments.map((d) => (
            <li key={d.id} className="flex items-start gap-3 px-4 py-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-forest-50 text-forest-600"><FileText className="size-4" /></span>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium text-forest-900">{d.title}</p>
                <p className="text-xs text-ink-muted">{DOCUMENT_TYPE[d.type]} · <span className="break-all">{d.reference}</span></p>
                {d.note && <p className="mt-1 text-xs text-ink-subtle">{d.note}</p>}
                <p className="mt-1 text-[11px] text-ink-subtle">Added {formatDate(d.createdAt)}{d.submittedBy && ` by ${d.submittedBy.fullName}`}</p>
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
