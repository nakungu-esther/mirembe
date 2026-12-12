import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SectionCard } from './SectionCard';
import { AreaTrend, RingStat, StatusBars, TONE_COLOR } from '@/components/charts/Charts';
import { INTERVENTION_STATUS, REFERRAL_STATUS, type StatusMeta } from '@/constants/status';
import type { Analytics, CountByKey } from '@/types/api';
import { formatNumber } from '@/utils/format';

const byStatus = <K extends string>(rows: CountByKey<K>[], meta: Record<K, StatusMeta>) =>
  rows.map((r) => ({ label: meta[r.key]?.label ?? r.key, value: r.count, color: TONE_COLOR[meta[r.key]?.tone ?? 'neutral'] }));
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
const rate = (v: number | null) => (v === null ? null : v * 100);

interface Props {
  queryKey: readonly unknown[];
  load: () => Promise<Analytics>;
  /** Reports-led workspaces show the report trend; providers show what happened to their referrals. */
  variant: 'reports' | 'provider';
  analyticsPath: string;
  interventionsLabel?: string;
}

/** Charts for a dashboard, from the same analytics endpoint as the Analytics page. */
export function DashboardTrends({ queryKey, load, variant, analyticsPath, interventionsLabel = 'Interventions' }: Props) {
  const q = useQuery({ queryKey, queryFn: load });
  if (q.isLoading) return <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"><Skeleton className="h-72 rounded-xl" /><Skeleton className="h-72 rounded-xl" /></div>;
  if (q.error || !q.data) return null; // The dashboard's own figures still show; the Analytics page reports the error.
  const a = q.data;
  const s = a.summary;
  const more = <Button asChild variant="ghost" size="sm"><Link to={analyticsPath}>Analytics <ArrowRight /></Link></Button>;

  const rings = (
    <div className="@container border-t border-mist-200 pt-4">
      <div className="grid gap-4 @min-[28rem]:grid-cols-2">
        <RingStat label="Acceptance rate" value={rate(s.acceptanceRate)} caption="of answered referrals" />
        <RingStat label="Resolution rate" value={rate(s.resolutionRate)} caption={`${formatNumber(s.resolvedRequests)} of ${formatNumber(s.totalRequests)} requests`} color="#2F8A5F" />
      </div>
    </div>
  );

  if (variant === 'reports') {
    return (
      <div className="grid gap-5 *:min-w-0 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <SectionCard title="Reports over the last six months" description="New community reports each month" action={more} className="flex flex-col" bodyClassName="flex flex-1">
          <div className="relative min-h-[210px] min-w-0 flex-1">
            <div className="absolute inset-0">
              <AreaTrend height="100%" data={a.reportsOverTime.map((m) => ({ label: monthLabel(m.month), value: m.count }))} name="Reports" emptyMessage="No reports in the last six months" />
            </div>
          </div>
        </SectionCard>
        <SectionCard title="Referral outcomes" description={s.averageResponseHours !== null ? `NGOs answer in ${formatNumber(Math.round(s.averageResponseHours))} hours on average` : 'How NGOs answered referrals'}>
          <StatusBars data={byStatus(a.referralsByStatus, REFERRAL_STATUS)} emptyMessage="No referrals yet" />
          <div className="mt-4">{rings}</div>
        </SectionCard>
      </div>
    );
  }
  return (
    <div className="grid gap-5 *:min-w-0 lg:grid-cols-2">
      <SectionCard title="How you answered referrals" action={more}>
        <StatusBars data={byStatus(a.referralsByStatus, REFERRAL_STATUS)} emptyMessage="No referrals yet" />
        <div className="mt-4">{rings}</div>
      </SectionCard>
      <SectionCard title={`${interventionsLabel} by status`}>
        <StatusBars data={byStatus(a.interventionsByStatus, INTERVENTION_STATUS)} emptyMessage={`No ${interventionsLabel.toLowerCase()} yet`} />
      </SectionCard>
    </div>
  );
}
