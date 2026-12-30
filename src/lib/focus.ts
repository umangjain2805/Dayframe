/** Deep Work: pure helpers for focus blocking and scheduled sessions. */
import type { FocusSchedule, FocusSettings, PomodoroState, Stats } from '../types';
import { DEFAULT_DISTRACTING } from './domains';
import { toDateKey } from './date';

export const FOCUS_PRESETS = [25, 50, 90] as const;
export const MIN_FOCUS_MIN = 5;
export const MAX_FOCUS_MIN = 240;

export function defaultFocusSettings(): FocusSettings {
  return {
    blocklist: [...DEFAULT_DISTRACTING],
    allowlist: [],
    blockDuringPomodoro: false,
    defaultStrict: false,
    customMin: 45,
    dailyGoalMin: 120,
    schedules: [],
  };
}

/** Whether focus blocking is in force for this timer state. */
export function isFocusBlocking(state: PomodoroState, focus: FocusSettings): boolean {
  if (state.phase !== 'focus' || state.status === 'idle') return false;
  if (state.deep) return true; // a paused Deep Work session keeps sites blocked
  return focus.blockDuringPomodoro && state.status === 'running';
}

export interface ScheduleWindow {
  schedule: FocusSchedule;
  start: number;
  end: number;
  /** Unique per occurrence, e.g. "s123@2026-01-05". */
  key: string;
}

function occurrence(s: FocusSchedule, day: Date): ScheduleWindow | null {
  if (!s.enabled || !s.days.includes(day.getDay())) return null;
  const [h, m] = s.start.split(':').map(Number);
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
  return { schedule: s, start, end: start + s.durationMin * 60_000, key: `${s.id}@${toDateKey(day)}` };
}

/** The scheduled window containing `now` (windows may run past midnight). */
export function activeScheduleWindow(schedules: FocusSchedule[], now: number): ScheduleWindow | null {
  const today = new Date(now);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  let best: ScheduleWindow | null = null;
  for (const s of schedules)
    for (const day of [yesterday, today]) {
      const w = occurrence(s, day);
      if (w && w.start <= now && now < w.end && (!best || w.end > best.end)) best = w;
    }
  return best;
}

/** Start time of the next scheduled window after `now`, within a week. */
export function nextScheduleStart(schedules: FocusSchedule[], now: number): number | null {
  const base = new Date(now);
  let best: number | null = null;
  for (let i = 0; i <= 7; i++) {
    const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
    for (const s of schedules) {
      const w = occurrence(s, day);
      if (w && w.start > now && (best === null || w.start < best)) best = w.start;
    }
    if (best !== null) return best;
  }
  return best;
}

/** Focus minutes and session count for a local date, optionally only Deep Work sessions. */
export function focusOn(stats: Stats, date: string, deepOnly = false): { minutes: number; sessions: number } {
  let minutes = 0;
  let sessions = 0;
  for (const s of stats.focusSessions) {
    if (deepOnly && !s.deep) continue;
    if (toDateKey(new Date(s.completedAt)) !== date) continue;
    minutes += s.minutes;
    sessions++;
  }
  return { minutes, sessions };
}

export const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
