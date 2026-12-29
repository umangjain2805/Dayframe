import { lazy, Suspense, useMemo } from 'react';
import { Modal } from '../../components/ui/Modal';
import { useStore } from '../../storage/store';
import { setUI, useUI } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { formatMinutes, lastNDays, seriesFor, sum, weekSeries } from '../../lib/analytics';
import { addDays, formatShortDate, weekDates } from '../../lib/date';
import { completionRate } from '../../lib/habits';
import { progress, tasksForDate } from '../../lib/tasks';

const BarSeries = lazy(() => import('./charts'));

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-line bg-elev/40 px-4 py-3">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-faint">{sub}</div>}
    </div>
  );
}

function pct(v: number | null) {
  return v === null ? '—' : `${Math.round(v * 100)}%`;
}

export function AnalyticsDialog() {
  const open = useUI((s) => s.analyticsOpen);
  return (
    <Modal open={open} onClose={() => setUI({ analyticsOpen: false })} title="Productivity analytics" width="max-w-4xl">
      {open && <AnalyticsBody />}
    </Modal>
  );
}

function AnalyticsBody() {
  const stats = useStore('stats');
  const tasks = useStore('tasks');
  const habits = useStore('habits');
  const { today } = useClock();

  const thisWeek = useMemo(() => weekSeries(stats, today), [stats, today]);
  const lastWeek = useMemo(() => weekSeries(stats, today, -1), [stats, today]);
  const last14 = useMemo(() => seriesFor(stats, lastNDays(today, 14)), [stats, today]);
  const weeks = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) => {
        const dates = weekDates(today, i - 7);
        const pts = seriesFor(stats, dates);
        return { key: dates[0], label: formatShortDate(dates[0]).split(', ')[1], value: sum(pts, 'tasks'), highlight: i === 7, tooltip: `Week of ${formatShortDate(dates[0])}` };
      }),
    [stats, today],
  );

  const todayProgress = progress(tasksForDate(tasks, today));
  const todayPoint = thisWeek.find((p) => p.date === today);
  const weekTasks = sum(thisWeek, 'tasks');
  const lastWeekTasks = sum(lastWeek, 'tasks');
  const weekFocus = sum(thisWeek, 'focus');
  const weekDays = weekDates(today);
  const habitWeek = completionRate(habits, weekDays, today);
  const last30 = Array.from({ length: 30 }, (_, i) => addDays(today, -i));
  const delta = weekTasks - lastWeekTasks;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="Today" value={`${todayProgress.done}/${todayProgress.total}`} sub={`${todayProgress.percent}% of tasks done`} />
        <Stat label="Tasks this week" value={String(weekTasks)} sub={`${delta >= 0 ? '+' : ''}${delta} vs last week`} />
        <Stat label="Focus today" value={formatMinutes(todayPoint?.focus ?? 0)} sub={`${todayPoint?.sessions ?? 0} sessions`} />
        <Stat label="Focus this week" value={formatMinutes(weekFocus)} sub={`${sum(thisWeek, 'sessions')} sessions`} />
        <Stat label="Habits this week" value={pct(habitWeek)} sub="completion rate" />
        <Stat label="Habits (30 days)" value={pct(completionRate(habits, last30, today))} sub="completion rate" />
      </div>

      <Suspense fallback={<div className="h-48 animate-pulse rounded-xl bg-elev/40" />}>
        <div className="grid gap-6 md:grid-cols-2">
          <section>
            <h3 className="mb-2 text-sm font-medium text-muted">Tasks completed · last 8 weeks</h3>
            <div className="h-48">
              <BarSeries data={weeks} unit="tasks" />
            </div>
          </section>
          <section>
            <h3 className="mb-2 text-sm font-medium text-muted">Focus minutes · last 14 days</h3>
            <div className="h-48">
              <BarSeries
                unit="min"
                data={last14.map((p) => ({ key: p.date, label: p.label.slice(0, 2), value: p.focus, highlight: p.date === today, tooltip: formatShortDate(p.date) }))}
              />
            </div>
          </section>
        </div>
      </Suspense>

      <section>
        <h3 className="mb-3 text-sm font-medium text-muted">Habit completion</h3>
        {habits.length === 0 ? (
          <p className="text-sm text-faint">No habits yet.</p>
        ) : (
          <ul className="space-y-2.5">
            {habits.map((h) => {
              const week = completionRate([h], weekDays, today);
              const month = completionRate([h], last30, today);
              return (
                <li key={h.id} className="grid grid-cols-[120px_1fr_88px] items-center gap-3 text-sm">
                  <span className="truncate">{h.name}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-elev">
                    <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round((month ?? 0) * 100)}%` }} />
                  </span>
                  <span className="text-right text-xs tabular-nums text-muted">
                    {pct(month)} <span className="text-faint">· wk {pct(week)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <p className="text-xs text-faint">All statistics are computed locally from your own activity. Nothing leaves this browser.</p>
    </div>
  );
}
