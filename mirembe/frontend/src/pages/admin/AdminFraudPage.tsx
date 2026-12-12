import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useActionMutation } from '@/hooks/useActionMutation';
import { api, data, paged } from '@/services/api';
import type { Paged } from '@/types/api';
import { formatDateTime } from '@/utils/format';

const alertsKey = ['admin', 'fraud-alerts'] as const;
const complaintsKey = ['admin', 'fraud-complaints'] as const;

type Alert = { id: string; kind: string; status: string; summary: string; findings: string | null; createdAt: string; organization: { id: string; name: string; verificationStatus: string } };
type Complaint = {
  id: string; referenceNumber: string; organisationName: string; category: string; description: string; status: string;
  confidential: boolean; reporterName: string | null; reporterContact: string | null; investigationNotes: string | null; resolution: string | null;
  createdAt: string; organization: { id: string; name: string; verificationStatus: string } | null;
};

export function AdminFraudPage() {
  const alerts = useQuery({ queryKey: alertsKey, queryFn: async () => paged(await api.get<Paged<Alert>>('/admin/fraud/alerts')) });
  const complaints = useQuery({ queryKey: complaintsKey, queryFn: async () => paged(await api.get<Paged<Complaint>>('/admin/fraud/complaints')) });
  if (alerts.isLoading || complaints.isLoading) return <PageSkeleton />;
  if (alerts.isError || complaints.isError) return <ErrorState error={alerts.error ?? complaints.error} onRetry={() => { void alerts.refetch(); void complaints.refetch(); }} />;
  return (
    <div className="space-y-6">
      <PageHeader title="Fraud monitoring" description="Alerts are leads for a person to investigate. A complaint does not suspend an organisation by itself." />
      <SectionCard title="Suspicious registration alerts" description="Duplicate numbers, duplicate files, name mismatches, repeated attempts, expired permits and sensitive profile changes.">
        {(alerts.data?.data.length ?? 0) === 0 ? <EmptyState title="No open alerts" description="Nothing is waiting for review." /> : (
          <ul className="divide-y divide-mist-200">
            {alerts.data?.data.map((alert) => <AlertRow key={alert.id} alert={alert} />)}
          </ul>
        )}
      </SectionCard>
      <SectionCard title="Fraud complaints" description="Reporter contact is visible here and is not shown to the organisation.">
        {(complaints.data?.data.length ?? 0) === 0 ? <EmptyState title="No complaints" description="Complaints submitted by the public will appear here." /> : (
          <ul className="divide-y divide-mist-200">
            {complaints.data?.data.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <Link to={`/admin/fraud-monitoring/${item.id}`} className="font-semibold text-ink hover:text-brand-700 hover:underline">{item.referenceNumber}</Link>
                  <p className="text-sm text-ink-muted">{item.organisationName} · {item.category} · {item.status}</p>
                </div>
                <span className="text-xs text-ink-subtle">{formatDateTime(item.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

function AlertRow({ alert }: { alert: Alert }) {
  const [findings, setFindings] = useState('');
  const decide = useActionMutation({
    mutationFn: async (status: 'UNDER_INVESTIGATION' | 'DISMISSED' | 'CONFIRMED') => data(await api.patch(`/admin/fraud/alerts/${alert.id}`, { status, findings })),
    success: 'Alert updated', invalidate: [alertsKey],
  });
  return (
    <li className="space-y-2 py-3">
      <p className="font-medium text-ink">{alert.summary}</p>
      <p className="text-xs text-ink-subtle">{alert.kind} · {alert.status} · <Link to={`/admin/organisations/${alert.organization.id}`} className="hover:underline">{alert.organization.name}</Link> · {formatDateTime(alert.createdAt)}</p>
      {alert.status === 'OPEN' || alert.status === 'UNDER_INVESTIGATION' ? (
        <div className="flex flex-wrap items-end gap-2">
          <Textarea value={findings} onChange={(event) => setFindings(event.target.value)} placeholder="What you found" className="min-h-16 max-w-xl" />
          <Button size="sm" variant="outline" disabled={findings.trim().length < 5 || decide.isPending} onClick={() => decide.mutate('UNDER_INVESTIGATION')}>Investigate</Button>
          <Button size="sm" variant="outline" disabled={findings.trim().length < 5 || decide.isPending} onClick={() => decide.mutate('DISMISSED')}>Dismiss</Button>
          <Button size="sm" disabled={findings.trim().length < 5 || decide.isPending} onClick={() => decide.mutate('CONFIRMED')}>Confirm suspicion</Button>
        </div>
      ) : alert.findings ? <p className="text-sm text-ink-muted">{alert.findings}</p> : null}
    </li>
  );
}

export function AdminFraudComplaintPage() {
  const { id = '' } = useParams();
  const complaint = useQuery({ queryKey: [...complaintsKey, id], queryFn: async () => data(await api.get<{ data: Complaint }>(`/admin/fraud/complaints/${id}`)) });
  const [notes, setNotes] = useState('');
  const [resolution, setResolution] = useState('');
  const [reason, setReason] = useState('');
  const update = useActionMutation({
    mutationFn: async (body: { status: string; suspend?: boolean }) => data(await api.patch(`/admin/fraud/complaints/${id}`, {
      status: body.status, investigationNotes: notes, resolution, suspend: body.suspend, suspensionReason: reason,
    })),
    success: 'Complaint updated', invalidate: [complaintsKey, [...complaintsKey, id]],
  });
  if (complaint.isLoading) return <PageSkeleton />;
  if (complaint.isError || !complaint.data) return <ErrorState error={complaint.error ?? new Error('Complaint not found')} onRetry={() => void complaint.refetch()} />;
  const item = complaint.data;
  return (
    <div className="space-y-6">
      <PageHeader title={item.referenceNumber} description={`${item.organisationName} · ${item.category} · ${item.status}`} />
      <SectionCard title="What was reported">
        <p className="whitespace-pre-line text-sm text-ink-muted">{item.description}</p>
        <p className="mt-3 text-sm text-ink-muted">Reporter: {item.reporterName || 'Not given'}{item.reporterContact ? ` · ${item.reporterContact}` : ''}. {item.confidential ? 'Treat the reporter’s details as confidential.' : ''}</p>
      </SectionCard>
      <SectionCard title="Investigation" description="Confirming a suspicion does not suspend the organisation unless you choose that separately, with a reason.">
        <div className="space-y-3">
          <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Investigation notes" />
          <Textarea value={resolution} onChange={(event) => setResolution(event.target.value)} placeholder="Resolution" />
          <Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Suspension reason, only if you suspend" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ status: 'UNDER_INVESTIGATION' })}>Start investigation</Button>
            <Button size="sm" variant="outline" disabled={resolution.trim().length < 5 || update.isPending} onClick={() => update.mutate({ status: 'UNSUBSTANTIATED' })}>Unsubstantiated</Button>
            <Button size="sm" variant="outline" disabled={resolution.trim().length < 5 || update.isPending} onClick={() => update.mutate({ status: 'SUBSTANTIATED' })}>Substantiated</Button>
            <Button size="sm" variant="destructive-outline" disabled={resolution.trim().length < 5 || reason.trim().length < 5 || update.isPending} onClick={() => update.mutate({ status: 'SUBSTANTIATED', suspend: true })}>Substantiated and suspend</Button>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
