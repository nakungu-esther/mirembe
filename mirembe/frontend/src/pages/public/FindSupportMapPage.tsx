import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ArrowRight, EyeOff, FileText, List, Loader2, Map as MapIcon, MapPin, SearchX, SlidersHorizontal, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { ErrorState } from '@/components/common/ErrorState';
import { FindSupportSearch } from '@/components/directory/FindSupportSearch';
import { AvailabilityFilter, OrganisationTypeFilter } from '@/components/directory/Filters';
import { CategoryChip, OrganisationCard } from '@/components/directory/OrganisationCard';
import { VerificationBadge } from '@/components/directory/VerificationBadge';
import { ServiceAvailabilityBadge } from '@/components/directory/ServiceAvailabilityBadge';
import { DirectoryUnavailableState, EmptySearchState } from '@/components/directory/DirectoryStates';
import { OrganisationMap, MapLegend } from '@/components/map/OrganisationMap';
import { TYPE_STYLE } from '@/components/map/mapConfig';
import { directorySearch, useDirectoryQuery } from '@/hooks/useDirectoryQuery';
import { directoryKeys, directoryService, isEndpointMissing } from '@/services/directoryService';
import { ApiError } from '@/services/api';
import { organisationType, serviceCategory } from '@/constants/directory';
import { formatNumber } from '@/utils/format';
import { cn } from '@/lib/utils';
import type { MapQuery, PublicOrganisationSummary } from '@/types/directory';

/** /find-support/map — verified organisations on a map, with the same filters as the directory. */
export function FindSupportMapPage() {
  const { query, update } = useDirectoryQuery();
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'list' ? 'list' : 'map';
  const setView = (v: 'map' | 'list') => {
    const p = new URLSearchParams(window.location.search); // live URL: see useDirectoryQuery
    if (v === 'list') p.set('view', 'list'); else p.delete('view');
    setParams(p, { replace: true });
  };
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const mapQuery: MapQuery = { search: query.search, category: query.category, district: query.district, type: query.type, availability: query.availability };
  const q = useQuery({
    queryKey: directoryKeys.map(mapQuery),
    queryFn: () => directoryService.map(mapQuery),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: (count, err) => !isEndpointMissing(err) && !(err instanceof ApiError && err.status > 0 && err.status < 500) && count < 2,
  });

  const organisations = useMemo(() => q.data?.data ?? [], [q.data]);
  const located = organisations.filter((o) => o.location);
  const selected = organisations.find((o) => o.id === selectedId) ?? null;
  // A selection that is no longer in the results is dropped.
  useEffect(() => { if (selectedId && !organisations.some((o) => o.id === selectedId)) setSelectedId(null); }, [organisations, selectedId]);

  const filtered = !!(query.search || query.category || query.district || query.type || query.availability);
  const clear = () => update({ search: undefined, category: undefined, district: undefined, type: undefined, availability: undefined });
  const extraFilters = [query.type, query.availability].filter(Boolean).length;
  const missing = q.isError && isEndpointMissing(q.error);

  const summary = q.isLoading ? <Skeleton className="h-5 w-48" /> : q.data ? (
    <p className="text-sm text-ink-muted" aria-live="polite">
      <strong className="tabular text-forest-900">{formatNumber(q.data.meta.total)}</strong> {q.data.meta.total === 1 ? 'organisation' : 'organisations'}
      {query.category && <> for {serviceCategory(query.category).label.toLowerCase()}</>}{query.district && <> in {query.district}</>}
    </p>
  ) : null;

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-68px)]">
      {/* Search and filters */}
      <div className="border-b border-cream-300 bg-cream-50">
        <div className="mx-auto max-w-[96rem] px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <nav aria-label="Breadcrumb" className="text-xs text-ink-subtle"><Link to={`/find-support${directorySearch(query)}`} className="hover:text-forest-700">Find support</Link><span className="mx-1.5">/</span>Map</nav>
              <h1 className="text-xl font-bold tracking-tight text-forest-900 sm:text-2xl">Explore organisations on the map</h1>
            </div>
            <ViewToggle view={view} onChange={setView} />
          </div>
          <FindSupportSearch variant="bar" className="mt-4" initial={query} onSearch={(v) => update(v)} />
          <div className="mt-3 hidden flex-wrap items-center gap-x-6 gap-y-3 md:flex">
            <OrganisationTypeFilter value={query.type} onChange={(type) => update({ type })} />
            <AvailabilityFilter className="w-56" value={query.availability} onChange={(availability) => update({ availability })} />
            {filtered && <Button variant="link" size="sm" onClick={clear}>Clear all filters</Button>}
          </div>
          <div className="mt-3 flex items-center justify-between gap-2 md:hidden">
            {summary}
            <Button variant="outline" size="sm" onClick={() => setFiltersOpen(true)}>
              <SlidersHorizontal /> More filters{extraFilters > 0 && <span className="tabular grid size-5 place-items-center rounded-full bg-forest-600 text-[11px] text-white">{extraFilters}</span>}
            </Button>
          </div>
        </div>
      </div>

      {missing ? (
        <div className="mx-auto w-full max-w-3xl px-5 py-12"><DirectoryUnavailableState what="The organisation map" /></div>
      ) : q.isError ? (
        <div className="mx-auto w-full max-w-3xl px-5 py-12"><div className="rounded-3xl border border-cream-300 bg-white shadow-card"><ErrorState error={q.error} onRetry={() => void q.refetch()} title="The map could not be loaded" /></div></div>
      ) : view === 'list' ? (
        <div className="mx-auto w-full max-w-[96rem] flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mb-4 hidden md:block">{summary}</div>
          {q.isLoading ? <ListSkeleton /> : organisations.length === 0 ? <EmptySearchState filtered={filtered} onClear={clear} /> : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{organisations.map((o) => <OrganisationCard key={o.id} org={o} highlightCategory={query.category} />)}</div>
          )}
          {q.data?.meta.truncated && <TruncatedNote />}
        </div>
      ) : (
        <div className="relative grid flex-1 lg:min-h-0 lg:grid-cols-[23rem_minmax(0,1fr)]">
          {/* Side panel (desktop): results or the selected organisation */}
          <aside className="hidden min-h-0 flex-col border-r border-cream-300 bg-white lg:flex" aria-label="Results">
            <div className="border-b border-cream-200 px-5 py-4">
              <div className="flex items-center justify-between gap-2">{summary}{q.isFetching && !q.isLoading && <Loader2 className="size-4 animate-spin text-ink-subtle" aria-label="Updating" />}</div>
              <MapLegend className="mt-3" />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {selected ? (
                <div className="p-4"><SelectionCard org={selected} onClose={() => setSelectedId(null)} /></div>
              ) : q.isLoading ? <div className="space-y-3 p-4">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
                : organisations.length === 0 ? <PanelEmpty filtered={filtered} onClear={clear} />
                  : <ResultList organisations={organisations} onSelect={setSelectedId} />}
            </div>
            {q.data && q.data.meta.withoutLocation > 0 && <WithoutLocationNote count={q.data.meta.withoutLocation} onList={() => setView('list')} />}
          </aside>

          {/* Map */}
          <div className="relative h-[72dvh] min-h-[26rem] lg:h-auto">
            <OrganisationMap organisations={organisations} selectedId={selectedId} onSelect={setSelectedId} className="absolute inset-0" />
            {q.isLoading && (
              <div className="pointer-events-none absolute inset-0 z-[500] grid place-items-center bg-cream-100/50">
                <span className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-forest-900 shadow-raised"><Loader2 className="size-4 animate-spin" /> Loading organisations…</span>
              </div>
            )}
            {!q.isLoading && located.length === 0 && (
              <div className="absolute inset-x-4 top-4 z-[500] mx-auto max-w-md rounded-2xl bg-white p-5 text-center shadow-overlay ring-1 ring-cream-300">
                <SearchX className="mx-auto size-6 text-forest-500" />
                <p className="mt-2 font-semibold text-forest-900">{organisations.length > 0 ? 'None of these organisations share a map location' : filtered ? 'No organisations match these filters' : 'No organisations are on the map yet'}</p>
                <p className="mt-1 text-sm text-ink-muted">{organisations.length > 0 ? 'You can still see them in the list.' : 'Try another category or district, or report the need and Mirembe will look for help.'}</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {organisations.length > 0 ? <Button size="sm" onClick={() => setView('list')}><List /> Show list</Button> : filtered && <Button size="sm" variant="outline" onClick={clear}>Clear filters</Button>}
                  <Button size="sm" variant={organisations.length > 0 ? 'outline' : 'default'} asChild><Link to="/report"><FileText /> Report a need</Link></Button>
                </div>
              </div>
            )}
            {/* Mobile: the selected organisation sits at the top of the map, where it is always in view; the key at the bottom */}
            {selected && <div className="absolute inset-x-3 top-3 z-[500] lg:hidden"><SelectionCard org={selected} onClose={() => setSelectedId(null)} compact /></div>}
            <div className="absolute inset-x-3 bottom-3 z-[500] rounded-xl bg-white/95 px-3 py-2 shadow-raised ring-1 ring-cream-300 backdrop-blur lg:hidden"><MapLegend /></div>
          </div>
        </div>
      )}

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="bottom" className="rounded-t-3xl bg-cream-50">
          <SheetHeader><SheetTitle>More filters</SheetTitle><SheetDescription>Organisation type and availability.</SheetDescription></SheetHeader>
          <div className="space-y-6 px-4 pb-8">
            <div><p className="mb-2.5 text-xs font-semibold tracking-[0.08em] text-ink-subtle uppercase">Organisation type</p><OrganisationTypeFilter value={query.type} onChange={(type) => update({ type })} /></div>
            <div><p className="mb-2.5 text-xs font-semibold tracking-[0.08em] text-ink-subtle uppercase">Availability</p><AvailabilityFilter value={query.availability} onChange={(availability) => update({ availability })} /></div>
            <div className="flex gap-2">{filtered && <Button variant="outline" className="flex-1" onClick={clear}>Clear all</Button>}<Button className="flex-1" onClick={() => setFiltersOpen(false)}>Show results</Button></div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function ViewToggle({ view, onChange }: { view: 'map' | 'list'; onChange: (v: 'map' | 'list') => void }) {
  return (
    <div role="radiogroup" aria-label="View" className="inline-flex rounded-xl bg-cream-200 p-1">
      {([['map', 'Map', MapIcon], ['list', 'List', List]] as const).map(([v, label, Icon]) => (
        <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => onChange(v)}
          className={cn('inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors', view === v ? 'bg-white text-forest-800 shadow-card' : 'text-ink-muted hover:text-forest-800')}>
          <Icon className="size-4" />{label}
        </button>
      ))}
    </div>
  );
}

function ResultList({ organisations, onSelect }: { organisations: PublicOrganisationSummary[]; onSelect: (id: string) => void }) {
  return (
    <ul className="divide-y divide-cream-200">
      {organisations.map((o) => {
        const s = TYPE_STYLE[o.type];
        return (
          <li key={o.id}>
            <button type="button" onClick={() => o.location && onSelect(o.id)} disabled={!o.location}
              className="flex w-full gap-3 px-5 py-3.5 text-left transition-colors hover:bg-forest-50 disabled:cursor-default disabled:hover:bg-transparent">
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold" style={{ background: s.fill, color: s.text }}>{s.letter}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-forest-900">{o.name}</span>
                <span className="flex items-center gap-1 text-xs text-ink-muted"><MapPin className="size-3" />{o.district} · {organisationType(o.type).short}</span>
                {!o.location && <span className="mt-0.5 flex items-center gap-1 text-xs text-ink-subtle"><EyeOff className="size-3" />Not on the map</span>}
              </span>
              <ServiceAvailabilityBadge availability={o.availability} size="sm" className="self-start" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Details of the selected marker, with a link to the full profile. */
function SelectionCard({ org, onClose, compact }: { org: PublicOrganisationSummary; onClose: () => void; compact?: boolean }) {
  const type = organisationType(org.type);
  const categories = [...new Set(org.services.map((s) => s.category))];
  return (
    <article className="relative rounded-2xl bg-white p-4 shadow-overlay ring-1 ring-cream-300 sm:p-5" aria-label={`Selected: ${org.name}`}>
      <button type="button" onClick={onClose} className="absolute top-3 right-3 grid size-8 place-items-center rounded-full text-ink-subtle hover:bg-cream-100 hover:text-forest-800" aria-label="Close"><X className="size-4" /></button>
      <div className="flex flex-wrap items-center gap-2 pr-8">
        <span className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">{type.short}</span>
        <VerificationBadge status={org.verificationStatus} verifiedAt={org.verifiedAt} size="sm" />
      </div>
      <h2 className="mt-1 pr-6 text-lg leading-snug font-semibold text-forest-900">{org.name}</h2>
      <p className="mt-0.5 flex items-center gap-1 text-sm text-ink-muted"><MapPin className="size-3.5 text-forest-500" />{org.district}</p>
      {org.location?.precision === 'APPROXIMATE' && (
        <p className="mt-2 flex gap-1.5 rounded-lg bg-cream-100 px-2.5 py-1.5 text-xs text-ink-muted"><EyeOff className="mt-0.5 size-3.5 shrink-0" />Only the general area is shown, to keep the people this organisation supports safe.</p>
      )}
      {!compact && org.description && <p className="mt-3 line-clamp-4 text-sm leading-relaxed text-ink-muted">{org.description}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5">{categories.slice(0, compact ? 3 : 8).map((c) => <CategoryChip key={c} category={c} />)}{compact && categories.length > 3 && <span className="self-center text-xs text-ink-subtle">+{categories.length - 3}</span>}</div>
      {!compact && org.eligibilitySummary && <p className="mt-3 text-sm text-forest-900"><span className="font-semibold">Who can apply: </span>{org.eligibilitySummary}</p>}
      <div className="mt-4 flex items-center justify-between gap-3">
        <ServiceAvailabilityBadge availability={org.availability} size="sm" />
        <Button asChild size="sm"><Link to={`/organisations/${org.id}`}>View organisation <ArrowRight /></Link></Button>
      </div>
    </article>
  );
}

function PanelEmpty({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return (
    <div className="px-6 py-12 text-center">
      <SearchX className="mx-auto size-6 text-forest-500" />
      <p className="mt-2 font-semibold text-forest-900">{filtered ? 'No organisations match' : 'No organisations listed yet'}</p>
      <p className="mt-1 text-sm text-ink-muted">{filtered ? 'Try a broader category or another district.' : 'Organisations appear once Mirembe verifies them.'}</p>
      {filtered && <Button variant="outline" size="sm" className="mt-4" onClick={onClear}>Clear filters</Button>}
    </div>
  );
}

function WithoutLocationNote({ count, onList }: { count: number; onList: () => void }) {
  return (
    <div className="border-t border-cream-200 bg-cream-50 px-5 py-3 text-xs text-ink-muted">
      <EyeOff className="mr-1 inline size-3.5" />{count} matching {count === 1 ? 'organisation does' : 'organisations do'} not share a location.{' '}
      <button type="button" onClick={onList} className="font-semibold text-forest-700 hover:underline">See the list</button>
    </div>
  );
}

function TruncatedNote() {
  return <p className="mt-6 text-center text-sm text-ink-muted">Showing the first results only. Narrow the search with a category or district to see more.</p>;
}

function ListSkeleton() {
  return <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-64 rounded-2xl" />)}</div>;
}
