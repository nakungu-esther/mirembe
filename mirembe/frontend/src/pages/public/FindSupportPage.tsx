import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { directorySearch, hasFilters, useDirectoryQuery } from '@/hooks/useDirectoryQuery';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, BadgeCheck, FileText, Loader2, Map as MapIcon, SlidersHorizontal, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { ErrorState } from '@/components/common/ErrorState';
import { FindSupportSearch, type SupportContact, type SupportSearchValues } from '@/components/directory/FindSupportSearch';
import { toast } from 'sonner';
import { AvailabilityFilter, DistrictFilter, OrganisationTypeFilter, ServiceCategorySelector } from '@/components/directory/Filters';
import { ServiceCard } from '@/components/directory/ServiceCard';
import { OrganisationProfile } from '@/components/directory/OrganisationProfile';
import { DirectoryLoadingState, DirectoryUnavailableState, EmptySearchState, SearchPromptState } from '@/components/directory/DirectoryStates';
import { Skeleton } from '@/components/ui/skeleton';
import { availabilityInfo, beneficiaryGroup, organisationType, searchUrgency, SERVICE_PAGE_SIZE, serviceCategory } from '@/constants/directory';
import { directoryKeys, directoryService, isEndpointMissing } from '@/services/directoryService';
import { ApiError, errorMessage } from '@/services/api';
import { formatNumber } from '@/utils/format';
import type { DirectoryQuery, ServiceSearchQuery } from '@/types/directory';

/** The directory filters in the URL, as the Find Support search API expects them. */
export function toServiceSearch(q: DirectoryQuery): ServiceSearchQuery {
  return {
    keyword: q.search, category: q.category, district: q.district, type: q.type, availability: q.availability,
    beneficiary: q.beneficiary, urgency: q.urgency, page: q.page ?? 1, limit: SERVICE_PAGE_SIZE,
  };
}

/**
 * /find-support — public search of the services verified organisations offer. No account needed.
 * Searching only reads: it never creates a report, support request or referral.
 */
export function FindSupportPage() {
  const { query, update, searched } = useDirectoryQuery();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const serviceQuery = toServiceSearch(query);
  const q = useQuery({
    queryKey: directoryKeys.services(serviceQuery),
    queryFn: () => directoryService.searchServices(serviceQuery),
    // Nothing is requested until the visitor searches (or arrives with filters in the link).
    enabled: searched,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: (count, err) => !isEndpointMissing(err) && !(err instanceof ApiError && err.status < 500 && err.status > 0) && count < 2,
  });

  const filtered = hasFilters(query);
  const clear = () => update({ search: undefined, category: undefined, district: undefined, type: undefined, availability: undefined, beneficiary: undefined, urgency: undefined });
  const onSearch = (v: SupportSearchValues) => update(v);
  /** Sends the visitor's contact details, once, to the organisations matching this search. */
  const onContact = async (contact: SupportContact, v: SupportSearchValues): Promise<boolean> => {
    const { page: _p, limit: _l, ...search } = toServiceSearch({ ...query, ...v, page: 1 });
    try {
      const r = await directoryService.sendEnquiry({ ...contact, consent: true, search });
      if (r.sentTo === 0) {
        toast.info('Your details were not sent', { description: 'No organisation matching this search accepts enquiries yet. Try a wider search, or report the need instead.' });
        return false;
      }
      toast.success(`Your details were sent to ${r.sentTo === 1 ? '1 organisation' : `${r.sentTo} organisations`}`, { description: 'They may contact you directly. You can still contact them yourself using the details below.' });
      return true;
    } catch (err) {
      toast.error('Your details could not be sent', { description: errorMessage(err) });
      return false;
    }
  };
  const activeCount = [query.type, query.availability].filter(Boolean).length;

  const filterPanel = (
    <div className="space-y-7">
      <FilterGroup label="Support category"><ServiceCategorySelector variant="list" value={query.category} onChange={(category) => { update({ category }); setFiltersOpen(false); }} /></FilterGroup>
      <FilterGroup label="District"><DistrictFilter value={query.district} onChange={(district) => update({ district })} /></FilterGroup>
      <FilterGroup label="Organisation type"><OrganisationTypeFilter value={query.type} onChange={(type) => update({ type })} /></FilterGroup>
      <FilterGroup label="Availability"><AvailabilityFilter value={query.availability} onChange={(availability) => update({ availability })} /></FilterGroup>
      <p className="flex gap-2 rounded-xl bg-brand-50 p-3.5 text-xs leading-relaxed text-ink ring-1 ring-brand-100">
        <BadgeCheck className="size-4 shrink-0 text-brand-600" />
        Only organisations verified by Mirembe are listed. Organisations waiting for verification never appear here.
      </p>
    </div>
  );

  return (
    <>
      <section className="relative overflow-hidden border-b border-mist-300">
        <div aria-hidden className="bg-dots absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent_85%)] opacity-60" />
        <div className="relative mx-auto max-w-7xl px-5 pt-12 pb-10 sm:px-8 lg:pt-16">
          <p className="eyebrow">Find support</p>
          <h1 className="mt-3 max-w-3xl text-3xl font-bold tracking-[-0.03em] text-ink sm:text-[2.5rem] sm:leading-tight">Find organisations that can help you.</h1>
          <p className="mt-4 max-w-2xl text-lg text-ink-muted">Search verified NGOs, community-based organisations and rehabilitation centres by the support they provide and the districts they serve. No account needed.</p>
          <FindSupportSearch className="mt-8" initial={query} onSearch={onSearch} onContact={onContact} />
          <div className="mt-4 flex justify-end">
            <Button asChild variant="outline" size="sm"><Link to={`/find-support/map${directorySearch(query)}`}><MapIcon /> Explore on map</Link></Button>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
        <div className="grid gap-8 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10">
          <aside className="hidden lg:block" aria-label="Filters">
            <div className="sticky top-24">{filterPanel}</div>
          </aside>

          <div className="min-w-0">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <ResultSummary loading={searched && q.isLoading} total={searched ? q.data?.meta.total : undefined} query={query} />
              <div className="flex items-center gap-2">
                {q.isFetching && !q.isLoading && <Loader2 className="size-4 animate-spin text-ink-subtle" aria-label="Updating" />}
                <Button variant="outline" size="sm" className="lg:hidden" onClick={() => setFiltersOpen(true)}>
                  <SlidersHorizontal /> Filters{activeCount > 0 && <span className="tabular ml-0.5 grid size-5 place-items-center rounded-full bg-brand-600 text-[11px] text-white">{activeCount}</span>}
                </Button>
              </div>
            </div>
            <ActiveFilters query={query} update={update} clear={clear} />

            {!searched ? <SearchPromptState onBrowseAll={() => update({})} />
              : q.isError ? (isEndpointMissing(q.error) ? <DirectoryUnavailableState what="Find Support" /> : <div className="rounded-2xl border border-mist-300 bg-white shadow-card"><ErrorState error={q.error} onRetry={() => void q.refetch()} title="Services could not be loaded" /></div>)
              : !q.data ? <DirectoryLoadingState />
              : q.data.data.length === 0 ? <EmptySearchState filtered={filtered} onClear={clear} noun="services" />
              : (
                <>
                  <div className="grid gap-4 2xl:grid-cols-2">
                    {q.data.data.map((service) => <ServiceCard key={service.id} service={service} />)}
                  </div>
                  <Pagination page={q.data.meta.page} totalPages={q.data.meta.totalPages} onPage={(page) => { update({ ...query, page }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
                </>
              )}

            <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-2xl bg-brand-800 p-6 text-mist-100 sm:flex-row sm:items-center sm:p-8">
              <div>
                <p className="font-semibold text-white">Can’t find the right organisation?</p>
                <p className="mt-1 text-sm text-mist-100/75">Report the need instead. Mirembe will verify it and look for organisations that can help.</p>
              </div>
              <Button asChild variant="accent"><Link to="/report"><FileText /> Report a need</Link></Button>
            </div>
          </div>
        </div>
      </div>

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="left" className="w-[88vw] max-w-sm overflow-y-auto bg-mist-50">
          <SheetHeader><SheetTitle>Filters</SheetTitle><SheetDescription>Narrow the list of services.</SheetDescription></SheetHeader>
          <div className="px-4 pb-6">{filterPanel}</div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2.5 text-xs font-semibold tracking-[0.08em] text-ink-subtle uppercase">{label}</p>
      {children}
    </div>
  );
}

function ResultSummary({ loading, total, query }: { loading: boolean; total?: number; query: DirectoryQuery }) {
  if (loading) return <Skeleton className="h-5 w-56" />;
  if (total === undefined) return <span />;
  const where = query.district ? ` in ${query.district}` : '';
  const what = query.category ? ` for ${serviceCategory(query.category).label.toLowerCase()}` : '';
  return <p className="text-sm text-ink-muted" aria-live="polite"><strong className="tabular text-ink">{formatNumber(total)}</strong> {total === 1 ? 'service' : 'services'}{what}{where}</p>;
}

function ActiveFilters({ query, update, clear }: { query: DirectoryQuery; update: (p: Partial<DirectoryQuery>) => void; clear: () => void }) {
  const chips = [
    query.search && { label: `“${query.search}”`, remove: () => update({ search: undefined }) },
    query.category && { label: serviceCategory(query.category).short, remove: () => update({ category: undefined }) },
    query.district && { label: query.district, remove: () => update({ district: undefined }) },
    query.type && { label: organisationType(query.type).short, remove: () => update({ type: undefined }) },
    query.availability && { label: availabilityInfo(query.availability).label, remove: () => update({ availability: undefined }) },
    query.beneficiary && { label: `For: ${beneficiaryGroup(query.beneficiary)?.label.toLowerCase()}`, remove: () => update({ beneficiary: undefined }) },
    query.urgency && { label: searchUrgency(query.urgency)!.label, remove: () => update({ urgency: undefined }) },
  ].filter(Boolean) as { label: string; remove: () => void }[];
  if (!chips.length) return null;
  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <span key={c.label} className="inline-flex items-center gap-1 rounded-full bg-white py-1 pr-1 pl-3 text-sm text-ink ring-1 ring-mist-300">
          {c.label}
          <button type="button" onClick={c.remove} className="grid size-6 place-items-center rounded-full hover:bg-brand-50" aria-label={`Remove ${c.label}`}><X className="size-3.5" /></button>
        </span>
      ))}
      <Button variant="link" size="sm" onClick={clear}>Clear all</Button>
    </div>
  );
}

function Pagination({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (p: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Pages" className="mt-8 flex items-center justify-between gap-4">
      <Button variant="outline" onClick={() => onPage(page - 1)} disabled={page <= 1}><ArrowLeft /> Previous</Button>
      <p className="tabular text-sm text-ink-muted">Page {page} of {totalPages}</p>
      <Button variant="outline" onClick={() => onPage(page + 1)} disabled={page >= totalPages}>Next <ArrowRight /></Button>
    </nav>
  );
}

/** /organisations/:id — the public profile of one verified organisation. */
export function PublicOrganisationPage() {
  const { id = '' } = useParams();
  const q = useQuery({
    queryKey: directoryKeys.detail(id),
    queryFn: () => directoryService.get(id),
    retry: (count, err) => !(err instanceof ApiError && err.status > 0 && err.status < 500) && count < 2,
  });

  if (q.isLoading) {
    return (
      <div aria-busy="true">
        <div className="bg-brand-800 px-5 py-12 sm:px-8"><div className="mx-auto max-w-7xl"><Skeleton className="h-4 w-40 bg-white/10" /><div className="mt-10 flex gap-5"><Skeleton className="size-16 rounded-2xl bg-white/10" /><div className="space-y-3"><Skeleton className="h-4 w-48 bg-white/10" /><Skeleton className="h-9 w-80 bg-white/10" /></div></div></div></div>
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:px-8 lg:grid-cols-[1fr_22rem]"><div className="space-y-4"><Skeleton className="h-6 w-40" /><Skeleton className="h-24 w-full" /><Skeleton className="h-48 w-full rounded-2xl" /></div><Skeleton className="h-72 rounded-2xl" /></div>
      </div>
    );
  }
  if (q.isError) {
    const err = q.error;
    return (
      <div className="mx-auto max-w-3xl px-5 py-12 sm:px-8">
        {isEndpointMissing(err) ? <DirectoryUnavailableState what="Organisation profiles" />
          : err instanceof ApiError && err.status === 404 ? (
            <div className="rounded-2xl border border-mist-300 bg-white px-6 py-14 text-center shadow-card">
              <h1 className="text-xl font-semibold text-ink">Organisation not found</h1>
              <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">This organisation is not listed in the public directory. It may not be verified yet, or its listing may have been removed.</p>
              <Button asChild className="mt-6"><Link to="/find-support"><ArrowLeft /> Back to Find support</Link></Button>
            </div>
          ) : <div className="rounded-2xl border border-mist-300 bg-white shadow-card"><ErrorState error={err} onRetry={() => void q.refetch()} /></div>}
      </div>
    );
  }
  return <OrganisationProfile org={q.data!} />;
}
