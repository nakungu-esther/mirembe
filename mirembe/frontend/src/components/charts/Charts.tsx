import { useId } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3 } from 'lucide-react';
import type { Tone } from '@/constants/status';
import { formatNumber } from '@/utils/format';

export interface Datum { label: string; value: number; color?: string }

export const TONE_COLOR: Record<Tone, string> = {
  neutral: '#C9C2D2',
  info: '#9A72CC',
  waiting: '#D99A2B',
  success: '#2F8A5F',
  danger: '#D2533F',
  brand: '#54258F',
};
// Purple first, then black and lighter purples; status colours are kept for status charts.
const SERIES = ['#54258F', '#9A72CC', '#17131D', '#C2A5E2', '#7444B0', '#6F6876', '#3D176D', '#DCCBEF'];

const axis = { fontSize: 12, fill: '#6F6876' };

/** Shown instead of an empty chart: no data means no chart, never a placeholder one. */
export function ChartEmpty({ height = 180, message = 'No data yet' }: { height?: number | '100%'; message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 rounded-lg bg-mist-50 text-center" style={{ height }}>
      <BarChart3 className="size-5 text-brand-400" />
      <p className="text-sm font-medium text-ink-muted">{message}</p>
      <p className="text-xs text-ink-subtle">This chart fills in as records are created.</p>
    </div>
  );
}

interface TooltipEntry { name?: string | number; value?: unknown; color?: string; dataKey?: unknown; payload?: unknown }
interface TooltipProps { active?: boolean; payload?: readonly TooltipEntry[]; label?: unknown }

function ChartTooltip({ active, payload, label }: TooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-mist-300 bg-white px-3 py-2 text-xs shadow-raised">
      {label !== undefined && <p className="mb-1 font-semibold text-ink">{String(label)}</p>}
      {payload.map((p) => (
        <p key={String(p.dataKey ?? p.name)} className="tabular flex items-center gap-2 text-ink-muted">
          <span className="size-2 rounded-full" style={{ background: (p.color ?? (p.payload as Datum | undefined)?.color) as string }} />
          {p.name}: <span className="font-semibold text-ink">{formatNumber(Number(p.value))}</span>
        </p>
      ))}
    </div>
  );
}

const total = (d: Datum[]) => d.reduce((n, x) => n + x.value, 0);

/** Horizontal bars, best for ranked categories with long labels. */
export function HBarChart({ data, height, emptyMessage }: { data: Datum[]; height?: number; emptyMessage?: string }) {
  if (total(data) === 0) return <ChartEmpty height={height ?? 240} message={emptyMessage} />;
  const h = height ?? Math.max(140, data.length * 30 + 20);
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 4 }} barCategoryGap={8}>
        <CartesianGrid horizontal={false} stroke="#EEEAF3" />
        <XAxis type="number" allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="label" width={130} tick={{ ...axis, fill: '#6B6472' }} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: '#F6F3FA' }} content={(p) => <ChartTooltip active={p.active} payload={p.payload as readonly TooltipEntry[] | undefined} label={p.label} />} />
        <Bar dataKey="value" name="Count" radius={[0, 4, 4, 0]} maxBarSize={18}>
          {/* One colour: the bars are ranked by length, colour would add nothing. */}
          {data.map((d) => <Cell key={d.label} fill={d.color ?? '#54258F'} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Vertical columns, for values over time. */
export function ColumnChart({ data, height = 240, name = 'Count', emptyMessage }: { data: Datum[]; height?: number; name?: string; emptyMessage?: string }) {
  if (total(data) === 0) return <ChartEmpty height={height} message={emptyMessage} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
        <CartesianGrid vertical={false} stroke="#EEEAF3" />
        <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
        <YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: '#F6F3FA' }} content={(p) => <ChartTooltip active={p.active} payload={p.payload as readonly TooltipEntry[] | undefined} label={p.label} />} />
        <Bar dataKey="value" name={name} fill="#54258F" radius={[4, 4, 0, 0]} maxBarSize={44} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Share of a whole, with the total in the middle and a legend with counts. */
export function DonutChart({ data, centerLabel, height = 168, emptyMessage }: { data: Datum[]; centerLabel: string; height?: number; emptyMessage?: string }) {
  const sum = total(data);
  if (sum === 0) return <ChartEmpty height={height} message={emptyMessage} />;
  const shown = data.filter((d) => d.value > 0);
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative shrink-0" style={{ width: height, height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={shown} dataKey="value" nameKey="label" innerRadius="66%" outerRadius="96%" paddingAngle={shown.length > 1 ? 2 : 0} stroke="none">
              {shown.map((d, i) => <Cell key={d.label} fill={d.color ?? SERIES[i % SERIES.length]} />)}
            </Pie>
            <Tooltip content={(p) => <ChartTooltip active={p.active} payload={p.payload as readonly TooltipEntry[] | undefined} label={p.label} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="tabular text-xl font-bold text-ink">{formatNumber(sum)}</p>
            <p className="text-xs text-ink-subtle">{centerLabel}</p>
          </div>
        </div>
      </div>
      <ul className="w-full min-w-0 space-y-1.5 text-[13px]">
        {shown.map((d, i) => (
          <li key={d.label} className="flex min-w-0 items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: d.color ?? SERIES[i % SERIES.length] }} />
            <span className="min-w-0 flex-1 truncate text-ink-muted">{d.label}</span>
            <span className="tabular font-semibold text-ink">{formatNumber(d.value)}</span>
            <span className="tabular w-9 shrink-0 text-right text-xs text-ink-subtle">{Math.round((d.value / sum) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface StackSeries { key: string; label: string; color: string }

/** Stacked horizontal bars, e.g. how each NGO responded to its referrals. */
export function StackedBarChart<T extends { name: string }>({ data, series, emptyMessage }: { data: T[]; series: StackSeries[]; emptyMessage?: string }) {
  if (data.length === 0) return <ChartEmpty message={emptyMessage} />;
  return (
    <ResponsiveContainer width="100%" height={Math.max(180, data.length * 40 + 60)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap={8}>
        <CartesianGrid horizontal={false} stroke="#EEEAF3" />
        <XAxis type="number" allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="name" width={170} tick={{ ...axis, fill: '#6B6472' }} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: '#F6F3FA' }} content={(p) => <ChartTooltip active={p.active} payload={p.payload as readonly TooltipEntry[] | undefined} label={p.label} />} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: '#6B6472', paddingTop: 8 }} />
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.label} stackId="a" fill={s.color} maxBarSize={22} radius={i === series.length - 1 ? [0, 6, 6, 0] : 0} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

/** A trend over time: a smooth line with a soft purple fill. */
export function AreaTrend({ data, height = 210, name = 'Count', emptyMessage }: { data: Datum[]; height?: number | '100%'; name?: string; emptyMessage?: string }) {
  const gradient = useId().replace(/:/g, '');
  if (total(data) === 0) return <ChartEmpty height={height} message={emptyMessage} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 10, right: 10, bottom: 0, left: -20 }}>
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7444B0" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#7444B0" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="#EEEAF3" />
        <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
        <YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ stroke: '#C2A5E2', strokeDasharray: '4 4' }} content={(p) => <ChartTooltip active={p.active} payload={p.payload as readonly TooltipEntry[] | undefined} label={p.label} />} />
        <Area type="monotone" dataKey="value" name={name} stroke="#54258F" strokeWidth={2.5} fill={`url(#${gradient})`}
          dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#54258F', strokeWidth: 2 }} activeDot={{ r: 5.5, fill: '#54258F', stroke: '#FFFFFF', strokeWidth: 2 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Each status as a labelled, coloured bar: easy to compare at a glance. */
export function StatusBars({ data, emptyMessage }: { data: Datum[]; emptyMessage?: string }) {
  const sum = total(data);
  if (sum === 0) return <ChartEmpty height={150} message={emptyMessage} />;
  const max = Math.max(...data.map((d) => d.value));
  return (
    <ul className="space-y-3">
      {data.filter((d) => d.value > 0).map((d, i) => (
        <li key={d.label}>
          <div className="flex items-baseline justify-between gap-2 text-[13px]">
            <span className="text-ink-muted">{d.label}</span>
            <span className="tabular"><span className="font-semibold text-ink">{formatNumber(d.value)}</span> <span className="text-xs text-ink-subtle">{Math.round((d.value / sum) * 100)}%</span></span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-mist-200">
            <div className="h-full origin-left animate-grow-x rounded-full transition-[width] duration-700" style={{ width: `${Math.max(4, (d.value / max) * 100)}%`, background: d.color ?? SERIES[i % SERIES.length], animationDelay: `${i * 90}ms` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A percentage as a ring, e.g. acceptance rate. Shows a dash when there is nothing to measure yet. */
export function RingStat({ label, value, caption, color = '#54258F' }: { label: string; value: number | null; caption?: string; color?: string }) {
  const pct = value === null ? 0 : Math.max(0, Math.min(100, Math.round(value)));
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 76 76" className="size-14 shrink-0 -rotate-90" aria-hidden>
        <circle cx="38" cy="38" r={r} fill="none" stroke="#EEEAF3" strokeWidth="8" />
        {value !== null && <circle cx="38" cy="38" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} className="animate-ring transition-[stroke-dashoffset] duration-700" style={{ ['--ring' as string]: c }} />}
      </svg>
      <div className="min-w-0">
        <p className="tabular text-xl leading-6 font-bold text-ink">{value === null ? '—' : `${pct}%`}</p>
        <p className="text-[13px] leading-snug font-semibold text-ink">{label}</p>
        {caption && <p className="mt-0.5 text-xs leading-snug text-ink-muted">{caption}</p>}
      </div>
    </div>
  );
}
