import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { adminService } from '@/services/adminService';
import { formatDateTime } from '@/utils/format';

export function AdminIntelligencePage() {
  const q = useQuery({ queryKey: ['admin-intelligence'], queryFn: adminService.intelligence });
  if (q.isLoading) return <PageHeader title="AI activity" description="Whether a language model is configured, and the status of calls that were made. Case text is not shown here." />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const data = q.data;
  return (
    <>
      <PageHeader title="AI activity" description="Whether a language model is configured, and the status of calls that were made. Case text is not shown here." />
      <SectionCard title="Provider">
        <p className="text-sm">{data?.providerConfigured ? `Configured model: ${data.model}` : 'No language model is configured. Case answers and recommendations still use Mirembe records.'}</p>
        <p className="mt-2 text-sm text-ink-muted">{data?.note}</p>
        {data && data.counts.length > 0 && (
          <ul className="mt-4 text-sm">
            {data.counts.map((row) => <li key={row.status}>{row.status}: {row.count}</li>)}
          </ul>
        )}
      </SectionCard>
      <SectionCard title="Recent calls" className="mt-4">
        {data && data.recent.length === 0 ? <p className="text-sm text-ink-muted">No AI calls have been recorded.</p> : (
          <ul className="divide-y divide-mist-200 text-sm">
            {data?.recent.map((row) => (
              <li key={row.id} className="py-2">
                <span className="font-medium">{row.purpose}</span> · {row.status}
                {row.organization ? ` · ${row.organization.name}` : ''} · {formatDateTime(row.createdAt)}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </>
  );
}