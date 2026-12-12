import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2, Clock, FileText, Gauge, Layers, Loader2, Mail, MapPin, Percent, Save, ShieldCheck, Target } from 'lucide-react';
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

  return (
    <div className="@container space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl bg-linear-to-br from-brand-600 via-brand-700 to-brand-900 px-4 py-5 text-white shadow-card sm:px-6 sm:py-6">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/15 sm:size-12"><Building2 aria-hidden="true" className="size-5" /></span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-brand-100">{ROLE_LABEL[role]} profile</p>
            <h1 className="mt-1 wrap-anywhere text-xl leading-tight font-bold tracking-tight text-white sm:text-[28px]">{org.name}</h1>
            <p className="mt-2 flex items-center gap-1.5 text-sm text-brand-100"><MapPin aria-hidden="true" className="size-4 shrink-0" />{org.district}</p>
          </div>
        </div>
        <StatusBadge meta={ORG_STATUS[org.verificationStatus]} />
      </header>

      <nav aria-label="Profile sections" className="flex flex-wrap gap-x-1 gap-y-0.5 surface px-2 py-1 text-sm">
        {[['profile-contact', 'Contact'], ['profile-coverage', 'Coverage'], ['profile-description', 'About and support'], ['profile-registration', 'Registration']].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="inline-flex min-h-9 items-center rounded-md px-2.5 font-medium text-brand-800 hover:bg-brand-50">{label}</a>
        ))}
      </nav>

      <div className="grid items-start gap-4 *:min-w-0 @min-[47rem]:grid-cols-[minmax(0,1.65fr)_minmax(16rem,1fr)]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit((values) => save.mutate(values))} noValidate className="min-w-0 space-y-4">
            <div id="profile-contact" className="scroll-mt-20">
              <SectionCard title={<span className="flex items-center gap-2"><Mail aria-hidden="true" className="size-4 text-brand-600" /> Contact information</span>}
                className="border-brand-200 [&>header]:bg-brand-50/80">
                <div className="grid gap-4 @min-[32rem]:grid-cols-2">
                  <TextField control={form.control} name="email" label="Email" type="email" />
                  <TextField control={form.control} name="phone" label="Phone" type="tel" optional />
                  <TextField control={form.control} name="contactPerson" label="Contact person" optional />
                  <TextField control={form.control} name="website" label="Website" optional placeholder="https://" />
                  <TextField control={form.control} name="operatingHours" label="Operating hours" optional placeholder="e.g. Mon–Fri, 8am–5pm" />
                </div>
              </SectionCard>
            </div>

            <div id="profile-coverage" className="scroll-mt-20">
              <SectionCard title={<span className="flex items-center gap-2"><MapPin aria-hidden="true" className="size-4 text-brand-600" /> Location and coverage</span>}
                className="border-brand-200 [&>header]:bg-brand-50/80" bodyClassName="space-y-4">
                <div className="grid gap-4 @min-[32rem]:grid-cols-2">
                  <DistrictField control={form.control} name="district" label="Head office district" />
                  <TextField control={form.control} name="address" label="Address" optional />
                </div>
                <DistrictsMultiField control={form.control} name="districtsServed" label="Districts served" description={provider ? 'You receive referrals for requests in these districts.' : undefined} />
                <TextField control={form.control} name="communitiesServed" label="Communities served" optional />
              </SectionCard>
            </div>

            <div id="profile-description" className="scroll-mt-20">
              <SectionCard title={<span className="flex items-center gap-2"><FileText aria-hidden="true" className="size-4 text-brand-600" /> About and support</span>}
                className="border-brand-200 [&>header]:bg-brand-50/80" bodyClassName="space-y-4">
                <TextareaField control={form.control} name="description" label="About the organisation" optional rows={4} maxLength={2000} />
                <TextareaField control={form.control} name="howToRequestSupport" label="How people can request support" optional rows={3} maxLength={1000} description="Shown on your public directory profile once you are verified." />
                {provider && (
                  <TextareaField control={form.control} name="eligibilityCriteria" label="Who you can support" optional rows={3} maxLength={2000} description="Eligibility criteria CBOs see before referring a case." />
                )}
              </SectionCard>
            </div>

            <div className="sticky bottom-2 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200 bg-white px-3 py-2 shadow-card sm:px-4">
              <span role="status" className="text-xs font-medium text-ink-muted">{save.isPending ? 'Saving profile…' : form.formState.isDirty ? 'Unsaved changes' : 'No unsaved changes'}</span>
              <Button type="submit" disabled={save.isPending || !form.formState.isDirty}>
                {save.isPending ? <Loader2 className="motion-safe:animate-spin" /> : <Save />} Save changes
              </Button>
            </div>
          </form>
        </Form>

        <aside id="profile-registration" className="scroll-mt-20 space-y-4">
          <SectionCard title={<span className="flex items-center gap-2"><ShieldCheck aria-hidden="true" className="size-4 text-brand-600" /> Registration</span>}
            className="border-brand-200 [&>header]:bg-brand-50/80"
            action={<Button asChild variant="ghost" size="sm"><Link to={paths.verification}>Verification</Link></Button>}>
            <DetailList columns={1} className="wrap-anywhere" items={[
              { label: 'Type', value: ROLE_LABEL[role] },
              { label: 'Registration number', value: org.registrationNumber },
              ...registrationRows(org.registrationDetails),
              { label: 'Registered', value: formatDate(org.createdAt) },
              { label: 'Verified', value: org.verificationStatus === 'VERIFIED' && org.verifiedAt ? formatDate(org.verifiedAt) : null },
              { label: 'Verification valid until', value: org.verificationExpiresAt ? formatDate(org.verificationExpiresAt) : null },
              ...(org.verificationNote ? [{ label: 'Verification note', value: org.verificationNote }] : []),
            ]} />
            {org.verificationStatus !== 'VERIFIED' && (
              <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{ORGANISATION_STATUS_NOTE[org.verificationStatus]}</p>
            )}
          </SectionCard>
          {provider && (
            <SectionCard title={<span className="flex items-center gap-2"><Gauge aria-hidden="true" className="size-4 text-brand-600" /> Capacity</span>}
              className="border-brand-200 [&>header]:bg-brand-50/80">
              <p className="text-sm text-ink-muted"><span className="tabular text-2xl font-bold text-brand-800">{formatNumber(org.availableCapacity)}</span> {org.availableCapacity === 1 ? 'place' : 'places'} available now.</p>
              <Button asChild variant="outline" size="sm" className="mt-3"><Link to={PROVIDER_PATHS[role].capacity}>Manage capacity</Link></Button>
            </SectionCard>
          )}
          {org.services && (
            <SectionCard title={<span className="flex items-center gap-2"><Layers aria-hidden="true" className="size-4 text-brand-600" /> Services</span>}
              description={`${org.services.length} listed`} className="border-brand-200 [&>header]:bg-brand-50/80"
              action={<Button asChild variant="ghost" size="sm"><Link to={paths.services}>Manage</Link></Button>}>
              {org.services.length === 0 ? <p className="text-sm text-ink-muted">No services listed yet.</p> : (
                <ul className="divide-y divide-mist-200">
                  {org.services.map((service) => (
                    <li key={service.id} className="py-2 text-sm first:pt-0 last:pb-0">
                      <p className="wrap-anywhere font-medium text-ink">{service.name}</p>
                      <p className="text-xs text-ink-muted">{categoryLabel(service.category)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          )}
        </aside>
      </div>
    </div>
  );
}

/** Readable rows for the type-specific registration details submitted at sign-up. */
const REGISTRATION_LABELS: Record<string, string> = {
  origin: 'Origin', countryOfIncorporation: 'Country of incorporation', foreignRegistrationNumber: 'Foreign registration number',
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
