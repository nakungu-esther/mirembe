import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Clock, Gauge, Loader2, Percent, ShieldCheck, Target } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { PageSkeleton } from '@/components/common/LoadingState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DetailList } from '@/components/common/DetailList';
import { SectionCard } from '@/components/dashboard/SectionCard';
import { StatCard } from '@/components/dashboard/StatCard';
import { ColumnChart, DonutChart, HBarChart, StackedBarChart, TONE_COLOR } from '@/components/charts/Charts';
import { DistrictField, DistrictsMultiField, TextareaField, TextField, applyServerErrors } from '@/components/forms/fields';
import { categoryLabel } from '@/constants/categories';
import { INTERVENTION_STATUS, ORG_STATUS, REFERRAL_STATUS, REPORT_STATUS, REQUEST_STATUS, URGENCY, type StatusMeta } from '@/constants/status';
import { useAuth } from '@/contexts/AuthContext';
import { useActionMutation } from '@/hooks/useActionMutation';
import { cboService } from '@/services/cboService';
import { providerService } from '@/services/providerService';
import { useProvider } from '@/hooks/useProvider';
import { ORG_PATHS, PROVIDER_PATHS, ROLE_LABEL, isProviderRole } from '@/constants/navigation';
import { ORGANISATION_STATUS_NOTE } from '@/constants/status';
import type { OrgRole } from '@/types/api';
import { organizationService } from '@/services/organizationService';
import type { Analytics, CountByKey } from '@/types/api';
import { formatDate, formatNumber } from '@/utils/format';
import { useCan } from '@/components/cbo/CboParts';
import { CboProfileSections } from '@/pages/cbo/CboOrganisationPages';

// ---------------------------------------------------------------- Analytics

const byStatus = <K extends string>(rows: CountByKey<K>[], meta: Record<K, StatusMeta>) =>
  rows.map((r) => ({ label: meta[r.key]?.label ?? r.key, value: r.count, color: TONE_COLOR[meta[r.key]?.tone ?? 'neutral'] }));

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });

/** Charts computed by the API for the platform, one CBO, or one NGO. */
export function AnalyticsView({ data, scope }: { data: Analytics; scope: 'platform' | 'cbo' | 'ngo' }) {
  const s = data.summary;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Average NGO response time" value={s.averageResponseHours === null ? '—' : `${formatNumber(s.averageResponseHours)} h`} icon={Clock} hint="From referral sent to answer" />
        <StatCard label={scope === 'ngo' ? 'Referrals you accepted' : 'Referral acceptance rate'} value={pct(s.acceptanceRate)} icon={Percent} tone="attention" hint="Of answered referrals" />
        <StatCard label="Resolution rate" value={pct(s.resolutionRate)} icon={Target} hint="Requests resolved" />
        <StatCard label="Requests resolved" value={`${formatNumber(s.resolvedRequests)} / ${formatNumber(s.totalRequests)}`} icon={Gauge} tone="neutral" />
      </div>

      {scope !== 'ngo' && (
        <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1.4fr_1fr]">
          <SectionCard title="Reports received" description="Last six months">
            <ColumnChart data={data.reportsOverTime.map((m) => ({ label: monthLabel(m.month), value: m.count }))} name="Reports" emptyMessage="No reports in the last six months" />
          </SectionCard>
          <SectionCard title="Reports by status">
            <DonutChart data={byStatus(data.reportsByStatus, REPORT_STATUS)} centerLabel="reports" emptyMessage="No reports yet" />
          </SectionCard>
        </div>
      )}

      {scope !== 'ngo' && (
        <div className="grid gap-4 *:min-w-0 xl:grid-cols-2">
          <SectionCard title="Reports by category">
            <HBarChart data={data.reportsByCategory.map((r) => ({ label: categoryLabel(r.key), value: r.count }))} emptyMessage="No reports yet" />
          </SectionCard>
          <SectionCard title="Reports by district" description="Top ten districts">
            <HBarChart data={data.reportsByDistrict.map((r) => ({ label: r.key, value: r.count }))} emptyMessage="No reports yet" />
          </SectionCard>
        </div>
      )}

      <div className="grid gap-4 *:min-w-0 xl:grid-cols-2">
        <SectionCard title="Support requests by status">
          <DonutChart data={byStatus(data.requestsByStatus, REQUEST_STATUS)} centerLabel="requests" emptyMessage="No support requests yet" />
        </SectionCard>
        <SectionCard title={scope === 'ngo' ? 'Your answers to referrals' : 'Referrals by status'}>
          <DonutChart data={byStatus(data.referralsByStatus, REFERRAL_STATUS)} centerLabel="referrals" emptyMessage="No referrals yet" />
        </SectionCard>
      </div>

      <div className="grid gap-4 *:min-w-0 xl:grid-cols-2">
        <SectionCard title="Interventions by status">
          <DonutChart data={byStatus(data.interventionsByStatus, INTERVENTION_STATUS)} centerLabel="interventions" emptyMessage="No interventions yet" />
        </SectionCard>
        <SectionCard title="Requests by urgency">
          <HBarChart data={data.requestsByUrgency.map((r) => ({ label: URGENCY[r.key].label, value: r.count, color: TONE_COLOR[URGENCY[r.key].tone] }))} emptyMessage="No support requests yet" />
        </SectionCard>
      </div>

      {scope !== 'ngo' && (
        <SectionCard title="How NGOs respond" description="Every referral sent to each NGO, by its answer">
          <StackedBarChart
            data={data.ngoResponsePatterns.map((p) => ({ name: p.name, accepted: p.accepted, pending: p.pending, moreInformation: p.moreInformation, declined: p.declined }))}
            series={[
              { key: 'accepted', label: 'Accepted', color: TONE_COLOR.success },
              { key: 'pending', label: 'Pending', color: TONE_COLOR.waiting },
              { key: 'moreInformation', label: 'Asked for information', color: TONE_COLOR.info },
              { key: 'declined', label: 'Declined', color: TONE_COLOR.danger },
            ]}
            emptyMessage="No referrals have been sent yet"
          />
        </SectionCard>
      )}
    </div>
  );
}

export function AnalyticsPage({ title, description, queryKey, load, scope }: { title: string; description: string; queryKey: string; load: () => Promise<Analytics>; scope: 'platform' | 'cbo' | 'ngo' }) {
  const q = useQuery({ queryKey: [queryKey, 'analytics'], queryFn: load });
  return (
    <>
      <PageHeader title={title} description={description} />
      {q.isLoading ? <PageSkeleton /> : q.error ? <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard> : q.data && <AnalyticsView data={q.data} scope={scope} />}
    </>
  );
}

export const CboAnalyticsPage = () => <AnalyticsPage title="Analytics" description="Your organisation’s reports, requests and referrals." queryKey="cbo" load={cboService.analytics} scope="cbo" />;
export function ProviderReportsPage() {
  const p = useProvider();
  return <AnalyticsPage title="Reports" description={`How your organisation has answered referrals and delivered ${p.terms.interventions}.`} queryKey={p.role} load={providerService(p.role).analytics} scope="ngo" />;
}

// ---------------------------------------------------------------- Organisation profile

const optional = (max: number) => z.string().trim().max(max);
const profileSchema = z.object({
  website: optional(200),
  operatingHours: optional(200),
  communitiesServed: optional(500),
  howToRequestSupport: optional(1000),
  email: z.email('Enter a valid email address'),
  phone: optional(40),
  address: optional(300),
  district: z.string().min(2, 'Choose a district'),
  districtsServed: z.array(z.string()),
  description: optional(2000),
  contactPerson: optional(120),
  eligibilityCriteria: optional(2000),
});
type ProfileValues = z.infer<typeof profileSchema>;

export const orgKeys = { mine: ['organization', 'me'] as const };

export function OrganizationProfilePage() {
  const { reload } = useAuth();
  const can = useCan();
  const q = useQuery({ queryKey: orgKeys.mine, queryFn: organizationService.mine });
  const form = useForm<ProfileValues>({ resolver: zodResolver(profileSchema) });
  const org = q.data;

  useEffect(() => {
    if (!org) return;
    form.reset({
      email: org.email, phone: org.phone ?? '', address: org.address ?? '', district: org.district, districtsServed: org.districtsServed,
      description: org.description ?? '', contactPerson: org.contactPerson ?? '', eligibilityCriteria: org.eligibilityCriteria ?? '',
      website: org.website ?? '', operatingHours: org.operatingHours ?? '', communitiesServed: org.communitiesServed ?? '', howToRequestSupport: org.howToRequestSupport ?? '',
    });
  }, [org, form]);

  const save = useActionMutation({
    // Empty optional fields are left out: the API keeps the stored value rather than blanking it.
    mutationFn: (v: ProfileValues) => organizationService.updateMine(Object.fromEntries(Object.entries(v).filter(([, x]) => !(typeof x === 'string' && x === ''))) as Partial<ProfileValues>),
    success: 'Profile saved',
    invalidate: [['organization']],
    onSuccess: () => void reload(),
    onError: (err) => applyServerErrors(form, err),
  });

  if (q.isLoading) return <PageSkeleton />;
  if (q.error || !org) return <SectionCard><ErrorState error={q.error} onRetry={() => void q.refetch()} /></SectionCard>;
  const role = org.type as OrgRole;
  const provider = isProviderRole(role);
  const paths = ORG_PATHS[role];
  // CBO colleagues need the profile permission to edit; the API enforces the same rule.
  const editable = role !== 'CBO' || can('PROFILE_MANAGE');

  return (
    <>
      <PageHeader title={org.name} eyebrow={`${ROLE_LABEL[role]} profile`} description="Keep these details current. Administrators and partner organisations rely on them." actions={<StatusBadge meta={ORG_STATUS[org.verificationStatus]} />} />
      <div className="grid gap-4 *:min-w-0 xl:grid-cols-[1fr_22rem]">
        <SectionCard title="Organisation details">
          <Form {...form}>
            <form onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="space-y-5">
              <fieldset disabled={!editable} className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <TextField control={form.control} name="email" label="Email" type="email" />
                <TextField control={form.control} name="phone" label="Phone" optional />
                <DistrictField control={form.control} name="district" label="Head office district" />
                <TextField control={form.control} name="address" label="Address" optional />
                <TextField control={form.control} name="contactPerson" label="Contact person" optional />
                <TextField control={form.control} name="website" label="Website" optional placeholder="https://" />
                <TextField control={form.control} name="operatingHours" label="Operating hours" optional placeholder="e.g. Mon–Fri, 8am–5pm" />
              </div>
              <DistrictsMultiField control={form.control} name="districtsServed" label="Districts served" description={provider ? 'You receive referrals for requests in these districts.' : undefined} />
              <TextField control={form.control} name="communitiesServed" label="Communities served" optional />
              <TextareaField control={form.control} name="description" label="About the organisation" optional rows={4} maxLength={2000} />
              <TextareaField control={form.control} name="howToRequestSupport" label="How people can request support" optional rows={3} maxLength={1000} description="Shown on your public directory profile once you are verified." />
              {provider && (
                <TextareaField control={form.control} name="eligibilityCriteria" label="Who you can support" optional rows={3} maxLength={2000} description="Eligibility criteria CBOs see before referring a case." />
              )}
              </fieldset>
              {editable && <div className="flex justify-end border-t border-mist-200 pt-5">
                <Button type="submit" disabled={save.isPending || !form.formState.isDirty}>{save.isPending && <Loader2 className="animate-spin" />} Save changes</Button>
              </div>}
            </form>
          </Form>
        </SectionCard>
        <div className="space-y-6">
          <SectionCard title="Registration">
            <DetailList columns={1} items={[
              { label: 'Type', value: ROLE_LABEL[role] },
              { label: 'Registration number', value: org.registrationNumber },
              ...registrationRows(org.registrationDetails),
              { label: 'Registered', value: formatDate(org.createdAt) },
              { label: 'Verified', value: org.verificationStatus === 'VERIFIED' && org.verifiedAt ? formatDate(org.verifiedAt) : null },
              { label: 'Verification valid until', value: org.verificationExpiresAt ? formatDate(org.verificationExpiresAt) : null },
              ...(org.verificationNote ? [{ label: 'Verification note', value: org.verificationNote }] : []),
            ]} />
          </SectionCard>
          {org.verificationStatus !== 'VERIFIED' && (
            <div className="flex gap-3 rounded-xl bg-amber-50 p-5 text-sm text-amber-800 ring-1 ring-amber-100">
              <ShieldCheck className="size-5 shrink-0" />
              <p>{ORGANISATION_STATUS_NOTE[org.verificationStatus]}{' '}
                <Link to={paths.verification} className="font-semibold underline">Open verification</Link></p>
            </div>
          )}
          {provider && (
            <SectionCard title="Capacity">
              <p className="text-sm text-ink-muted"><span className="tabular text-2xl font-bold text-ink">{org.availableCapacity}</span> {org.availableCapacity === 1 ? 'place' : 'places'} available now.</p>
              <Button asChild variant="outline" size="sm" className="mt-3 w-full"><Link to={PROVIDER_PATHS[role as 'NGO'].capacity}>Manage capacity</Link></Button>
            </SectionCard>
          )}
          {org.services && (
            <SectionCard title="Services" description={`${org.services.length} listed`} action={<Button asChild variant="ghost" size="sm"><Link to={paths.services}>Manage</Link></Button>}>
              {org.services.length === 0 ? <p className="text-sm text-ink-muted">No services listed yet.</p> : (
                <ul className="space-y-2 text-sm">{org.services.map((s) => <li key={s.id} className="flex justify-between gap-2"><span className="text-ink">{s.name}</span><span className="text-ink-subtle">{categoryLabel(s.category)}</span></li>)}</ul>
              )}
            </SectionCard>
          )}
        </div>
      </div>
      {role === 'CBO' && <CboProfileSections org={org} />}
    </>
  );
}

/** Readable rows for the type-specific registration details submitted at sign-up. */
const REGISTRATION_LABELS: Record<string, string> = {
  ursbNumber: 'URSB number', ngoBureauNumber: 'NGO Bureau number', certificateNumber: 'Certificate number', permitNumber: 'Permit number',
  permitExpiry: 'Permit expires', cboRegistrationNumber: 'CBO registration number', registrationDistrict: 'Registered in',
  legalRegistrationNumber: 'Legal registration number', licenceType: 'Licence', licensingAuthority: 'Licensing authority',
  licenceNumber: 'Licence number', licenceExpiry: 'Licence expires',
};
export function registrationRows(details: Record<string, unknown> | null | undefined) {
  if (!details) return [];
  return Object.entries(details)
    .filter(([k, v]) => k !== 'kind' && typeof v === 'string' && v && REGISTRATION_LABELS[k])
    .map(([k, v]) => ({ label: REGISTRATION_LABELS[k]!, value: k.endsWith('Expiry') ? formatDate(v as string) : (v as string) }));
}
