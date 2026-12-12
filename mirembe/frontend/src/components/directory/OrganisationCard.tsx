import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VerificationBadge } from './VerificationBadge';
import { ServiceAvailabilityBadge } from './ServiceAvailabilityBadge';
import { organisationType, serviceCategory } from '@/constants/directory';
import { cn } from '@/lib/utils';
import type { PublicOrganisationSummary, ServiceCategoryKey } from '@/types/directory';

/** A compact chip for a service category, with its icon. */
export function CategoryChip({ category, highlighted, className }: { category: ServiceCategoryKey; highlighted?: boolean; className?: string }) {
  const c = serviceCategory(category);
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium ring-1 ring-inset', highlighted ? 'bg-brand-100 text-brand-800 ring-brand-200' : 'bg-brand-50 text-brand-800 ring-brand-100', className)}>
      <c.icon className={cn('size-3.5', highlighted ? 'text-brand-700' : 'text-brand-500')} aria-hidden />{c.short}
    </span>
  );
}

export function OrganisationCard({ org, highlightCategory }: { org: PublicOrganisationSummary; highlightCategory?: ServiceCategoryKey }) {
  const type = organisationType(org.type);
  const categories = [...new Set(org.services.map((s) => s.category))].sort((a, b) => (a === highlightCategory ? -1 : b === highlightCategory ? 1 : 0));
  const shown = categories.slice(0, 4);
  const elsewhere = org.districtsServed.filter((d) => d !== org.district).length;

  return (
    <article className="group surface relative flex flex-col overflow-hidden p-4 transition-[border-color,box-shadow,transform] duration-200 before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-brand-500 before:opacity-0 before:transition-opacity hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-raised hover:before:opacity-100 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100"><type.icon className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">{type.short}</p>
            <VerificationBadge status={org.verificationStatus} verifiedAt={org.verifiedAt} size="sm" />
          </div>
          <h3 className="mt-0.5 text-base leading-snug font-semibold text-ink">
            <Link to={`/organisations/${org.id}`} className="after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-brand-500">{org.name}</Link>
          </h3>
          <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-ink-muted">
            <MapPin className="size-3.5 shrink-0 text-brand-500" />{org.district}{elsewhere > 0 && <span className="text-ink-subtle">· serves {elsewhere} more {elsewhere === 1 ? 'district' : 'districts'}</span>}
          </p>
        </div>
      </div>

      {org.description && <p className="mt-3 line-clamp-3 text-sm leading-relaxed [overflow-wrap:anywhere] text-ink-muted">{org.description}</p>}

      <div className="mt-3">
        <p className="text-xs font-semibold text-ink-subtle">Services</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {shown.map((c) => <CategoryChip key={c} category={c} highlighted={c === highlightCategory} />)}
          {categories.length > shown.length && <span className="inline-flex items-center rounded-lg bg-mist-200 px-2 py-1 text-xs font-medium text-ink-muted">+{categories.length - shown.length} more</span>}
          {categories.length === 0 && <span className="text-sm text-ink-subtle">No services listed yet</span>}
        </div>
      </div>

      {org.eligibilitySummary && (
        <p className="mt-3 flex gap-2 rounded-lg bg-mist-100 px-3 py-2 text-[13px] text-ink">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-500" />
          <span className="line-clamp-2"><span className="font-semibold">Who can apply: </span>{org.eligibilitySummary}</span>
        </p>
      )}

      <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-mist-200 pt-3">
          <ServiceAvailabilityBadge availability={org.availability} />
          <Button asChild variant="outline" size="sm" className="relative z-10">
            <Link to={`/organisations/${org.id}`} aria-label={`View ${org.name}`}>View organisation <ArrowRight /></Link>
          </Button>
        </div>
      </div>
    </article>
  );
}
