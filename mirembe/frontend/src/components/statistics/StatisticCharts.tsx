// Charts for national social statistics. Every chart is drawn from verified database records passed in
// by the page, states its data period and source, links to the source document, and has a table view.
// One series per chart (one indicator), so there is no legend: the title says what is plotted.
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ExternalLink, Table2 } from 'lucide-react';
import { formatStatisticValue } from '@/constants/statistics';
import type { ChartPoint, ChartSource, StatisticComparison, StatisticTrend, StatisticUnit } from '@/types/statistics';
import { formatNumber } from '@/utils/format';

const BRAND = '#54258F';
const GRID = '#EEEAF3';
const axis = { fontSize: 12, fill: '#6F6876' };

const tick = (unit: StatisticUnit) => (v: number) =>
  unit === 'PERCENT' ? `${v}%` : v >= 1_000_000 ? `${formatNumber(v / 1_000_000)}M` : v >= 10_000 ? `${formatNumber(v / 1000)}K` : formatNumber(v);

/** Round axis: 0 to a clean top in 4–5 equal steps (1, 2, 2.5 or 5 × a power of ten). */
function niceAxis(max: number, unit: StatisticUnit): { domain: [number, number]; ticks: number[] } {
  const target = Math.max(max, unit === 'PERCENT' ? 1 : 1) * 1.08;
  const rough = target / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].map((m) => m * pow).find((x) => x >= rough) ?? 10 * pow);
  let top = Math.ceil(target / step) * step;
  if (unit === 'PERCENT') top = Math.min(100, top);
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 1000; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return { domain: [0, top], ticks };
}

const pointText = (p: ChartPoint, unit: StatisticUnit) => formatStatisticValue({ value: p.value, unit, valueQualifier: p.valueQualifier });

function PointTooltip({ active, payload, unit }: { active?: boolean; payload?: readonly { payload?: unknown }[]; unit: StatisticUnit }) {
  const p = active ? (payload?.[0]?.payload as ChartPoint | undefined) : undefined;
  if (!p) return null;
  return (
    <div className="rounded-lg border border-mist-300 bg-white px-3 py-2 text-xs shadow-raised">
      <p className="font-semibold text-ink">{p.label}</p>
      <p className="tabular text-ink-muted"><span className="font-semibold text-ink">{pointText(p, unit)}</span></p>
    </div>
  );
}

/** The source line every chart carries, with a link that opens the original document. */
export function SourceLine({ sources, period }: { sources: ChartSource[]; period: string }) {
  return (
    <div className="space-y-1 text-xs text-ink-muted">
      <p><span className="font-medium text-ink">Data period:</span> {period}</p>
      {sources.map((s) => (
        <p key={s.url} className="flex flex-wrap items-baseline gap-x-2">
          <span><span className="font-medium text-ink">Source:</span> {s.organization}, {s.title} ({s.publicationYear})</span>
          <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
            View source <ExternalLink className="size-3" aria-hidden /><span className="sr-only">(opens in a new tab)</span>
          </a>
        </p>
      ))}
    </div>
  );
}

function DataTable({ points, unit, labelHeader }: { points: ChartPoint[]; unit: StatisticUnit; labelHeader: string }) {
  return (
    <table className="w-full text-sm">
      <thead><tr className="border-b border-mist-200 text-left text-xs text-ink-subtle"><th className="py-1.5 font-medium">{labelHeader}</th><th className="py-1.5 text-right font-medium">Value</th></tr></thead>
      <tbody>
        {points.map((p) => (
          <tr key={p.statisticId} className="border-b border-mist-100 last:border-0">
            <td className="py-1.5 text-ink-muted">{p.label}</td>
            <td className="tabular py-1.5 text-right font-semibold text-ink">{pointText(p, unit)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ChartFrame({ title, subtitle, children, table, period, sources, caveats }: {
  title: string; subtitle: string; children: React.ReactNode; table: React.ReactNode; period: string; sources: ChartSource[]; caveats: string[];
}) {
  const [showTable, setShowTable] = useState(false);
  return (
    <figure className="flex flex-col rounded-xl border border-mist-300 bg-white p-4 shadow-card sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-[15px] font-semibold text-ink">{title}</h4>
          <p className="text-[13px] text-ink-muted">{subtitle}</p>
        </div>
        <button type="button" onClick={() => setShowTable((v) => !v)} aria-pressed={showTable}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-muted hover:bg-mist-100 hover:text-brand-800">
          <Table2 className="size-3.5" aria-hidden /> {showTable ? 'Chart' : 'Table'}
        </button>
      </div>
      <div className="mt-3 flex-1">{showTable ? table : children}</div>
      <figcaption className="mt-3 space-y-2 border-t border-mist-200 pt-3">
        <SourceLine sources={sources} period={period} />
        {caveats.map((c) => <p key={c} className="text-xs text-ink-subtle">{c}</p>)}
      </figcaption>
    </figure>
  );
}

/** Change over time. Only drawn for two or more comparable observations (the API enforces this). */
export function TrendChart({ trend }: { trend: StatisticTrend }) {
  const { domain, ticks } = niceAxis(Math.max(...trend.points.map((p) => p.value)), trend.unit);
  const last = trend.points.length - 1;
  return (
    <ChartFrame
      title={trend.title}
      subtitle={`${trend.geographicArea}${trend.breakdown ? ` · ${trend.breakdown}` : ''} · ${trend.populationGroup}`}
      period={trend.dataPeriods.join(', ')}
      sources={trend.sources}
      caveats={trend.caveats}
      table={<DataTable points={trend.points} unit={trend.unit} labelHeader="Period" />}
    >
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={trend.points} margin={{ top: 22, right: 28, bottom: 0, left: -8 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} padding={{ left: 16, right: 16 }} />
          <YAxis domain={domain} ticks={ticks} interval={0} tickFormatter={tick(trend.unit)} tick={axis} axisLine={false} tickLine={false} width={52} />
          <Tooltip cursor={{ stroke: '#C2A5E2', strokeWidth: 1 }} content={(p) => <PointTooltip active={p.active} payload={p.payload as readonly { payload?: unknown }[] | undefined} unit={trend.unit} />} />
          <Line type="linear" dataKey="value" name={trend.title} stroke={BRAND} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
            dot={{ r: 4.5, fill: BRAND, stroke: '#FFFFFF', strokeWidth: 2 }} activeDot={{ r: 6, fill: BRAND, stroke: '#FFFFFF', strokeWidth: 2 }} isAnimationActive={false}>
            {/* Label the latest value only; the tooltip and table carry the rest. */}
            <LabelList dataKey="value" position="top" offset={10}
              content={(props) => {
                const { x, y, index, value } = props as { x?: number; y?: number; index?: number; value?: number };
                if (index !== last || x === undefined || y === undefined || value === undefined) return null;
                return <text x={x} y={y - 10} textAnchor="middle" fontSize={12} fontWeight={600} fill="#17131D">{pointText(trend.points[last]!, trend.unit)}</text>;
              }} />
          </Line>
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/** The same indicator and period across areas or groups (e.g. sub-regions, sex). */
export function ComparisonChart({ comparison }: { comparison: StatisticComparison }) {
  const c = comparison;
  const height = Math.max(120, c.items.length * 30 + 24);
  const { domain, ticks } = niceAxis(Math.max(...c.items.map((p) => p.value)), c.unit);
  return (
    <ChartFrame
      title={c.title}
      subtitle={`By ${c.dimension === 'Area' ? 'area' : c.dimension.toLowerCase()} · ${c.dataPeriod}`}
      period={c.dataPeriod}
      sources={c.sources}
      caveats={c.caveats}
      table={<DataTable points={c.items} unit={c.unit} labelHeader={c.dimension} />}
    >
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={c.items} layout="vertical" margin={{ top: 0, right: 64, bottom: 0, left: 0 }} barCategoryGap={6} accessibilityLayer>
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis type="number" domain={domain} ticks={ticks} interval={0} tickFormatter={tick(c.unit)} tick={axis} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="label" width={150} tick={{ ...axis, fill: '#6B6472' }} axisLine={false} tickLine={false}
            tickFormatter={(v: string) => v.replace(/ sub-region$| region$/, '')} />
          <Tooltip cursor={{ fill: '#F6F3FA' }} content={(p) => <PointTooltip active={p.active} payload={p.payload as readonly { payload?: unknown }[] | undefined} unit={c.unit} />} />
          <Bar dataKey="value" name={c.title} fill={BRAND} radius={[0, 4, 4, 0]} maxBarSize={20} minPointSize={2} isAnimationActive={false}>
            <LabelList dataKey="value" position="right" offset={6}
              content={(props) => {
                const { x, y, width, height: h, index } = props as { x?: number; y?: number; width?: number; height?: number; index?: number };
                const p = index === undefined ? undefined : c.items[index];
                if (!p || x === undefined || y === undefined || width === undefined || h === undefined) return null;
                return <text x={x + width + 6} y={y + h / 2} dominantBaseline="central" fontSize={12} fontWeight={600} fill="#17131D">{pointText(p, c.unit)}</text>;
              }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
