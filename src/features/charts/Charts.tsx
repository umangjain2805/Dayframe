/** Recharts wrappers styled with Dayframe tokens. Only imported by lazily loaded pages. */
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useChartColors } from './useChartColors';


function tooltipStyle(c: ReturnType<typeof useChartColors>) {
  return {
    contentStyle: { background: c.surface, border: `1px solid ${c.grid}`, borderRadius: 10, color: c.text, fontSize: 12 },
    labelStyle: { color: c.axis },
    itemStyle: { color: c.text },
    cursor: { fill: c.elev, opacity: 0.6 },
  };
}

export interface SeriesDef {
  key: string;
  label: string;
  color: string;
}

export function StackedBars({ data, series, xKey = 'label', format = (v: number) => String(v), height = 220 }: { data: Record<string, number | string>[]; series: SeriesDef[]; xKey?: string; format?: (v: number) => string; height?: number }) {
  const c = useChartColors();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: -12 }} barCategoryGap="20%">
        <CartesianGrid vertical={false} stroke={c.grid} strokeDasharray="3 4" />
        <XAxis dataKey={xKey} tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 11 }} interval="preserveStartEnd" minTickGap={4} />
        <YAxis tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 11 }} tickFormatter={(v: number) => format(v)} width={52} allowDecimals={false} />
        <Tooltip {...tooltipStyle(c)} formatter={(v: number, name) => [format(v), series.find((s) => s.key === name)?.label ?? name]} />
        {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12, color: c.axis }} formatter={(v) => series.find((s) => s.key === v)?.label ?? v} />}
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} stackId="a" fill={s.color} radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive={false} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TrendArea({ data, series, xKey = 'label', format = (v: number) => String(v), height = 220 }: { data: Record<string, number | string>[]; series: SeriesDef[]; xKey?: string; format?: (v: number) => string; height?: number }) {
  const c = useChartColors();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: -12 }}>
        <CartesianGrid vertical={false} stroke={c.grid} strokeDasharray="3 4" />
        <XAxis dataKey={xKey} tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 11 }} interval="preserveStartEnd" minTickGap={8} />
        <YAxis tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 11 }} tickFormatter={(v: number) => format(v)} width={52} allowDecimals={false} />
        <Tooltip {...tooltipStyle(c)} cursor={{ stroke: c.grid }} formatter={(v: number, name) => [format(v), series.find((s) => s.key === name)?.label ?? name]} />
        {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12, color: c.axis }} formatter={(v) => series.find((s) => s.key === v)?.label ?? v} />}
        {series.map((s) => (
          <Area key={s.key} type="monotone" dataKey={s.key} stroke={s.color} fill={s.color} fillOpacity={0.15} strokeWidth={2} isAnimationActive={false} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function Donut({ data, format = (v: number) => String(v), height = 200 }: { data: { name: string; value: number; color: string }[]; format?: (v: number) => string; height?: number }) {
  const c = useChartColors();
  const shown = data.filter((d) => d.value > 0);
  if (!shown.length) return <div className="flex items-center justify-center text-sm text-faint" style={{ height }}>No data</div>;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie data={shown} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="85%" paddingAngle={2} stroke="none" isAnimationActive={false}>
          {shown.map((d) => (
            <Cell key={d.name} fill={d.color} />
          ))}
        </Pie>
        <Tooltip {...tooltipStyle(c)} formatter={(v: number, name) => [format(v), name]} />
        <Legend wrapperStyle={{ fontSize: 12, color: c.axis }} />
      </PieChart>
    </ResponsiveContainer>
  );
}
