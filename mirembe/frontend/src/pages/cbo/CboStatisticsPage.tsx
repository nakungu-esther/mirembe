// /cbo/community-needs — Community Needs & Statistics, for CBO users only. Two separate datasets,
// never combined:
//  1. National social statistics: published figures about Uganda, verified against their sources by
//     an administrator. Every figure carries its data period, source and a link to the document.
//  2. Mirembe platform impact: counted from Mirembe's own records when the page loads.
// The CBO's own local needs assessments are a third, separately labelled source (see CboCommunityPages).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, BarChart3, Database, ExternalLink, Info } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { ComparisonChart, TrendChart } from '@/components/statistics/StatisticCharts';
import { GEOGRAPHIC_LEVELS, formatStatisticValue } from '@/constants/statistics';
import { statisticsKeys, statisticsService } from '@/services/statisticsService';
import { intelligenceService } from '@/services/intelligenceService';
import type { PlatformImpact, PublicStatistic, StatisticsOverview } from '@/types/statistics';
import { formatDate, formatNumber } from '@/utils/format';
import { cn } from '@/lib/utils';

export function CboStatisticsPage() {
  const overview = useQuery({ queryKey: statisticsKeys.overview(), queryFn: statisticsService.overview, staleTime: 5 * 60_000 });
  return (
    <>
      <PageHeader title="Community needs and statistics"
        description="Published figures about education, street-connected children, substance use, child protection and poverty in Uganda, each checked against its original source. Mirembe’s own activity and your local needs assessments are shown separately and never added to these figures."
        actions={<><Button asChild variant="outline"><Link to="/cbo/needs-assessments">Local needs assessments</Link></Button><Button asChild variant="outline"><Link to="/cbo/community-trends">Community trends</Link></Button></>} />

      <section aria-labelledby="national-heading" className="surface p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl">
            <p className="eyebrow">National social statistics</p>
            <h2 id="national-heading" className="mt-3 text-xl font-bold tracking-tight sm:text-2xl">What published research and official surveys show</h2>
            <p className="mt-2 text-sm text-ink-muted">
              Sources include the Uganda Bureau of Statistics, government ministries, UNICEF and peer-reviewed research. These are not Mirembe’s results.
            </p>
          </div>
          {overview.data && overview.data.totalStatistics > 0 && (
            <p className="text-xs text-ink-subtle">
              {formatNumber(overview.data.totalStatistics)} figures from {formatNumber(overview.data.sourceCount)} sources
              {overview.data.lastVerifiedAt && <> · last checked {formatDate(overview.data.lastVerifiedAt)}</>}
            </p>
          )}
        </div>

        {overview.isLoading ? (
          <OverviewSkeleton />
        ) : overview.isError ? (
          <ErrorState className="mt-8 surface" error={overview.error} onRetry={() => void overview.refetch()} title="Statistics could not be loaded" />
        ) : !overview.data || overview.data.totalStatistics === 0 ? (
          <EmptyState className="mt-8 surface" icon={BarChart3} title="No verified statistics yet"
            description="Figures appear here once an administrator has checked them against their published source." />
        ) : (
          <NationalStatistics data={overview.data} />
        )}
      </section>

      <PlatformImpactSection />
      <ServiceGapSection />
    </>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  return (
    <label className="block text-xs font-medium text-ink-muted">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 w-full rounded-md border border-mist-300 bg-white px-2 py-1.5 text-sm text-ink">
        <option value="">All</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

function OverviewSkeleton() {
  return (
    <div className="mt-8 space-y-4" aria-busy="true" aria-label="Loading statistics">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-36 rounded-xl" />)}</div>
      <div className="grid gap-4 lg:grid-cols-2">{Array.from({ length: 2 }, (_, i) => <Skeleton key={i} className="h-72 rounded-xl" />)}</div>
    </div>
  );
}

function NationalStatistics({ data }: { data: StatisticsOverview }) {
  const all = data.categories.flatMap((c) => c.statistics);
  const [area, setArea] = useState('');
  const [dataYear, setDataYear] = useState('');
  const [publicationYear, setPublicationYear] = useState('');
  const [source, setSource] = useState('');
  const [classification, setClassification] = useState('');
  const matches = (s: PublicStatistic) =>
    (!area || s.geographicArea === area)
    && (!dataYear || String(s.dataYear) === dataYear)
    && (!publicationYear || String(s.publicationYear) === publicationYear)
    && (!source || s.source.organization === source)
    && (!classification || s.classification === classification);
  const allowed = new Set(all.filter(matches).map((s) => s.id));
  const filtered = {
    ...data,
    headlines: data.headlines.filter((s) => allowed.has(s.id)),
    categories: data.categories.map((c) => ({
      ...c,
      statistics: c.statistics.filter((s) => allowed.has(s.id)),
      trends: c.trends.filter((t) => t.points.every((p) => allowed.has(p.statisticId))),
      comparisons: c.comparisons.filter((item) => item.items.every((p) => allowed.has(p.statisticId))),
    })),
  };
  const withData = filtered.categories.filter((c) => c.statistics.length > 0);
  const [active, setActive] = useState(withData[0]?.category);
  const current = withData.find((c) => c.category === active) ?? withData[0];
  const areas = [...new Set(all.map((s) => s.geographicArea))].sort();
  const dataYears = [...new Set(all.map((s) => s.dataYear))].sort((a, b) => b - a);
  const publicationYears = [...new Set(all.map((s) => s.publicationYear))].sort((a, b) => b - a);
  const sources = [...new Set(all.map((s) => s.source.organization))].sort();
  const classifications = [...new Map(all.map((s) => [s.classification, s.classificationLabel])).entries()];
  // Figures already drawn in a chart are not repeated as cards.
  const charted = new Set(current ? [...current.trends.flatMap((t) => t.points), ...current.comparisons.flatMap((c) => c.items)].map((p) => p.statisticId) : []);
  return (
    <>
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <FilterSelect label="Area" value={area} onChange={setArea} options={areas.map((value) => ({ value, label: value }))} />
        <FilterSelect label="Data year" value={dataYear} onChange={setDataYear} options={dataYears.map((value) => ({ value: String(value), label: String(value) }))} />
        <FilterSelect label="Publication year" value={publicationYear} onChange={setPublicationYear} options={publicationYears.map((value) => ({ value: String(value), label: String(value) }))} />
        <FilterSelect label="Source" value={source} onChange={setSource} options={sources.map((value) => ({ value, label: value }))} />
        <FilterSelect label="Classification" value={classification} onChange={setClassification} options={classifications.map(([value, label]) => ({ value, label }))} />
      </div>
      <p className="mt-2 text-xs text-ink-muted">{allowed.size} verified figures across {areas.length} published areas. Published sources are national, regional, district or study-level. Subcounty is recorded on a CBO’s own needs assessment, not on these figures.</p>
      <Headlines items={filtered.headlines} />

      <div className="mt-12">
        <div role="tablist" aria-label="Statistics categories" className="flex flex-wrap gap-2">
          {withData.map((c) => (
            <button key={c.category} role="tab" type="button" aria-selected={c.category === current?.category} onClick={() => setActive(c.category)}
              className={cn('rounded-full border px-4 py-1.5 text-sm font-medium transition-colors',
                c.category === current?.category ? 'border-brand-600 bg-brand-600 text-white' : 'border-mist-300 bg-white text-ink-muted hover:border-brand-300 hover:text-brand-800')}>
              {c.label}
            </button>
          ))}
        </div>

        {current && (
          <div role="tabpanel" className="mt-6 space-y-6">
            {(current.trends.length > 0 || current.comparisons.length > 0) && (
              <div className="grid items-start gap-4 lg:grid-cols-2">
                {current.trends.map((t) => <TrendChart key={t.key} trend={t} />)}
                {current.comparisons.map((c) => <ComparisonChart key={c.key} comparison={c} />)}
              </div>
            )}
            {current.statistics.some((s) => !charted.has(s.id)) && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {current.statistics.filter((s) => !charted.has(s.id)).map((s) => <StatisticCard key={s.id} s={s} />)}
              </div>
            )}
            {current.category === 'SUBSTANCE_USE' && (
              <p className="flex gap-2 surface p-4 text-sm text-ink-muted">
                <Info className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
                No verified national figure was found for access to rehabilitation services or for recovery and reintegration in Uganda, so none is shown.
                The figures above describe specific study groups in Kampala and are not national estimates.
              </p>
            )}
          </div>
        )}
      </div>

      <section className="mt-10 surface p-4 text-sm text-ink-muted">
        <h3 className="font-semibold text-ink">Not in this library yet</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>No district, subcounty, parish or village figures are shown unless the publication itself prints that level. National and sub-regional rates are not split down to districts.</li>
          <li>UNHS 2023/24 labour-force, unemployment, water and sanitation tables were not imported. The extracted tables were not reliable enough to publish.</li>
          <li>The 2024 Statistical Abstract was opened. Its highlights restate other surveys, and those restated lines were not copied in as new figures.</li>
          <li>No separate Ministry of Health rehabilitation or mental-health prevalence series is on file. Substance-use figures remain the Kampala studies already shown.</li>
          <li>UDHS 2022 stunting is held for review because the key-findings document prints both 26% and 24.4%.</li>
        </ul>
      </section>
      <p className="mt-10 text-xs text-ink-subtle">
        Figures are shown as published, with the year the data was collected. Data more than {data.outdatedAfterYears} years old is marked as dated.
        Overlapping figures are never added together: the same child may appear in several of them.
      </p>
    </>
  );
}

/** Key figures. Each stands alone: they overlap, so there is deliberately no combined total. */
function Headlines({ items }: { items: PublicStatistic[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-8">
      <h3 className="text-sm font-semibold text-ink">Key figures about children in Uganda</h3>
      <p className="mt-1 text-xs text-ink-muted">Each figure comes from a different survey or study and describes a different group, so they cannot be added into one total.</p>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((s) => (
          <li key={s.id} className="flex flex-col surface p-5 shadow-card">
            <p className="tabular text-3xl font-bold tracking-tight text-brand-800">{formatStatisticValue(s, { compact: true })}</p>
            <p className="mt-1 text-sm font-medium text-ink">{s.title}</p>
            <p className="mt-1 text-xs text-ink-muted">{s.geographicArea} · {s.dataPeriod}</p>
            <ScopeNote s={s} />
            <a href={s.source.url} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex items-center gap-1 pt-3 text-xs font-semibold text-brand-700 hover:underline">
              {s.source.organization.replace(/ \(.*\)$/, '')} <ExternalLink className="size-3" aria-hidden /><span className="sr-only">(opens the source in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Flags study, local and dated figures right beside the number. */
function ScopeNote({ s }: { s: PublicStatistic }) {
  const notes: string[] = [];
  if (s.geographicLevel === 'STUDY_POPULATION' || s.geographicLevel === 'COMMUNITY') notes.push('One study group, not a national figure');
  else if (s.geographicLevel !== 'NATIONAL') notes.push(`${GEOGRAPHIC_LEVELS[s.geographicLevel]} figure`);
  if (s.classification && s.classification !== 'OFFICIAL_UGANDA_STATISTIC') notes.push(s.classificationLabel);
  if (s.outdated) notes.push(`Dated: data from ${s.dataPeriod}`);
  if (notes.length === 0) return null;
  return (
    <p className="mt-2 inline-flex items-start gap-1 text-xs font-medium text-amber-800">
      <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden /> {notes.join(' · ')}
    </p>
  );
}

function StatisticCard({ s }: { s: PublicStatistic }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="flex flex-col surface p-5 shadow-card">
      <p className="tabular text-2xl font-bold text-brand-800">{formatStatisticValue(s)}</p>
      <h4 className="mt-1 text-sm font-semibold text-ink">{s.title}</h4>
      <p className="mt-1 text-sm text-ink-muted">{s.description}</p>
      <ScopeNote s={s} />
      <dl className="mt-3 space-y-0.5 text-xs text-ink-muted">
        <div><dt className="inline font-medium text-ink">Who: </dt><dd className="inline">{s.populationGroup}</dd></div>
        <div><dt className="inline font-medium text-ink">Where: </dt><dd className="inline">{s.geographicArea} ({GEOGRAPHIC_LEVELS[s.geographicLevel].toLowerCase()})</dd></div>
        <div><dt className="inline font-medium text-ink">Data period: </dt><dd className="inline">{s.dataPeriod} (published {s.publicationYear})</dd></div>
      </dl>
      {open && (
        <div className="mt-3 space-y-2 border-t border-mist-200 pt-3 text-xs text-ink-muted">
          <p><span className="font-medium text-ink">How it was measured: </span>{s.methodology}</p>
          {s.caveats && <p><span className="font-medium text-ink">Limits: </span>{s.caveats}</p>}
          {s.sourceLocation && <p><span className="font-medium text-ink">In the source: </span>{s.sourceLocation}</p>}
          {s.lastVerifiedAt && <p>Checked against the source on {formatDate(s.lastVerifiedAt)}.</p>}
        </div>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-3 text-xs">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="font-medium text-ink-muted hover:text-brand-800">
          {open ? 'Hide details' : 'Method and limits'}
        </button>
        <a href={s.source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
          View source <ExternalLink className="size-3" aria-hidden /><span className="sr-only">(opens in a new tab)</span>
        </a>
      </div>
      <p className="mt-1 text-[11px] text-ink-subtle">{s.source.organization}, {s.source.title}</p>
    </article>
  );
}

// ---------------------------------------------------------------- Mirembe platform impact

function PlatformImpactSection() {
  const q = useQuery({ queryKey: statisticsKeys.impact(), queryFn: statisticsService.impact, staleTime: 60_000 });
  return (
    <section id="platform-impact" aria-labelledby="impact-heading" className="mt-6 scroll-mt-24 surface">
      <div className="p-5 sm:p-6">
        <div className="max-w-3xl">
          <p className="eyebrow">Mirembe platform impact</p>
          <h2 id="impact-heading" className="mt-3 text-xl font-bold tracking-tight sm:text-2xl">What has happened on Mirembe</h2>
          <p className="mt-2 flex gap-2 text-sm text-ink-muted">
            <Database className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
            Counted from Mirembe’s own records each time this page loads. These figures are separate from the national statistics above and do not include them.
          </p>
        </div>
        {q.isLoading ? (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
        ) : q.isError ? (
          <ErrorState className="mt-6" error={q.error} onRetry={() => void q.refetch()} title="Platform figures could not be loaded" />
        ) : q.data ? (
          <ImpactGrid data={q.data} />
        ) : null}
        <Button asChild variant="link" className="mt-6 px-0"><Link to="/cbo/needs-assessments/new">Record a local needs assessment <ArrowRight /></Link></Button>
      </div>
    </section>
  );
}

function ImpactGrid({ data }: { data: PlatformImpact }) {
  const recorded = data.metrics.filter((m) => m.value !== null);
  const missing = data.metrics.filter((m) => m.value === null);
  return (
    <>
      <dl className="mt-8 grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {recorded.map((m) => (
          <div key={m.key} className="border-l-2 border-brand-200 pl-5">
            <dd className="tabular text-3xl font-bold tracking-tight text-brand-800">{formatNumber(m.value!)}</dd>
            <dt className="mt-1 text-sm font-medium text-ink">{m.label}</dt>
            <p className="mt-0.5 text-xs text-ink-subtle">{m.definition}</p>
          </div>
        ))}
      </dl>
      {missing.length > 0 && (
        <ul className="mt-8 space-y-1 text-xs text-ink-muted">
          {missing.map((m) => <li key={m.key}><span className="font-medium text-ink">{m.label}:</span> not available. {m.notRecordedReason}</li>)}
        </ul>
      )}
      <p className="mt-4 text-xs text-ink-subtle">Counted {formatDate(data.generatedAt)}. “People” figures use the number of people affected recorded on each request.</p>
    </>
  );
}

function ServiceGapSection() {
  const gaps = useQuery({ queryKey: ['service-gaps'], queryFn: intelligenceService.gaps, staleTime: 60_000 });
  const forecast = useQuery({ queryKey: ['demand-forecast'], queryFn: intelligenceService.forecast, staleTime: 60_000 });
  return (
    <section className="mt-6 surface">
      <div className="p-5 sm:p-6">
        <p className="eyebrow">Service coverage</p>
        <h2 className="mt-3 text-xl font-bold tracking-tight sm:text-2xl">Gaps between this organisation’s requests and verified providers</h2>
        <p className="mt-2 text-sm text-ink-muted">Counted from this organisation’s support requests and verified services that list its district. “No listed service” means none was found in the directory. It does not confirm that no service exists. Forecasts are not statistics.</p>
        {gaps.isError ? <ErrorState className="mt-6" error={gaps.error} onRetry={() => void gaps.refetch()} /> : gaps.data?.limitation ? (
          <p className="mt-6 text-sm text-ink-muted">{gaps.data.limitation}</p>
        ) : (
          <ul className="mt-6 space-y-4">
            {gaps.data?.items.map((item) => (
              <li key={item.category} className="text-sm">
                <p className="font-medium">{item.category.replaceAll('_', ' ').toLowerCase()}</p>
                <p className="text-ink-muted">{item.requests} requests · {item.declinedReferrals} declined referrals · {item.unresolvedRequests} unresolved · {item.verifiedProviders} verified providers · {item.providersReportingOpenCapacity} reporting open capacity</p>
                {item.recommendation && <p>{item.recommendation}</p>}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-8 border-t border-mist-200 pt-6">
          <h3 className="text-lg font-semibold">Demand forecast</h3>
          {forecast.isError ? <ErrorState className="mt-4" error={forecast.error} onRetry={() => void forecast.refetch()} /> : (
            <>
              <p className="mt-2 text-sm text-ink-muted">{forecast.data?.notice}</p>
              {forecast.data?.limitation && <p className="mt-2 text-sm">{forecast.data.limitation}</p>}
              <ul className="mt-4 space-y-3">
                {forecast.data?.items.map((item) => (
                  <li key={item.category} className="text-sm">
                    <p className="font-medium">{item.category.replaceAll('_', ' ').toLowerCase()}: about {item.forecastRequests} requests in {item.forecastPeriod}</p>
                    <p className="text-ink-muted">{item.methodology} Source months: {item.sourcePeriod}. Confidence: {item.confidence}.</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
