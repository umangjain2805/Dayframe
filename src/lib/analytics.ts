import type { DateKey, Stats } from '../types';
import { addDays, toDateKey, weekDates, weekdayShort } from './date';

export function tasksCompletedOn(stats: Stats, date: DateKey): number {
  return stats.taskCompletions[date]?.length ?? 0;
}

/** Focus minutes per date, keyed by the local date the session finished. */
export function focusMinutesByDate(stats: Stats): Map<DateKey, { minutes: number; sessions: number }> {
  const map = new Map<DateKey, { minutes: number; sessions: number }>();
  for (const s of stats.focusSessions) {
    const key = toDateKey(new Date(s.completedAt));
    const prev = map.get(key) ?? { minutes: 0, sessions: 0 };
    map.set(key, { minutes: prev.minutes + s.minutes, sessions: prev.sessions + 1 });
  }
  return map;
}

export interface DayPoint {
  date: DateKey;
  label: string;
  tasks: number;
  focus: number;
  sessions: number;
}

export function seriesFor(stats: Stats, dates: DateKey[]): DayPoint[] {
  const focus = focusMinutesByDate(stats);
  return dates.map((date) => ({
    date,
    label: weekdayShort(date),
    tasks: tasksCompletedOn(stats, date),
    focus: focus.get(date)?.minutes ?? 0,
    sessions: focus.get(date)?.sessions ?? 0,
  }));
}

export function weekSeries(stats: Stats, today: DateKey, weekOffset = 0): DayPoint[] {
  return seriesFor(stats, weekDates(today, weekOffset));
}

export function lastNDays(today: DateKey, n: number): DateKey[] {
  return Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)));
}

export function sum(points: DayPoint[], key: 'tasks' | 'focus' | 'sessions'): number {
  return points.reduce((acc, p) => acc + p[key], 0);
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** Nice y-axis max with even ticks, matching the 0/2/4/6/8 style. */
export function niceMax(values: number[], minMax = 8): number {
  const max = Math.max(0, ...values);
  if (max <= minMax) return minMax;
  const step = max <= 20 ? 4 : max <= 60 ? 10 : max <= 200 ? 30 : 60;
  return Math.ceil(max / step) * step;
}
