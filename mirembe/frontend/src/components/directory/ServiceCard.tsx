import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardList, Globe, Info, Mail, MapPin, Phone, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ServiceAvailabilityBadge } from './ServiceAvailabilityBadge';
import { VerificationBadge } from './VerificationBadge';
import { organisationType, serviceCategory } from '@/constants/directory';
import { formatDate, formatNumber } from '@/utils/format';
import { safeUrl } from '@/lib/utils';
import type { PublicService, PublicServiceResult } from '@/types/directory';

const isResult = (s: PublicService | PublicServiceResult): s is PublicServiceResult => 'organization' in s;

/**
 * One service: what it is, who qualifies, where, and how to ask for it. On a profile it shows the
 * service alone; as a Find Support result it also names the organisation, its public contact
 * details and a link to its profile.
 */
export function ServiceCard({ service }: { service: PublicService | PublicServiceResult }) {
  const c = serviceCategory(service.category);
  const result = isResult(service) ? service : null;
  const org = result?.organization;
  const howToApply = result ? result.howToAccess : service.applicationInstructions;
  return (
    <article className="rounded-xl border border-mist-300 bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><c.icon className="size-5" /></span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink-subtle">{c.label}</p>
            <h3 className="font-semibold text-ink">{service.name}</h3>
            {org && (
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-muted">
                <span><span className="font-medium text-ink">{org.name}</span> · {organisationType(org.type).short}</span>
                <VerificationBadge status={org.verificationStatus} verifiedAt={org.verifiedAt} size="sm" />
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <ServiceAvailabilityBadge availability={service.availability} size="sm" />
          {service.availableCapacity != null
            ? <span className="tabular text-xs text-ink-subtle">{formatNumber(service.availableCapacity)} places available</span>
            : result && service.availability !== 'UNAVAILABLE' && <span className="text-xs text-ink-subtle">Number of places not stated</span>}
          {result && <span className="text-xs text-ink-subtle">Reported by the organisation · {formatDate(result.availabilityUpdatedAt)}</span>}
        </div>
      </div>
      {service.description && <p className="mt-4 text-[15px] leading-relaxed text-ink-muted">{service.description}</p>}
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        {service.assistanceType && <Item icon={Info} label="Type of assistance">{service.assistanceType}</Item>}
        {service.targetBeneficiaries.length > 0 && <Item icon={Users} label="For">{service.targetBeneficiaries.join(', ')}</Item>}
        {service.eligibility && <Item icon={ClipboardList} label="Eligibility" wide>{service.eligibility}</Item>}
        {service.districtsServed.length > 0 && <Item icon={MapPin} label="Districts" wide>{service.districtsServed.join(', ')}</Item>}
      </dl>
      {(service.referralRequirements || howToApply || result?.requiresReferral) && (
        <div className="mt-4 space-y-2 rounded-xl bg-mist-100 p-4 text-sm">
          {howToApply && <p><span className="font-semibold text-ink">How to apply: </span><span className="text-ink-muted">{howToApply}</span></p>}
          {service.referralRequirements
            ? <p><span className="font-semibold text-ink">Referral: </span><span className="text-ink-muted">{service.referralRequirements}</span></p>
            : result?.requiresReferral && <p><span className="font-semibold text-ink">Referral: </span><span className="text-ink-muted">This organisation needs a referral from another organisation, such as a CBO, health centre or local leader.</span></p>}
        </div>
      )}
      {result && org && (
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-mist-200 pt-4">
          <div className="min-w-0 space-y-1 text-sm">
            <p className="text-xs font-semibold text-ink-subtle">
              {org.acceptsPublicEnquiries ? 'Accepts enquiries from the public' : 'Does not take enquiries from the public: ask a referring organisation'}
            </p>
            {org.acceptsPublicEnquiries && (
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {org.contact.phone && <a href={`tel:${org.contact.phone}`} className="inline-flex items-center gap-1.5 text-brand-700 hover:underline"><Phone className="size-3.5" />{org.contact.phone}</a>}
                {org.contact.email && <a href={`mailto:${org.contact.email}`} className="inline-flex min-w-0 items-center gap-1.5 break-all text-brand-700 hover:underline"><Mail className="size-3.5 shrink-0" />{org.contact.email}</a>}
                {org.contact.website && <a href={safeUrl(org.contact.website)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-brand-700 hover:underline"><Globe className="size-3.5" />Website</a>}
              </div>
            )}
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to={`/organisations/${org.id}`} aria-label={`View organisation details for ${org.name}`}>View organisation details <ArrowRight /></Link>
          </Button>
        </div>
      )}
    </article>
  );
}

function Item({ icon: Icon, label, children, wide }: { icon: typeof Info; label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="flex items-center gap-1.5 text-xs font-semibold text-ink-subtle"><Icon className="size-3.5" />{label}</dt>
      <dd className="mt-0.5 text-ink">{children}</dd>
    </div>
  );
}
