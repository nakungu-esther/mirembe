import { lazy, Suspense, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Clock, ExternalLink, FileText, Globe, Mail, MapPin, Phone, Route, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VerificationBadge } from './VerificationBadge';
import { ServiceAvailabilityBadge } from './ServiceAvailabilityBadge';
import { ServiceCard } from './ServiceCard';
import { CategoryChip } from './OrganisationCard';
import { organisationType, SERVICE_CATEGORIES } from '@/constants/directory';
import { formatDate, formatNumber } from '@/utils/format';
import { safeUrl } from '@/lib/utils';
import type { PublicOrganisationProfile } from '@/types/directory';

const LocationMiniMap = lazy(() => import('@/components/map/LocationMiniMap'));

/**
 * The public profile of a verified organisation. Shows only what the organisation published
 * about itself: no beneficiaries, cases or internal notes.
 */
export function OrganisationProfile({ org }: { org: PublicOrganisationProfile }) {
  const type = organisationType(org.type);
  const byCategory = SERVICE_CATEGORIES.map((c) => ({ category: c, services: org.services.filter((s) => s.category === c.value) })).filter((g) => g.services.length > 0);
  const eligibility = [org.eligibilitySummary, ...org.services.map((s) => s.eligibility && `${s.name}: ${s.eligibility}`)].filter(Boolean) as string[];

  return (
    <>
      <header className="relative overflow-hidden bg-brand-800 text-mist-100">
        <div aria-hidden className="absolute -top-40 -right-32 size-[30rem] rounded-full bg-brand-600/50 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-5 pt-8 pb-12 sm:px-8 lg:pb-16">
          <nav aria-label="Breadcrumb" className="text-sm text-mist-100/60">
            <Link to="/find-support" className="hover:text-white">Find support</Link><span className="mx-2">/</span><span className="text-mist-100/90">{org.name}</span>
          </nav>
          <div className="mt-8 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="flex gap-5">
              <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-white text-brand-700 shadow-raised"><type.icon className="size-7" /></span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold tracking-[0.12em] text-brand-200 uppercase">{type.label}</span>
                  <VerificationBadge status={org.verificationStatus} verifiedAt={org.verifiedAt} />
                  {org.confirmedChecks?.includes('URSB_REGISTRATION') && <span className="text-xs font-medium text-brand-700">Legal incorporation confirmed</span>}
                  {org.confirmedChecks?.includes('NGO_PERMIT') && <span className="text-xs font-medium text-brand-700">Operating permit confirmed</span>}
                  {org.confirmedChecks?.includes('CBO_CERTIFICATE') && <span className="text-xs font-medium text-brand-700">District registration confirmed</span>}
                  {org.confirmedChecks?.includes('REHAB_LICENCE') && <span className="text-xs font-medium text-brand-700">Facility licence confirmed</span>}
                </div>
                <h1 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">{org.name}</h1>
                <p className="mt-2 flex items-center gap-1.5 text-mist-100/75"><MapPin className="size-4" />{org.district}{org.address ? ` · ${org.address}` : ''}</p>
                <p className="mt-2 text-sm text-mist-100/80">Mirembe does not charge people for referrals. <Link to={`/report-concern?organisation=${org.id}&name=${encodeURIComponent(org.name)}`} className="font-semibold text-white underline">Report a concern</Link> if an organisation asks for payment or misrepresents its services.</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {org.phone && <Button asChild variant="accent"><a href={`tel:${org.phone.replace(/\s+/g, '')}`}><Phone /> Call</a></Button>}
              {org.email && <Button asChild variant="on-dark"><a href={`mailto:${org.email}`}><Mail /> Email</a></Button>}
            </div>
          </div>
          <div className="mt-8 flex flex-wrap gap-1.5">{byCategory.map((g) => <CategoryChip key={g.category.value} category={g.category.value} className="bg-white/95" />)}</div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:py-14">
        <div className="min-w-0 space-y-10">
          <Section title="About">
            <p className="text-[15px] leading-relaxed whitespace-pre-line text-ink-muted">{org.description || 'This organisation has not added a description yet.'}</p>
          </Section>

          <Section title="Services provided" subtitle={`${org.services.length} ${org.services.length === 1 ? 'service' : 'services'} in ${byCategory.length} ${byCategory.length === 1 ? 'category' : 'categories'}`}>
            {byCategory.length === 0 ? (
              <p className="text-sm text-ink-muted">No services are listed yet.</p>
            ) : (
              <div className="space-y-8">
                {byCategory.map((g) => (
                  <div key={g.category.value}>
                    <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink"><g.category.icon className="size-4 text-brand-500" />{g.category.label}</h3>
                    <div className="grid gap-4">{g.services.map((s) => <ServiceCard key={s.id} service={s} />)}</div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          <Section title="Eligibility requirements">
            {eligibility.length === 0 ? <p className="text-sm text-ink-muted">No eligibility requirements are listed. Contact the organisation to ask.</p> : (
              <ul className="space-y-2">{eligibility.map((e) => <li key={e} className="flex gap-2.5 text-[15px] text-ink-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-500" />{e}</li>)}</ul>
            )}
          </Section>

          <Section title="Districts served">
            <div className="flex flex-wrap gap-1.5">
              {[...new Set([org.district, ...org.districtsServed])].map((d) => <span key={d} className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-sm text-ink ring-1 ring-mist-300"><MapPin className="size-3.5 text-brand-500" />{d}</span>)}
            </div>
            {org.communitiesServed && <p className="mt-3 text-sm text-ink-muted"><span className="font-semibold text-ink">Communities: </span>{org.communitiesServed}</p>}
          </Section>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <Panel title="How to request support" icon={Route}>
            <ol className="space-y-3 text-sm">
              {org.acceptsPublicEnquiries
                ? <Step n={1}>Contact the organisation directly using the details below{org.operatingHours ? ', during its operating hours' : ''}.</Step>
                : <Step n={1}>This organisation does not take enquiries directly from the public.</Step>}
              {org.requiresReferral && <Step n={2}>A referral from another organisation (for example a CBO, health centre or local leader) is required.</Step>}
              {org.howToRequestSupport && <Step n={org.requiresReferral ? 3 : 2}>{org.howToRequestSupport}</Step>}
            </ol>
            <div className="mt-4 rounded-xl bg-mist-100 p-3.5 text-sm text-ink-muted">
              Not sure? <Link to="/report" className="font-semibold text-brand-700 hover:underline">Report the need through Mirembe</Link> and a local organisation will follow up.
            </div>
          </Panel>

          <Panel title="Availability and capacity" icon={Clock}>
            <div className="flex flex-wrap items-center gap-2"><ServiceAvailabilityBadge availability={org.availability} /></div>
            <dl className="mt-4 space-y-2.5 text-sm">
              {org.availableCapacity != null && <Row label="Capacity">{formatNumber(org.availableCapacity)} more people</Row>}
              {org.operatingHours && <Row label="Hours">{org.operatingHours}</Row>}
              <Row label="Public enquiries">{org.acceptsPublicEnquiries ? 'Accepted' : 'Not accepted'}</Row>
              <Row label="Referral needed">{org.requiresReferral ? 'Yes' : 'No'}</Row>
            </dl>
          </Panel>

          {org.location && (
            <Panel title="Location" icon={MapPin}>
              <Suspense fallback={<div className="h-48 animate-pulse rounded-xl bg-mist-200" />}>
                <LocationMiniMap location={org.location} type={org.type} name={org.name} />
              </Suspense>
              {org.location.precision === 'APPROXIMATE'
                ? <p className="mt-3 text-xs text-ink-muted">Only the general area is shown, to keep the people this organisation supports safe. Contact the organisation for directions.</p>
                : <a className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline" target="_blank" rel="noopener noreferrer"
                    href={`https://www.openstreetmap.org/?mlat=${org.location.latitude}&mlon=${org.location.longitude}#map=17/${org.location.latitude}/${org.location.longitude}`}>Open in OpenStreetMap <ExternalLink className="size-3.5" /></a>}
            </Panel>
          )}

          <Panel title="Contact information" icon={Users}>
            <ul className="space-y-3 text-sm">
              {org.phone && <Contact icon={Phone} href={`tel:${org.phone.replace(/\s+/g, '')}`}>{org.phone}</Contact>}
              {org.email && <Contact icon={Mail} href={`mailto:${org.email}`}>{org.email}</Contact>}
              {org.website && <Contact icon={Globe} href={safeUrl(org.website)} external>{org.website.replace(/^https?:\/\//i, '')}</Contact>}
              {org.address && <Contact icon={MapPin}>{org.address}, {org.district}</Contact>}
              {!org.phone && !org.email && !org.website && <li className="text-ink-muted">No public contact details are listed.</li>}
            </ul>
          </Panel>

          <p className="flex gap-2 px-1 text-xs leading-relaxed text-ink-subtle">
            <UserCheck className="size-4 shrink-0" />
            {org.verifiedAt ? `Mirembe verified this organisation's registration on ${formatDate(org.verifiedAt)}.` : 'Mirembe has verified this organisation.'} Services, hours and capacity are kept up to date by the organisation itself.
          </p>
          {org.type === 'CBO' && <Button asChild variant="outline" className="w-full"><Link to={`/organisations/${org.id}/membership`}><Users /> Apply for membership</Link></Button>}
          <Button asChild variant="outline" className="w-full"><Link to="/report"><FileText /> Report a need instead</Link></Button>
        </aside>
      </div>
    </>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-mist-300 pb-3">
        <h2 className="text-xl font-semibold tracking-tight text-ink">{title}</h2>
        {subtitle && <p className="text-sm text-ink-subtle">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function Panel({ title, icon: Icon, children }: { title: string; icon: typeof Clock; children: ReactNode }) {
  return (
    <section className="surface p-5">
      <h2 className="mb-4 flex items-center gap-2 font-semibold text-ink"><Icon className="size-4 text-brand-500" />{title}</h2>
      {children}
    </section>
  );
}

const Step = ({ n, children }: { n: number; children: ReactNode }) => (
  <li className="flex gap-3"><span className="tabular grid size-6 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-semibold text-white">{n}</span><span className="text-ink-muted">{children}</span></li>
);
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex justify-between gap-4"><dt className="text-ink-subtle">{label}</dt><dd className="text-right font-medium text-ink">{children}</dd></div>
);
function Contact({ icon: Icon, href, external, children }: { icon: typeof Mail; href?: string; external?: boolean; children: ReactNode }) {
  const body = <><Icon className="mt-0.5 size-4 shrink-0 text-brand-500" /><span className="min-w-0 break-words">{children}</span>{external && <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-ink-subtle" />}</>;
  return (
    <li>
      {href ? <a href={href} {...(external && { target: '_blank', rel: 'noopener noreferrer' })} className="flex gap-2.5 text-brand-800 hover:text-brand-600 hover:underline">{body}</a> : <span className="flex gap-2.5 text-ink">{body}</span>}
    </li>
  );
}
