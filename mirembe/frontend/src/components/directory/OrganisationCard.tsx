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
    <span className={cn('inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium ring-1 ring-inset', highlighted ? 'bg-ember-50 text-ember-800 ring-ember-200' : 'bg-forest-50 text-forest-800 ring-forest-100', className)}>
      <c.icon className={cn('size-3.5', highlighted ? 'text-ember-600' : 'text-forest-500')} aria-hidden />{c.short}
    </span>
  );
}

export function OrganisationCard({ org, highlightCategory }: { org: PublicOrganisationSummary; highlightCategory?: ServiceCategoryKey }) {
  const type = organisationType(org.type);
  const categories = [...new Set(org.services.map((s) => s.category))].sort((a, b) => (a === highlightCategory ? -1 : b === highlightCategory ? 1 : 0));
  const shown = categories.slice(0, 4);
  const elsewhere = org.districtsServed.filter((d) => d !== org.district).length;

  return (
    <article className="group relative flex flex-col rounded-2xl border border-cream-300 bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-forest-200 hover:shadow-raised sm:p-6">
      <div className="flex items-start gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-forest-50 text-forest-600 ring-1 ring-forest-100"><type.icon className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">{type.short}</p>
            <VerificationBadge status={org.verificationStatus} verifiedAt={org.verifiedAt} size="sm" />
          </div>
          <h3 className="mt-1 text-lg leading-snug font-semibold text-forest-900">
            <Link to={`/organisations/${org.id}`} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-forest-500">{org.name}</Link>
          </h3>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted">
            <MapPin className="size-3.5 shrink-0 text-forest-500" />{org.district}{elsewhere > 0 && <span className="text-ink-subtle">· serves {elsewhere} more {elsewhere === 1 ? 'district' : 'districts'}</span>}
          </p>
        </div>
      </div>

      {org.description && <p className="mt-4 line-clamp-3 text-[15px] leading-relaxed text-ink-muted">{org.description}</p>}

      <div className="mt-4">
        <p className="text-xs font-semibold text-ink-subtle">Services</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {shown.map((c) => <CategoryChip key={c} category={c} highlighted={c === highlightCategory} />)}
          {categories.length > shown.length && <span className="inline-flex items-center rounded-lg bg-cream-200 px-2 py-1 text-xs font-medium text-ink-muted">+{categories.length - shown.length} more</span>}
          {categories.length === 0 && <span className="text-sm text-ink-subtle">No services listed yet</span>}
        </div>
      </div>

      {org.eligibilitySummary && (
        <p className="mt-4 flex gap-2 rounded-xl bg-cream-100 px-3 py-2.5 text-sm text-forest-900">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-forest-500" />
          <span className="line-clamp-2"><span className="font-semibold">Who can apply: </span>{org.eligibilitySummary}</span>
        </p>
      )}

      <div className="mt-auto pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-cream-200 pt-4">
          <ServiceAvailabilityBadge availability={org.availability} />
          <Button asChild variant="outline" size="sm" className="relative z-10">
            <Link to={`/organisations/${org.id}`} aria-label={`View ${org.name}`}>View organisation <ArrowRight /></Link>
          </Button>
        </div>
      </div>
    </article>
  );
}
