/** Recharts-based charts. Lazy-loaded so the dashboard paints before the chart library loads. */
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useStore } from '../../storage/store';
import { useResolvedTheme } from '../../hooks/useTheme';
import { chartColors } from '../../lib/theme';
import { niceMax } from '../../lib/analytics';

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  highlight?: boolean;
  tooltip?: string;
}

interface Props {
  data: BarDatum[];
  unit: string;
  height?: number | `${number}%`;
  barSize?: number;
  yTicks?: boolean;
}

export default function BarSeries({ data, unit, height = '100%', barSize, yTicks = true }: Props) {
  const accent = useStore('settings').accent;
  const c = chartColors(useResolvedTheme(), accent);
  const max = niceMax(data.map((d) => d.value), unit === 'min' ? 60 : 8);
  const step = max / 4;
  const ticks = [0, step, step * 2, step * 3, max];

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: -18 }} barCategoryGap="22%">
        <CartesianGrid vertical={false} stroke={c.grid} strokeDasharray="3 4" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: c.axis, fontSize: 13 }} interval={0} dy={4} />
        <YAxis
          hide={!yTicks}
          domain={[0, max]}
          ticks={ticks}
          tickLine={false}
          axisLine={false}
          tick={{ fill: c.axis, fontSize: 12 }}
          allowDecimals={false}
          interval={0}
          width={44}
        />
        <Tooltip
          cursor={{ fill: c.elev, opacity: 0.6 }}
          contentStyle={{ background: c.surface, border: `1px solid ${c.grid}`, borderRadius: 10, color: c.text, fontSize: 13 }}
          labelStyle={{ color: c.axis }}
          itemStyle={{ color: c.text }}
          formatter={(v: number) => [`${v} ${unit === 'min' ? 'min' : v === 1 ? 'task' : 'tasks'}`, unit === 'min' ? 'Focus' : 'Completed']}
          labelFormatter={(_, p) => (p?.[0]?.payload as BarDatum | undefined)?.tooltip ?? ''}
        />
        <Bar dataKey="value" radius={[4, 4, 0, 0]} barSize={barSize} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.key} fill={c.accent} fillOpacity={d.highlight ? 1 : 0.82} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
