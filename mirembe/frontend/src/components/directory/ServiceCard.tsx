import type { ReactNode } from 'react';
import { ClipboardList, Info, MapPin, Users } from 'lucide-react';
import { ServiceAvailabilityBadge } from './ServiceAvailabilityBadge';
import { serviceCategory } from '@/constants/directory';
import { formatNumber } from '@/utils/format';
import type { PublicService } from '@/types/directory';

/** One service on a public profile: what it is, who qualifies, where, and how to ask for it. */
export function ServiceCard({ service }: { service: PublicService }) {
  const c = serviceCategory(service.category);
  return (
    <article className="rounded-2xl border border-cream-300 bg-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-forest-50 text-forest-600 ring-1 ring-forest-100"><c.icon className="size-5" /></span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink-subtle">{c.label}</p>
            <h3 className="font-semibold text-forest-900">{service.name}</h3>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <ServiceAvailabilityBadge availability={service.availability} size="sm" />
          {service.availableCapacity != null && <span className="tabular text-xs text-ink-subtle">{formatNumber(service.availableCapacity)} places available</span>}
        </div>
      </div>
      {service.description && <p className="mt-4 text-[15px] leading-relaxed text-ink-muted">{service.description}</p>}
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        {service.assistanceType && <Item icon={Info} label="Type of assistance">{service.assistanceType}</Item>}
        {service.targetBeneficiaries.length > 0 && <Item icon={Users} label="For">{service.targetBeneficiaries.join(', ')}</Item>}
        {service.eligibility && <Item icon={ClipboardList} label="Eligibility" wide>{service.eligibility}</Item>}
        {service.districtsServed.length > 0 && <Item icon={MapPin} label="Districts" wide>{service.districtsServed.join(', ')}</Item>}
      </dl>
      {(service.referralRequirements || service.applicationInstructions) && (
        <div className="mt-4 space-y-2 rounded-xl bg-cream-100 p-4 text-sm">
          {service.applicationInstructions && <p><span className="font-semibold text-forest-900">How to apply: </span><span className="text-ink-muted">{service.applicationInstructions}</span></p>}
          {service.referralRequirements && <p><span className="font-semibold text-forest-900">Referral: </span><span className="text-ink-muted">{service.referralRequirements}</span></p>}
        </div>
      )}
    </article>
  );
}

function Item({ icon: Icon, label, children, wide }: { icon: typeof Info; label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="flex items-center gap-1.5 text-xs font-semibold text-ink-subtle"><Icon className="size-3.5" />{label}</dt>
      <dd className="mt-0.5 text-forest-900">{children}</dd>
    </div>
  );
}
