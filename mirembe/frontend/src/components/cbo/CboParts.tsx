// Pieces shared by the CBO pages: permission checks (the API enforces the same rules), document
// upload and download, and a small history list. Built from the existing UI components.
import { useRef, useState, type ReactNode } from 'react';
import { FileText, Loader2, Lock, Paperclip, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/common/EmptyState';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { useCurrentUser } from '@/contexts/AuthContext';
import { errorMessage } from '@/services/api';
import { fileService } from '@/services/cboService';
import { ACCEPTED_UPLOADS, MAX_UPLOAD_BYTES, formatBytes } from '@/constants/cbo';
import type { CboPermission, StoredFile, StoredFilePurpose } from '@/types/cbo';
import { formatDateTime } from '@/utils/format';

/** Whether the signed-in CBO user holds a permission. Mirrors the API; never the only check. */
export function useCan() {
  const user = useCurrentUser();
  const held = user.role === 'CBO' ? (user.permissions ?? []) : [];
  return (p: CboPermission) => held.includes(p);
}

/** Shows the page only to users with the permission; others get an explanation instead of an error. */
export function RequirePermission({ permission, children }: { permission: CboPermission; children: ReactNode }) {
  const can = useCan();
  if (can(permission)) return <>{children}</>;
  return (
    <SectionCard>
      <EmptyState icon={Lock} title="Not available for your role" description="Ask your organisation’s administrator if you need access to this page." />
    </SectionCard>
  );
}

/**
 * Uploads files as they are chosen and keeps the uploaded file ids in the form. Each file is checked
 * here for type and size, and again by the API (which reads its contents).
 */
export function DocumentField({ purpose, value, onChange, label = 'Supporting documents', description, max = 10 }: {
  purpose: StoredFilePurpose; value: StoredFile[]; onChange: (files: StoredFile[]) => void; label?: string; description?: string; max?: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    const files = Array.from(list).slice(0, Math.max(0, max - value.length));
    setBusy(true);
    const added: StoredFile[] = [];
    for (const f of files) {
      if (f.size > MAX_UPLOAD_BYTES) { toast.error(`${f.name} is larger than 10 MB`); continue; }
      if (!/\.(pdf|jpe?g|png|docx)$/i.test(f.name)) { toast.error(`${f.name}: only PDF, JPG, PNG or DOCX files can be uploaded`); continue; }
      try {
        added.push(await fileService.upload(f, purpose));
      } catch (err) {
        toast.error(`${f.name}: ${errorMessage(err)}`);
      }
    }
    setBusy(false);
    if (input.current) input.current.value = '';
    if (added.length) onChange([...value, ...added]);
  };
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-ink">{label} <span className="font-normal text-ink-subtle">(optional)</span></p>
      {value.length > 0 && (
        <ul className="space-y-1.5">
          {value.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-2 rounded-lg border border-mist-200 px-3 py-2 text-sm">
              <span className="flex min-w-0 items-center gap-2"><Paperclip className="size-4 shrink-0 text-ink-subtle" /><span className="truncate">{f.originalName}</span><span className="shrink-0 text-xs text-ink-subtle">{formatBytes(f.sizeBytes)}</span></span>
              <button type="button" onClick={() => onChange(value.filter((x) => x.id !== f.id))} className="rounded p-1 text-ink-subtle hover:bg-mist-100" aria-label={`Remove ${f.originalName}`}><X className="size-4" /></button>
            </li>
          ))}
        </ul>
      )}
      <input ref={input} type="file" multiple accept={ACCEPTED_UPLOADS} className="sr-only" onChange={(e) => void pick(e.target.files)} aria-label={label} />
      <Button type="button" variant="outline" size="sm" disabled={busy || value.length >= max} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <Upload />} {busy ? 'Uploading…' : 'Add document'}
      </Button>
      <p className="text-xs text-ink-subtle">{description ?? 'PDF, JPG, PNG or DOCX, up to 10 MB each. Stored privately; only people allowed to see this record can open them.'}</p>
    </div>
  );
}

/** Documents attached to a record, downloaded through the API (never a public link). */
export function FileList({ files, empty = 'No documents attached.' }: { files: StoredFile[] | undefined; empty?: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!files?.length) return <p className="text-sm text-ink-muted">{empty}</p>;
  return (
    <ul className="space-y-1.5">
      {files.map((f) => (
        <li key={f.id}>
          <button type="button" disabled={busy === f.id}
            onClick={async () => { setBusy(f.id); try { await fileService.download(f); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(null); } }}
            className="flex w-full items-center gap-2 rounded-lg border border-mist-200 px-3 py-2 text-left text-sm hover:bg-brand-50/60">
            {busy === f.id ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4 shrink-0 text-brand-700" />}
            <span className="min-w-0 flex-1 truncate text-ink">{f.label ? `${f.label}: ` : ''}{f.originalName}</span>
            <span className="shrink-0 text-xs text-ink-subtle">{formatBytes(f.sizeBytes)} · {formatDateTime(f.createdAt)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** A dated list of what happened, oldest first. */
export function History({ items }: { items: { id: string; label: ReactNode; at: string; by?: string | null }[] }) {
  if (items.length === 0) return <p className="text-sm text-ink-muted">Nothing recorded yet.</p>;
  return (
    <ol className="space-y-2.5">
      {items.map((h) => (
        <li key={h.id} className="flex gap-3 text-sm">
          <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-500" />
          <span className="min-w-0"><span className="block text-ink">{h.label}</span><span className="block text-xs text-ink-subtle">{formatDateTime(h.at)}{h.by ? ` · ${h.by}` : ''}</span></span>
        </li>
      ))}
    </ol>
  );
}
