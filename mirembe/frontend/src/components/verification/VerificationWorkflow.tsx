import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { ErrorState } from '@/components/common/ErrorState';
import { Pagination } from '@/components/tables/DataTable';
import { useActionMutation } from '@/hooks/useActionMutation';
import { api, data } from '@/services/api';
import { organizationService } from '@/services/organizationService';
import { fileService } from '@/services/cboService';
import type { ApiData, OrganizationType, Paged, VerificationDocumentType } from '@/types/api';
import { formatDate, formatDateTime } from '@/utils/format';

export const CHECK_LABELS = {
  URSB_REGISTRATION: 'URSB incorporation',
  NGO_CERTIFICATE: 'NGO Bureau certificate',
  NGO_PERMIT: 'NGO Bureau operating permit',
  CBO_CERTIFICATE: 'District registration certificate (Form L)',
  CBO_PERMIT: 'District operating permit (Form L1)',
  REHAB_REGISTRATION: 'Legal registration',
  REHAB_LICENCE: 'Facility licence or accreditation',
};
export type CheckKind = keyof typeof CHECK_LABELS;
interface Details {
  name?: string; registeredName?: string; number?: string; district?: string; linkedRegistrationNumber?: string;
  issueDate?: string; expiryDate?: string; authority?: string; entityType?: string; registrationStatus?: string;
}
interface Check {
  kind: CheckKind; status: string; result?: string; provider: string; submitted: Details; observed?: Details;
  reviewedAt?: string; expiresAt?: string; applicantConfirmedAt?: string; authorityReference?: string; reason?: string;
}
interface Document {
  id: string; title: string; reference: string; checkKind?: CheckKind;
  file: { id: string; originalName: string } | null;
  extraction?: { status: string; fields?: Record<string, string> };
}
export interface Workflow {
  status: string; checks: Check[]; documents: Document[]; registration: Record<string, unknown> | null;
  subcounty?: string | null; legacyApproval: boolean; portalUrl?: string;
}

const messages: Record<string, string> = {
  NOT_STARTED: 'Enter registration details to start verification.',
  PENDING_DOCUMENTS: 'Upload the required registration evidence.',
  PENDING_EXTERNAL_VERIFICATION: 'The reviewer will check the official registry.',
  PENDING_AUTHORITY_CONFIRMATION: 'Awaiting confirmation from the authority, the applicant, or the final reviewer.',
  VERIFIED: 'All required checks have been approved.',
  EXPIRED: 'Submit current renewal evidence and request another review.',
  REQUIRES_REVIEW: 'A reviewer needs to resolve the outstanding issues.',
  VERIFICATION_FAILED: 'Read the decision and correct any outstanding issues before resubmitting.',
  SUSPENDED: 'An administrator must reopen this verification.',
};
const root = '/organizations/me/verification';
const sourceLinks: Partial<Record<CheckKind, string>> = {
  URSB_REGISTRATION: 'https://eregistry.ursb.go.ug/search',
  NGO_CERTIFICATE: 'https://www.ngobureau.go.ug/en/node/150',
  NGO_PERMIT: 'https://www.ngobureau.go.ug/en/services/registration-of-a-new-ngo',
  CBO_CERTIFICATE: 'https://ngobureau.go.ug/en/services/community-based-organisations',
  CBO_PERMIT: 'https://www.ngobureau.go.ug/en/ngo-bureau-forms',
};
const box = 'grid gap-1.5 text-sm font-medium';
const select = 'h-10 rounded-lg border border-mist-300 bg-white px-3 text-sm';
const statusText = (status: string) => status.toLowerCase().replaceAll('_', ' ');
const fileTypes: Partial<Record<CheckKind, VerificationDocumentType>> = {
  NGO_CERTIFICATE: 'REGISTRATION_CERTIFICATE', NGO_PERMIT: 'OPERATING_PERMIT', CBO_CERTIFICATE: 'REGISTRATION_CERTIFICATE',
  CBO_PERMIT: 'OPERATING_PERMIT', REHAB_REGISTRATION: 'REGISTRATION_CERTIFICATE', REHAB_LICENCE: 'OPERATING_PERMIT',
};
const getText = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
const optional = (form: FormData, name: string) => getText(form, name) || undefined;
const invalidation = [['verification'], ['admin'], ['organizations']];

export function VerificationWorkflow({ data: workflow, type, organizationId, canEdit, onChange }: {
  data: Workflow; type: OrganizationType; organizationId?: string; canEdit?: boolean; onChange: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [review, setReview] = useState<CheckKind | null>(null);
  const applicantCanEdit = canEdit && workflow.status !== 'SUSPENDED';
  const request = useActionMutation({ mutationFn: () => api.post(root + '/ursb-lookup'), success: 'URSB check requested', invalidate: invalidation, onSuccess: onChange });
  const confirm = useActionMutation({ mutationFn: () => api.post(root + '/ursb-confirmation'), success: 'Registry details confirmed', invalidate: invalidation, onSuccess: onChange });
  const download = useActionMutation({ mutationFn: (file: { id: string; originalName: string }) => fileService.download(file) });

  return <SectionCard title="Verification checks" description={workflow.legacyApproval ? 'Previously approved using the earlier verification process.' : messages[workflow.status]}>
    <ul className="space-y-3">
      {workflow.checks.map((check) => {
        const url = sourceLinks[check.kind];
        return <li key={check.kind} className="rounded-xl border border-mist-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{CHECK_LABELS[check.kind]}</h3>
            <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold capitalize text-brand-800">{statusText(check.status)}</span>
          </div>
          <div className="mt-2 text-sm text-ink-muted">
            {check.submitted.number && <p>Submitted {check.submitted.number}{check.submitted.district && ' / ' + check.submitted.district}</p>}
            {check.result && <p className="capitalize">{statusText(check.result)}</p>}
            {check.observed?.registeredName && <p>Authority record: {check.observed.registeredName} / {check.observed.number}{check.observed.entityType && ' / ' + check.observed.entityType}{check.observed.registrationStatus && ' / ' + check.observed.registrationStatus}</p>}
            {check.authorityReference && <p>Confirmation reference: {check.authorityReference}</p>}
            {check.reason && <p>{check.reason}</p>}
            {check.reviewedAt && <p>Checked {formatDateTime(check.reviewedAt)}</p>}
            {check.expiresAt && <p>Valid until {formatDate(check.expiresAt)}</p>}
            {url && <a href={url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-brand-700 hover:underline">Official source</a>}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {organizationId && workflow.status !== 'SUSPENDED' && <Button size="sm" variant="outline" onClick={() => setReview(review === check.kind ? null : check.kind)}>Record authority check</Button>}
            {applicantCanEdit && check.kind === 'URSB_REGISTRATION' && ['PENDING_EXTERNAL_VERIFICATION','NOT_STARTED'].includes(check.status) &&
              <Button variant="outline" size="sm" disabled={request.isPending || !check.submitted.number} onClick={() => request.mutate()}>Request URSB check</Button>}
            {applicantCanEdit && check.kind === 'URSB_REGISTRATION' && check.result === 'RECORD_FOUND' && !check.applicantConfirmedAt &&
              <Button size="sm" disabled={confirm.isPending} onClick={() => confirm.mutate()}>Confirm this is our organisation</Button>}
          </div>
          {organizationId && review === check.kind && <AuthorityForm key={check.kind} check={check} id={organizationId} documents={workflow.documents} onSaved={() => { setReview(null); onChange(); }} />}
        </li>;
      })}
    </ul>
    {workflow.documents.some((document) => document.file) && <div className="mt-4 space-y-2">
      <h3 className="text-sm font-semibold">Uploaded evidence</h3>
      {workflow.documents.filter((document) => document.file).map((document) => <div key={document.id} className="rounded-lg border border-mist-200 p-2 text-sm">
        <Button variant="ghost" size="sm" className="max-w-full" onClick={() => download.mutate(document.file!)}>{document.title}</Button>
        {document.extraction?.status === 'TEXT_SCREENED' ? <p className="text-xs text-ink-muted">Text comparison: {Object.entries(document.extraction.fields ?? {}).map(([field, result]) => field + ' ' + statusText(result)).join(', ')}. Confirm against the original.</p> :
          <p className="text-xs text-ink-muted">Manual document reading required.</p>}
      </div>)}
    </div>}
    {applicantCanEdit && <>
      <div className="mt-4"><Button variant="outline" size="sm" onClick={() => setEditing(!editing)}>{editing ? 'Close registration editor' : 'Update or renew registration details'}</Button></div>
      {editing && <RegistrationForm type={type} workflow={workflow} onSaved={() => { setEditing(false); onChange(); }} />}
      <EvidenceForm type={type} onSaved={onChange} />
    </>}
  </SectionCard>;
}

function EvidenceForm({ type, onSaved }: { type: OrganizationType; onSaved: () => void }) {
  const upload = useActionMutation({
    mutationFn: async ({ file, kind, reference, title }: { file: File; kind: string; reference: string; title: string }) => {
      const saved = data(await api.post<ApiData<{ id: string }>>(root + '/uploads', file, {
        params: { name: file.name }, headers: { 'Content-Type': 'application/octet-stream' },
      }));
      return organizationService.addDocument({ title, reference, type: fileTypes[kind as CheckKind] ?? 'OTHER',
        ...(kind === 'OTHER' ? {} : { checkKind: kind }), fileId: saved.id });
    },
    success: 'Verification evidence uploaded', invalidate: invalidation, onSuccess: onSaved,
  });
  const supported = type === 'NGO' ? ['NGO_CERTIFICATE', 'NGO_PERMIT'] : type === 'CBO' ? ['CBO_CERTIFICATE', 'CBO_PERMIT'] : ['REHAB_REGISTRATION', 'REHAB_LICENCE'];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get('file');
    if (file instanceof File && file.size > 0) {
      const kind = getText(form, 'kind');
      upload.mutate({ file, kind, reference: getText(form, 'reference'), title: kind === 'OTHER' ? 'Supporting credential' : CHECK_LABELS[kind as CheckKind] });
    }
  }
  return <form onSubmit={submit} className="mt-4 grid gap-3 rounded-xl bg-mist-50 p-3 sm:grid-cols-2">
    <label className={box}>Verification evidence<select name="kind" className={select} required>
      {supported.map((kind) => <option key={kind} value={kind}>{CHECK_LABELS[kind as CheckKind]}</option>)}
      <option value="OTHER">Other supporting document or professional credential</option>
    </select></label>
    <label className={box}>Number printed on the document<Input name="reference" minLength={3} maxLength={80} required /></label>
    <label className={box + ' sm:col-span-2'}>Private file<Input name="file" type="file" accept="application/pdf,image/jpeg,image/png" required /></label>
    <Button className="w-fit" type="submit" disabled={upload.isPending}>{upload.isPending ? 'Uploading…' : 'Upload evidence'}</Button>
  </form>;
}

const commonPermit = [['permitNumber', 'Permit number'], ['permitIssueDate', 'Permit issue date', 'date'], ['permitExpiry', 'Permit expiry date', 'date']];
const fields: Record<OrganizationType, string[][]> = {
  NGO: [['ursbNumber', 'URSB registration number'], ['legalEntityType', 'Legal entity type'], ['ngoBureauNumber', 'NGO Bureau registration number'],
    ['certificateNumber', 'Certificate number'], ['issuingAuthority', 'NGO Bureau issuing authority'], ...commonPermit],
  CBO: [['cboRegistrationNumber', 'CBO registration number'], ['subcounty', 'Subcounty'], ['registrationDistrict', 'District of registration'],
    ['issuingAuthority', 'Issuing district authority'], ['certificateIssueDate', 'Form L issue date', 'date'], ...commonPermit],
  REHABILITATION_CENTRE: [['legalRegistrationNumber', 'Legal registration number'], ['licenceType', 'Licence or accreditation type'], ['licensingAuthority', 'Licensing authority'],
    ['licenceNumber', 'Licence number'], ['licenceIssueDate', 'Licence issue date', 'date'], ['licenceExpiry', 'Licence expiry date', 'date']],
};

function RegistrationForm({ type, workflow, onSaved }: { type: OrganizationType; workflow: Workflow; onSaved: () => void }) {
  const update = useActionMutation({ mutationFn: (body: object) => api.patch(root + '/registration', body), success: 'Registration details saved', invalidate: invalidation, onSuccess: onSaved });
  return <form className="mt-3 grid gap-3 rounded-xl bg-mist-50 p-3 sm:grid-cols-2" onSubmit={(event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const entries = fields[type].flatMap(([key]) => key && key !== 'subcounty' ? [[key, optional(form, key)]] : []);
    update.mutate({ registration: { kind: type, ...Object.fromEntries(entries) }, subcounty: optional(form, 'subcounty') });
  }}>
    {fields[type].map(([key, label, inputType]) => <label key={key} className={box}>{label}
      <Input name={key} type={inputType ?? 'text'} defaultValue={String(key === 'subcounty' ? workflow.subcounty ?? '' : workflow.registration?.[key!] ?? '')} />
    </label>)}
    <Button type="submit" className="w-fit" disabled={update.isPending}>Save registration details</Button>
  </form>;
}

function AuthorityForm({ id, check, documents, onSaved }: { id: string; check: Check; documents: Document[]; onSaved: () => void }) {
  const [decision, setDecision] = useState('RECORD_FOUND');
  const save = useActionMutation({ mutationFn: (body: object) => api.post('/admin/organizations/' + id + '/verification/checks', body),
    success: 'Authority decision recorded', invalidate: invalidation, onSuccess: onSaved });
  const pendingDocuments = documents.filter((doc) => doc.checkKind === check.kind && doc.file);
  const permit = ['NGO_PERMIT', 'CBO_PERMIT', 'REHAB_LICENCE'].includes(check.kind);
  return <form className="mt-3 grid gap-3 rounded-xl bg-mist-50 p-3 sm:grid-cols-2" onSubmit={(event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const keys = ['authority', 'reference', 'registeredName', 'documentNumber', 'registrationNumber', 'district', 'entityType', 'registrationStatus', 'issueDate', 'expiryDate', 'documentId'];
    save.mutate({ kind: check.kind, decision, reason: getText(form, 'reason'), ...Object.fromEntries(keys.map((key) => [key, optional(form, key)])) });
  }}>
    <label className={box}>Result<select aria-label="Result" className={select} value={decision} onChange={(event) => setDecision(event.target.value)}>
      <option value="RECORD_FOUND">Record confirmed by authority</option><option value="RECORD_NOT_FOUND">Authority found no record</option>
      <option value="REGISTRY_UNAVAILABLE">Authority or registry unavailable</option><option value="DOCUMENTS_REQUESTED">Request more evidence</option>
      {check.kind === 'CBO_PERMIT' && <option value="NOT_APPLICABLE">District authority confirmed a permit is not applicable</option>}
    </select></label>
    {decision !== 'DOCUMENTS_REQUESTED' && <>
      <label className={box}>Authority or registry<Input name="authority" defaultValue={check.submitted.authority} required maxLength={160} /></label>
      <label className={box}>Authority confirmation reference<Input name="reference" required maxLength={160} /></label>
    </>}
    {decision === 'RECORD_FOUND' && <>
      <label className={box}>Legal name observed<Input name="registeredName" required maxLength={160} /></label>
      <label className={box}>Registration or document number observed<Input name="documentNumber" required maxLength={80} /></label>
      {check.submitted.linkedRegistrationNumber && <label className={box}>Related registration number confirmed<Input name="registrationNumber" required maxLength={80} /></label>}
      {check.kind.startsWith('CBO_') && <label className={box}>Registration district confirmed<Input name="district" required maxLength={80} /></label>}
      {check.kind === 'URSB_REGISTRATION' && <>
        <label className={box}>Entity type shown<Input name="entityType" maxLength={100} /></label>
        <label className={box}>Registration status shown<Input name="registrationStatus" maxLength={80} /></label>
      </>}
      {check.kind !== 'URSB_REGISTRATION' && <label className={box}>Evidence file<select name="documentId" className={select} required defaultValue="">
        <option value="" disabled>Choose evidence</option>{pendingDocuments.map((doc) => <option key={doc.id} value={doc.id}>{doc.title} ({doc.reference})</option>)}
      </select></label>}
      {(permit || check.submitted.issueDate) && <label className={box}>Issue date confirmed<Input type="date" name="issueDate" required /></label>}
      {permit && <label className={box}>Expiry date confirmed<Input type="date" name="expiryDate" required /></label>}
    </>}
    <label className={box + ' sm:col-span-2'}>Reason and what you checked<Textarea name="reason" required minLength={5} maxLength={1000} rows={3} /></label>
    <Button type="submit" className="w-fit" disabled={save.isPending}>Save authority decision</Button>
  </form>;
}

interface HistoryEntry {
  id: string; action: string; createdAt: string; actor: { fullName: string } | null;
  metadata: { from?: string; to?: string; result?: string; reason?: string; note?: string; kind?: CheckKind; authorityReference?: string } | null;
}
export function VerificationHistory({ organizationId }: { organizationId: string }) {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['admin', 'verification-history', organizationId, page], queryFn: async () =>
    (await api.get<Paged<HistoryEntry>>('/admin/organizations/' + organizationId + '/verification/history', { params: { page } })).data });
  return <SectionCard title="Verification history">
    {q.isPending ? <p>Loading history…</p> : q.error ? <ErrorState error={q.error} /> : <>
      {!q.data?.data.length && <p className="text-sm text-ink-muted">No verification activity recorded.</p>}
      <ul className="divide-y divide-mist-200">{q.data?.data.map((entry) => <li className="py-2 text-sm" key={entry.id}>
        <p className="font-semibold capitalize">{statusText(entry.action.replace('organization.', ''))}</p>
        <p className="text-ink-muted">{formatDateTime(entry.createdAt)} / {entry.actor?.fullName ?? 'System'}</p>
        {entry.metadata?.kind && <p>{CHECK_LABELS[entry.metadata.kind]}</p>}
        {entry.metadata?.to && <p>{statusText(entry.metadata.from ?? 'not started')} → {statusText(entry.metadata.to)}</p>}
        {entry.metadata?.authorityReference && <p>Reference: {entry.metadata.authorityReference}</p>}
        {(entry.metadata?.reason || entry.metadata?.note) && <p>{entry.metadata.reason || entry.metadata.note}</p>}
      </li>)}</ul>
      {q.data && <Pagination meta={q.data.meta} onPageChange={setPage} />}
    </>}
  </SectionCard>;
}
