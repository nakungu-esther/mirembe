// Public enquiries: people who searched Find Support, matched this organisation's services and left
// their contact details so it can get back to them. Each organisation sees only its own copy.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Mail, MessageSquareText, Phone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { beneficiaryGroup, searchUrgency, serviceCategory } from '@/constants/directory';
import { useActionMutation } from '@/hooks/useActionMutation';
import { organizationService } from '@/services/organizationService';
import type { StatusMeta } from '@/constants/status';
import type { EnquiryStatus, OrganisationEnquiry } from '@/types/directory';
import { formatDateTime, formatRelative } from '@/utils/format';

const STATUS: Record<EnquiryStatus, StatusMeta> = {
  NEW: { label: 'New', tone: 'waiting', hint: 'Nobody has contacted this person yet' },
  CONTACTED: { label: 'Contacted', tone: 'success' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
};
const key = ['organization', 'enquiries'] as const;

/** /cbo|ngo|rehabilitation/enquiries */
export function EnquiriesPage() {
  const [params, setParams] = useSearchParams();
  const status = (['NEW', 'CONTACTED', 'CLOSED'].includes(params.get('status') ?? '') ? params.get('status') : 'NEW') as EnquiryStatus;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const q = useQuery({ queryKey: [...key, status, page], queryFn: () => organizationService.enquiries({ status, page, pageSize: 20 }), placeholderData: (prev) => prev });
  const counts = q.data?.meta.countsByStatus ?? {};
  return (
    <>
      <PageHeader title="Public enquiries" description="People who searched Find Support, matched your services and asked to be contacted. Contact them using the details they gave, then record it here." />
      <Tabs value={status} onValueChange={(v) => setParams(v === 'NEW' ? {} : { status: v }, { replace: true })} className="mb-4">
        <TabsList>
          {(Object.keys(STATUS) as EnquiryStatus[]).map((s) => <TabsTrigger key={s} value={s}>{STATUS[s].label}{counts[s] ? ` (${counts[s]})` : ''}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      {q.isLoading ? <PageSkeleton /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : q.data?.data.length === 0 ? (
        <SectionCard><EmptyState icon={MessageSquareText} title={status === 'NEW' ? 'No new enquiries' : 'Nothing here'} description={status === 'NEW' ? 'Enquiries arrive when someone searching for support matches your public services and leaves their contact details.' : undefined} /></SectionCard>
      ) : (
        <div className="space-y-4">
          {q.data?.data.map((e) => <EnquiryCard key={e.id} item={e} />)}
          {q.data && q.data.meta.totalPages > 1 && (
            <div className="flex items-center justify-between text-sm">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setParams({ ...(status !== 'NEW' && { status }), page: String(page - 1) })}>Previous</Button>
              <span className="tabular text-ink-muted">Page {page} of {q.data.meta.totalPages}</span>
              <Button size="sm" variant="outline" disabled={page >= q.data.meta.totalPages} onClick={() => setParams({ ...(status !== 'NEW' && { status }), page: String(page + 1) })}>Next</Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function EnquiryCard({ item: e }: { item: OrganisationEnquiry }) {
  const [note, setNote] = useState(e.note ?? '');
  const update = useActionMutation({
    mutationFn: (status: EnquiryStatus) => organizationService.updateEnquiry(e.id, { status, note: note.trim() || null }),
    success: (_d, s) => (s === 'CONTACTED' ? 'Marked as contacted' : s === 'CLOSED' ? 'Enquiry closed' : 'Enquiry reopened'),
    invalidate: [key],
  });
  const c = e.enquiry.criteria;
  const searched = [
    c.category && serviceCategory(c.category).label, c.district, c.subCounty, c.keyword && `“${c.keyword}”`,
    c.beneficiary && `for ${beneficiaryGroup(c.beneficiary)?.label.toLowerCase()}`, c.urgency && searchUrgency(c.urgency)?.label,
  ].filter(Boolean).join(' · ');
  return (
    <SectionCard>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-ink">{e.enquiry.name ?? 'No name given'}</h3>
          <p className="text-xs text-ink-muted" title={formatDateTime(e.createdAt)}>{formatRelative(e.createdAt)}{searched && ` · searched ${searched}`}</p>
        </div>
        <StatusBadge meta={STATUS[e.status]} size="sm" />
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {e.enquiry.phone && <a href={`tel:${e.enquiry.phone}`} className="inline-flex items-center gap-1.5 text-brand-700 hover:underline"><Phone className="size-3.5" />{e.enquiry.phone}</a>}
        {e.enquiry.email && <a href={`mailto:${e.enquiry.email}`} className="inline-flex items-center gap-1.5 break-all text-brand-700 hover:underline"><Mail className="size-3.5" />{e.enquiry.email}</a>}
      </div>
      {e.enquiry.message && <p className="mt-3 rounded-lg bg-mist-100 p-3 text-sm whitespace-pre-wrap text-ink">{e.enquiry.message}</p>}
      {e.services.length > 0 && <p className="mt-3 text-xs text-ink-muted"><span className="font-semibold">Matched your services: </span>{e.services.map((s) => s.name).join(', ')}</p>}
      <div className="mt-4 flex flex-col gap-2 border-t border-mist-200 pt-3 sm:flex-row sm:items-center">
        <Input value={note} onChange={(ev) => setNote(ev.target.value)} maxLength={500} placeholder="Private note, e.g. called on Monday" aria-label="Private note" className="sm:flex-1" />
        <div className="flex gap-2">
          {e.status !== 'CONTACTED' && <Button size="sm" disabled={update.isPending} onClick={() => update.mutate('CONTACTED')}>{update.isPending && <Loader2 className="animate-spin" />} Mark contacted</Button>}
          {e.status !== 'CLOSED' && <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate('CLOSED')}>Close</Button>}
          {e.status !== 'NEW' && <Button size="sm" variant="ghost" disabled={update.isPending} onClick={() => update.mutate('NEW')}>Reopen</Button>}
        </div>
      </div>
      <p className="mt-2 text-[11px] text-ink-subtle">Shared with your consent on {formatDateTime(e.enquiry.consentedAt)}. Use these details only to respond to this request.</p>
    </SectionCard>
  );
}
