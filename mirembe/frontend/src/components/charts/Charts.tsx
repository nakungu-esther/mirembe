import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3 } from 'lucide-react';
import type { Tone } from '@/constants/status';
import { formatNumber } from '@/utils/format';

export interface Datum { label: string; value: number; color?: string }

export const TONE_COLOR: Record<Tone, string> = {
  neutral: '#BDB9AB',
  info: '#3B7EA8',
  waiting: '#E99A45',
  success: '#2A7A5A',
  danger: '#D2533F',
  brand: '#145C43',
};
const SERIES = ['#145C43', '#E99A45', '#4C9878', '#103D30', '#F0B877', '#7FB89E', '#B9671F', '#AFD4C2'];

const axis = { fontSize: 12, fill: '#8A948F' };

/** Shown instead of an empty chart: no data means no chart, never a placeholder one. */
export function ChartEmpty({ height = 240, message = 'No data yet' }: { height?: number; message?: string }) {
  return (
    <div className="bg-dots flex flex-col items-center justify-center gap-2 rounded-xl text-center" style={{ height }}>
      <BarChart3 className="size-6 text-ink-subtle" />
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
    <div className="rounded-lg border border-cream-300 bg-white px-3 py-2 text-xs shadow-raised">
      {label !== undefined && <p className="mb-1 font-semibold text-forest-900">{String(label)}</p>}
      {payload.map((p) => (
        <p key={String(p.dataKey ?? p.name)} className="tabular flex items-center gap-2 text-ink-muted">
          <span className="size-2 rounded-full" style={{ background: (p.color ?? (p.payload as Datum | undefined)?.color) as string }} />
          {p.name}: <span className="font-semibold text-forest-900">{formatNumber(Number(p.value))}</span>
        </p>
      ))}
    </div>
  );
}

const total = (d: Datum[]) => d.reduce((n, x) => n + x.value, 0);

/** Horizontal bars, best for ranked categories with long labels. */
export function HBarChart({ data, height, emptyMessage }: { data: Datum[]; height?: number; emptyMessage?: string }) {
  if (total(data) === 0) return <ChartEmpty height={height ?? 240} message={emptyMessage} />;
  const h = height ?? Math.max(160, data.length * 38 + 20);
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 4 }} barCategoryGap={8}>
        <CartesianGrid horizontal={false} stroke="#EFEDE5" />
        <XAxis type="number" allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="label" width={150} tick={{ ...axis, fill: '#5B6660' }} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: '#F4F8F5' }} content={(p) => <ChartTooltip active={p.active} payload={p.payload as readonly TooltipEntry[] | undefined} label={p.label} />} />
        <Bar dataKey="value" name="Count" radius={[0, 6, 6, 0]} maxBarSize={22}>
          {data.map((d, i) => <Cell key={d.label} fill={d.color ?? SERIES[i % SERIES.length]} />)}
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
        <CartesianGrid vertical={false} stroke="#EFEDE5" />
        <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
        <YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: '#F4F8F5' }} content={(p) => <ChartTooltip active={p.active} payload={p.payload as readonly TooltipEntry[] | undefined} label={p.label} />} />
        <Bar dataKey="value" name={name} fill="#145C43" radius={[6, 6, 0, 0]} maxBarSize={44} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Share of a whole, with the total in the middle and a legend with counts. */
export function DonutChart({ data, centerLabel, height = 220, emptyMessage }: { data: Datum[]; centerLabel: string; height?: number; emptyMessage?: string }) {
  const sum = total(data);
  if (sum === 0) return <ChartEmpty height={height} message={emptyMessage} />;
  const shown = data.filter((d) => d.value > 0);
  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row">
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
            <p className="tabular text-2xl font-bold text-forest-900">{formatNumber(sum)}</p>
            <p className="text-xs text-ink-subtle">{centerLabel}</p>
          </div>
        </div>
      </div>
      <ul className="w-full space-y-2 text-sm">
        {shown.map((d, i) => (
          <li key={d.label} className="flex items-center gap-2.5">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: d.color ?? SERIES[i % SERIES.length] }} />
            <span className="flex-1 truncate text-ink-muted">{d.label}</span>
            <span className="tabular font-semibold text-forest-900">{formatNumber(d.value)}</span>
            <span className="tabular w-11 text-right text-xs text-ink-subtle">{Math.round((d.value / sum) * 100)}%</span>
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
        <CartesianGrid horizontal={false} stroke="#EFEDE5" />
        <XAxis type="number" allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="name" width={170} tick={{ ...axis, fill: '#5B6660' }} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: '#F4F8F5' }} content={(p) => <ChartTooltip active={p.active} payload={p.payload as readonly TooltipEntry[] | undefined} label={p.label} />} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: '#5B6660', paddingTop: 8 }} />
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.label} stackId="a" fill={s.color} maxBarSize={22} radius={i === series.length - 1 ? [0, 6, 6, 0] : 0} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
