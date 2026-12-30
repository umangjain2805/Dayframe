import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { DateKey } from '../../types';
import { useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { useResolvedTheme } from '../../hooks/useTheme';
import { PageHeader, Panel } from '../../components/ui/kit';
import { Segmented } from '../../components/ui/controls';
import { addDays, diffDays, formatShortDate, isDateKey, parseDateKey, startOfWeek } from '../../lib/date';
import { activityByDate } from '../../lib/activity';
import { completionRate } from '../../lib/habits';
import { formatMinutes } from '../../lib/analytics';
import { byCategory, formatDuration } from '../../lib/screentime';
import { solvedOn } from '../../lib/dsa';
import { categoryColors } from '../../lib/theme';
import { useScreenTime, useShortsUsage } from '../wellbeing/useShortsUsage';
import { StackedBars, TrendArea } from '../charts/Charts';
import { useChartColors } from '../charts/useChartColors';

type Preset = '7' | '30' | '90' | 'custom';

interface DayRow {
  date: DateKey;
  tasks: number;
  focusMin: number;
  productive: number;
  distracting: number;
  neutral: number;
  shorts: number;
  reels: number;
  solved: number;
  applied: number;
  habitRate: number | null;
}

function range(from: DateKey, to: DateKey): DateKey[] {
  const n = Math.max(0, diffDays(from, to));
  return Array.from({ length: n + 1 }, (_, i) => addDays(from, i));
}

function Delta({ cur, prev, invert = false, format = (n: number) => String(Math.round(n)) }: { cur: number; prev: number; invert?: boolean; format?: (n: number) => string }) {
  if (prev === 0 && cur === 0) return <span className="text-faint">no change</span>;
  const d = cur - prev;
  const good = invert ? d < 0 : d > 0;
  const pct = prev ? Math.round((d / prev) * 100) : null;
  return (
    <span className={d === 0 ? 'text-faint' : good ? 'text-accent-ink' : 'text-high'}>
      {d > 0 ? '▲' : d < 0 ? '▼' : '='} {format(Math.abs(d))}
      {pct !== null && d !== 0 ? ` (${pct > 0 ? '+' : ''}${pct}%)` : ''} vs previous
    </span>
  );
}

export function AnalyticsPage() {
  const stats = useStore('stats');
  const dsa = useStore('dsa');
  const projects = useStore('projects');
  const learning = useStore('learning');
  const habits = useStore('habits');
  const internships = useStore('internships');
  const overrides = useStore('settings').screenTime.categories;
  const screen = useScreenTime();
  const shorts = useShortsUsage('youtube');
  const reels = useShortsUsage('instagram');
  const { today } = useClock();
  const colors = categoryColors(useResolvedTheme().light);
  const c = useChartColors();
  const [preset, setPreset] = useState<Preset>('30');
  const [custom, setCustom] = useState({ from: addDays(today, -13), to: today });

  const [from, to] = preset === 'custom' && isDateKey(custom.from) && isDateKey(custom.to) && custom.from <= custom.to ? [custom.from, custom.to] : [addDays(today, -(Number(preset === 'custom' ? 30 : preset) - 1)), today];
  const days = range(from, to);
  const len = days.length;
  const prevDays = range(addDays(from, -len), addDays(from, -1));

  const map = useMemo(() => activityByDate({ stats, dsa, projects, learning, habits }), [stats, dsa, projects, learning, habits]);
  const appliedByDay = useMemo(() => {
    const m = new Map<DateKey, number>();
    for (const a of internships.apps) if (a.appliedDate) m.set(a.appliedDate, (m.get(a.appliedDate) ?? 0) + 1);
    return m;
  }, [internships.apps]);

  const row = (d: DateKey): DayRow => {
    const a = map.get(d);
    const s = byCategory(screen.days[d] ?? {}, overrides);
    return {
      date: d,
      tasks: a?.tasks ?? 0,
      focusMin: a?.focusMin ?? 0,
      productive: s.productive,
      distracting: s.distracting,
      neutral: s.neutral,
      shorts: shorts.days[d]?.ids.length ?? 0,
      reels: reels.days[d]?.ids.length ?? 0,
      solved: solvedOn(dsa, d),
      applied: appliedByDay.get(d) ?? 0,
      habitRate: completionRate(habits, [d], today),
    };
  };
  const rows = days.map(row);
  const prev = prevDays.map(row);
  const sum = (rs: DayRow[], k: keyof Omit<DayRow, 'date' | 'habitRate'>) => rs.reduce((acc, r) => acc + r[k], 0);
  const habitAvg = (rs: DayRow[]) => completionRate(habits, rs.map((r) => r.date), today);

  // Weekly buckets for long ranges keep the charts readable.
  const weekly = len > 45;
  const buckets = useMemo(() => {
    if (!weekly) return rows.map((r) => ({ key: r.date, label: len > 14 ? String(parseDateKey(r.date).getDate()) : parseDateKey(r.date).toLocaleDateString('en-GB', { weekday: 'short' }), rows: [r] }));
    const m = new Map<DateKey, DayRow[]>();
    for (const r of rows) {
      const w = startOfWeek(r.date);
      m.set(w, [...(m.get(w) ?? []), r]);
    }
    return [...m].map(([w, rs]) => ({ key: w, label: formatShortDate(w).split(', ')[1], rows: rs }));
  }, [rows, weekly, len]);

  const chart = buckets.map((b) => ({
    label: b.label,
    tasks: sum(b.rows, 'tasks'),
    focus: sum(b.rows, 'focusMin'),
    productive: Math.round(sum(b.rows, 'productive') / 60_000),
    neutral: Math.round(sum(b.rows, 'neutral') / 60_000),
    distracting: Math.round(sum(b.rows, 'distracting') / 60_000),
    shorts: sum(b.rows, 'shorts'),
    reels: sum(b.rows, 'reels'),
    solved: sum(b.rows, 'solved'),
    applied: sum(b.rows, 'applied'),
    habits: Math.round((habitAvg(b.rows) ?? 0) * 100),
  }));

  const tiles = [
    { label: 'Tasks completed', cur: sum(rows, 'tasks'), prev: sum(prev, 'tasks'), fmt: (n: number) => String(n) },
    { label: 'Focus time', cur: sum(rows, 'focusMin'), prev: sum(prev, 'focusMin'), fmt: formatMinutes },
    { label: 'Productive browsing', cur: sum(rows, 'productive'), prev: sum(prev, 'productive'), fmt: formatDuration },
    { label: 'Distracting browsing', cur: sum(rows, 'distracting'), prev: sum(prev, 'distracting'), fmt: formatDuration, invert: true },
    { label: 'Shorts + Reels', cur: sum(rows, 'shorts') + sum(rows, 'reels'), prev: sum(prev, 'shorts') + sum(prev, 'reels'), fmt: (n: number) => String(n), invert: true },
    { label: 'Problems solved', cur: sum(rows, 'solved'), prev: sum(prev, 'solved'), fmt: (n: number) => String(n) },
    { label: 'Applications sent', cur: sum(rows, 'applied'), prev: sum(prev, 'applied'), fmt: (n: number) => String(n) },
    { label: 'Habit consistency', cur: Math.round((habitAvg(rows) ?? 0) * 100), prev: Math.round((habitAvg(prev) ?? 0) * 100), fmt: (n: number) => `${n}%` },
  ];

  const minFmt = (v: number) => (v >= 60 ? `${Math.round(v / 6) / 10}h` : `${v}m`);

  return (
    <>
      <PageHeader
        icon={<BarChart3 size={26} />}
        title="Analytics"
        subtitle={`${formatShortDate(from)} – ${formatShortDate(to)} · compared with the previous ${len} days. Computed locally from what you recorded.`}
        actions={
          <>
            <Segmented<Preset>
              label="Date range"
              value={preset}
              onChange={setPreset}
              options={[
                { value: '7', label: '7 days' },
                { value: '30', label: '30 days' },
                { value: '90', label: '90 days' },
                { value: 'custom', label: 'Custom' },
              ]}
            />
            {preset === 'custom' && (
              <span className="flex items-center gap-1.5">
                <input type="date" className="input h-9 w-[150px] text-sm" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="From" />
                <span className="text-muted">–</span>
                <input type="date" className="input h-9 w-[150px] text-sm" value={custom.to} max={today} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="To" />
              </span>
            )}
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="panel px-4 py-3">
            <div className="text-xs text-muted">{t.label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{t.fmt(t.cur)}</div>
            <div className="mt-0.5 text-xs">
              <Delta cur={t.cur} prev={t.prev} invert={t.invert} format={t.fmt} />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel title={`Tasks completed per ${weekly ? 'week' : 'day'}`}>
          <StackedBars data={chart} series={[{ key: 'tasks', label: 'Tasks', color: c.accent }]} height={220} />
        </Panel>
        <Panel title={`Focus minutes per ${weekly ? 'week' : 'day'}`}>
          <StackedBars data={chart} series={[{ key: 'focus', label: 'Focus', color: c.accent }]} format={minFmt} height={220} />
        </Panel>
        <Panel title="Website screen time by category">
          <StackedBars
            data={chart}
            format={minFmt}
            height={240}
            series={[
              { key: 'productive', label: 'Productive', color: colors.productive },
              { key: 'neutral', label: 'Neutral', color: colors.neutral },
              { key: 'distracting', label: 'Distracting', color: colors.distracting },
            ]}
          />
        </Panel>
        <Panel title="Short-form videos watched">
          <StackedBars
            data={chart}
            height={240}
            series={[
              { key: 'shorts', label: 'YouTube Shorts', color: colors.distracting },
              { key: 'reels', label: 'Instagram Reels', color: colors.neutral },
            ]}
          />
        </Panel>
        <Panel title="DSA problems solved">
          <StackedBars data={chart} series={[{ key: 'solved', label: 'Solved', color: c.accent }]} height={200} />
        </Panel>
        <Panel title="Internship applications sent">
          <StackedBars data={chart} series={[{ key: 'applied', label: 'Applied', color: c.accent }]} height={200} />
        </Panel>
        <Panel title="Habit consistency (% of habits done)" className="xl:col-span-2">
          <TrendArea data={chart} series={[{ key: 'habits', label: 'Habits done', color: c.accent }]} format={(v) => `${v}%`} height={200} />
        </Panel>
      </div>

      <Panel className="mt-5" title="Data table">
        <div className="max-h-[360px] overflow-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="sticky top-0 bg-card">
              <tr className="text-left text-xs uppercase tracking-wide text-faint">
                {['Day', 'Tasks', 'Focus', 'Productive', 'Distracting', 'Shorts', 'Reels', 'Solved', 'Applied', 'Habits'].map((h) => (
                  <th key={h} className="py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60 tabular-nums">
              {[...rows].reverse().map((r) => (
                <tr key={r.date}>
                  <td className="py-1.5">{formatShortDate(r.date)}</td>
                  <td>{r.tasks}</td>
                  <td>{formatMinutes(r.focusMin)}</td>
                  <td>{formatDuration(r.productive)}</td>
                  <td>{formatDuration(r.distracting)}</td>
                  <td>{r.shorts}</td>
                  <td>{r.reels}</td>
                  <td>{r.solved}</td>
                  <td>{r.applied}</td>
                  <td>{r.habitRate === null ? '—' : `${Math.round(r.habitRate * 100)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
