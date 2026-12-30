/**
 * Daily activity aggregation for the heatmap, streaks and analytics. Everything is derived
 * from locally recorded data (task log, focus sessions, DSA log, project/learning
 * completions, habit check-ins); nothing is estimated or generated.
 */
import type { ActivityCategory, AppData, DateKey } from '../types';
import { addDays, diffDays, parseDateKey, toDateKey } from './date';

export interface DayActivity {
  tasks: number;
  /** Problems solved/revised + project tasks + learning topics completed. */
  coding: number;
  /** Completed focus sessions. */
  focus: number;
  focusMin: number;
  habits: number;
}

export type ActivitySource = Pick<AppData, 'stats' | 'dsa' | 'projects' | 'learning' | 'habits'>;

const empty = (): DayActivity => ({ tasks: 0, coding: 0, focus: 0, focusMin: 0, habits: 0 });

/** One pass over all sources, producing activity per local date. */
export function activityByDate(src: ActivitySource): Map<DateKey, DayActivity> {
  const map = new Map<DateKey, DayActivity>();
  const at = (d: DateKey) => {
    let e = map.get(d);
    if (!e) map.set(d, (e = empty()));
    return e;
  };
  for (const [d, ids] of Object.entries(src.stats.taskCompletions)) at(d).tasks += ids.length;
  for (const s of src.stats.focusSessions) {
    const e = at(toDateKey(new Date(s.completedAt)));
    e.focus++;
    e.focusMin += s.minutes;
  }
  for (const [d, ids] of Object.entries(src.dsa.log)) at(d).coding += ids.length;
  for (const p of src.projects.items) for (const t of p.tasks) if (t.done && t.doneDate) at(t.doneDate).coding++;
  for (const r of src.learning.roadmaps) for (const s of r.subjects) for (const t of s.topics) if (t.done && t.doneDate) at(t.doneDate).coding++;
  for (const h of src.habits) for (const d of Object.keys(h.completions)) at(d).habits++;
  return map;
}

export function scoreOf(a: DayActivity | undefined, cats: readonly ActivityCategory[]): number {
  if (!a) return 0;
  let s = 0;
  for (const c of cats) s += a[c];
  return s;
}

/** Intensity 0–4 relative to the busiest day in view (0 only when nothing was recorded). */
export function intensity(score: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (score <= 0 || max <= 0) return 0;
  return Math.max(1, Math.min(4, Math.ceil((score / max) * 4))) as 1 | 2 | 3 | 4;
}

export interface HeatCell {
  date: DateKey;
  score: number;
  level: 0 | 1 | 2 | 3 | 4;
  activity: DayActivity;
  future: boolean;
}

/**
 * Weeks (Mon–Sun columns) covering the last `weeks` weeks up to `today`.
 * Returns columns of 7 cells; future days in the current week are flagged.
 */
export function heatmapWeeks(map: Map<DateKey, DayActivity>, today: DateKey, weeks: number, cats: readonly ActivityCategory[]): HeatCell[][] {
  const todayDate = parseDateKey(today);
  const monday = addDays(today, -((todayDate.getDay() + 6) % 7));
  const start = addDays(monday, -7 * (weeks - 1));
  let max = 0;
  const cols: HeatCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: HeatCell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(start, w * 7 + d);
      const activity = map.get(date) ?? empty();
      const score = scoreOf(activity, cats);
      const future = diffDays(today, date) > 0;
      if (!future) max = Math.max(max, score);
      col.push({ date, score, level: 0, activity, future });
    }
    cols.push(col);
  }
  for (const col of cols) for (const c of col) c.level = c.future ? 0 : intensity(c.score, max);
  return cols;
}

export const CATEGORY_LABEL: Record<ActivityCategory, string> = {
  tasks: 'Tasks',
  coding: 'Coding',
  focus: 'Focus sessions',
  habits: 'Habits',
};
