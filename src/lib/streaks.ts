/**
 * Streaks, personal records and achievements, all computed from recorded activity.
 * A streak counts consecutive active days ending today, or ending yesterday when today has
 * no activity yet (so a streak isn't "lost" first thing in the morning).
 */
import type { AppData, DateKey } from '../types';
import { activityByDate, type DayActivity } from './activity';
import { addDays, diffDays, startOfWeek } from './date';
import { solvedInWeek, totalSolved } from './dsa';
import { appliedInWeek } from './internships';
import { roadmapProgress } from './projects';

export interface Streak {
  current: number;
  longest: number;
  activeToday: boolean;
}

export function streakFrom(active: Set<DateKey>, today: DateKey): Streak {
  const activeToday = active.has(today);
  let current = 0;
  let day = activeToday ? today : addDays(today, -1);
  while (active.has(day)) {
    current++;
    day = addDays(day, -1);
  }
  let longest = 0;
  let run = 0;
  let prev: DateKey | null = null;
  for (const d of [...active].filter((x) => x <= today).sort()) {
    run = prev && diffDays(prev, d) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  return { current, longest: Math.max(longest, current), activeToday };
}

export type StreakKind = 'tasks' | 'coding' | 'habits' | 'focus';

export const STREAK_LABEL: Record<StreakKind, string> = {
  tasks: 'Task streak',
  coding: 'Coding streak',
  habits: 'Habit streak',
  focus: 'Deep work streak',
};

export const STREAK_HINT: Record<StreakKind, string> = {
  tasks: 'Days with at least one task completed',
  coding: 'Days with a problem solved or revised, a project task or a roadmap topic done',
  habits: 'Days with at least one habit checked',
  focus: 'Days with at least one completed focus session',
};

export function activeDays(map: Map<DateKey, DayActivity>, kind: StreakKind): Set<DateKey> {
  const out = new Set<DateKey>();
  for (const [d, a] of map) if (a[kind] > 0) out.add(d);
  return out;
}

export function allStreaks(map: Map<DateKey, DayActivity>, today: DateKey): Record<StreakKind, Streak> {
  return {
    tasks: streakFrom(activeDays(map, 'tasks'), today),
    coding: streakFrom(activeDays(map, 'coding'), today),
    habits: streakFrom(activeDays(map, 'habits'), today),
    focus: streakFrom(activeDays(map, 'focus'), today),
  };
}

/** Consecutive completed weeks (ending last week, or this week if already met). */
export function weeklyGoalStreak(met: (weekOffset: number) => boolean): number {
  let n = met(0) ? 1 : 0;
  for (let w = -1; w > -104 && met(w); w--) n++;
  return n;
}

export interface Records {
  mostTasksDay: { value: number; date: DateKey | null };
  mostFocusDay: { value: number; date: DateKey | null };
  mostCodingDay: { value: number; date: DateKey | null };
  bestTaskWeek: { value: number; week: DateKey | null };
}

export function personalRecords(map: Map<DateKey, DayActivity>): Records {
  const r: Records = {
    mostTasksDay: { value: 0, date: null },
    mostFocusDay: { value: 0, date: null },
    mostCodingDay: { value: 0, date: null },
    bestTaskWeek: { value: 0, week: null },
  };
  const weeks = new Map<DateKey, number>();
  for (const [d, a] of map) {
    if (a.tasks > r.mostTasksDay.value) r.mostTasksDay = { value: a.tasks, date: d };
    if (a.focusMin > r.mostFocusDay.value) r.mostFocusDay = { value: a.focusMin, date: d };
    if (a.coding > r.mostCodingDay.value) r.mostCodingDay = { value: a.coding, date: d };
    const w = startOfWeek(d);
    weeks.set(w, (weeks.get(w) ?? 0) + a.tasks);
  }
  for (const [w, v] of weeks) if (v > r.bestTaskWeek.value) r.bestTaskWeek = { value: v, week: w };
  return r;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  group: 'Tasks' | 'Focus' | 'Coding' | 'Habits' | 'Career';
}

export interface AchievementContext {
  data: Pick<AppData, 'stats' | 'dsa' | 'projects' | 'learning' | 'habits' | 'internships'>;
  streaks: Record<StreakKind, Streak>;
  today: DateKey;
}

interface Def extends Achievement {
  check(c: AchievementContext): boolean;
}

const totalTasks = (c: AchievementContext) => Object.values(c.data.stats.taskCompletions).reduce((a, ids) => a + ids.length, 0);
const focusMinutes = (c: AchievementContext) => c.data.stats.focusSessions.reduce((a, s) => a + s.minutes, 0);
const deepSessions = (c: AchievementContext) => c.data.stats.focusSessions.filter((s) => s.deep).length;
const apps = (c: AchievementContext) => c.data.internships.apps;

const DEFS: Def[] = [
  { id: 'tasks-1', group: 'Tasks', title: 'First step', description: 'Complete your first task', check: (c) => totalTasks(c) >= 1 },
  { id: 'tasks-100', group: 'Tasks', title: 'Centurion', description: 'Complete 100 tasks', check: (c) => totalTasks(c) >= 100 },
  { id: 'tasks-500', group: 'Tasks', title: 'Relentless', description: 'Complete 500 tasks', check: (c) => totalTasks(c) >= 500 },
  { id: 'task-streak-7', group: 'Tasks', title: 'Week of momentum', description: 'Complete tasks 7 days in a row', check: (c) => c.streaks.tasks.longest >= 7 },
  { id: 'task-streak-30', group: 'Tasks', title: 'Unbroken month', description: 'Complete tasks 30 days in a row', check: (c) => c.streaks.tasks.longest >= 30 },
  { id: 'focus-first-deep', group: 'Focus', title: 'Into the zone', description: 'Finish a Deep Work session', check: (c) => deepSessions(c) >= 1 },
  { id: 'focus-10h', group: 'Focus', title: 'Ten focused hours', description: 'Accumulate 10 hours of focus', check: (c) => focusMinutes(c) >= 600 },
  { id: 'focus-100h', group: 'Focus', title: 'Deep worker', description: 'Accumulate 100 hours of focus', check: (c) => focusMinutes(c) >= 6000 },
  { id: 'focus-streak-7', group: 'Focus', title: 'Focused week', description: 'Focus 7 days in a row', check: (c) => c.streaks.focus.longest >= 7 },
  { id: 'dsa-1', group: 'Coding', title: 'Hello, algorithms', description: 'Solve your first tracked problem', check: (c) => totalSolved(c.data.dsa.problems) >= 1 },
  { id: 'dsa-50', group: 'Coding', title: 'Fifty solved', description: 'Solve 50 problems', check: (c) => totalSolved(c.data.dsa.problems) >= 50 },
  { id: 'dsa-150', group: 'Coding', title: 'Interview ready', description: 'Solve 150 problems', check: (c) => totalSolved(c.data.dsa.problems) >= 150 },
  { id: 'dsa-hard-10', group: 'Coding', title: 'Hard mode', description: 'Solve 10 hard problems', check: (c) => c.data.dsa.problems.filter((p) => p.difficulty === 'hard' && p.solvedDate).length >= 10 },
  { id: 'dsa-week-goal', group: 'Coding', title: 'Goal keeper', description: 'Meet your weekly DSA goal', check: (c) => c.data.dsa.weeklyGoal > 0 && [0, -1, -2, -3].some((w) => solvedInWeek(c.data.dsa, c.today, w) >= c.data.dsa.weeklyGoal) },
  { id: 'coding-streak-7', group: 'Coding', title: 'Daily coder', description: 'Code 7 days in a row', check: (c) => c.streaks.coding.longest >= 7 },
  { id: 'coding-streak-30', group: 'Coding', title: 'Coding habit', description: 'Code 30 days in a row', check: (c) => c.streaks.coding.longest >= 30 },
  { id: 'roadmap-done', group: 'Coding', title: 'Roadmap complete', description: 'Finish every topic in a roadmap', check: (c) => c.data.learning.roadmaps.some((r) => { const p = roadmapProgress(r); return p.total > 0 && p.done === p.total; }) },
  { id: 'project-shipped', group: 'Coding', title: 'Shipped it', description: 'Mark a project as shipped', check: (c) => c.data.projects.items.some((p) => p.status === 'done') },
  { id: 'habit-streak-7', group: 'Habits', title: 'Consistency', description: 'Check a habit 7 days in a row', check: (c) => c.streaks.habits.longest >= 7 },
  { id: 'habit-streak-30', group: 'Habits', title: 'Second nature', description: 'Check a habit 30 days in a row', check: (c) => c.streaks.habits.longest >= 30 },
  { id: 'career-first-app', group: 'Career', title: 'Put yourself out there', description: 'Apply to your first internship', check: (c) => apps(c).some((a) => a.status !== 'saved') },
  { id: 'career-25-apps', group: 'Career', title: 'Persistent', description: 'Apply to 25 internships', check: (c) => apps(c).filter((a) => a.status !== 'saved').length >= 25 },
  { id: 'career-interview', group: 'Career', title: 'Foot in the door', description: 'Reach an interview stage', check: (c) => apps(c).some((a) => a.history.some((h) => h.status === 'interview')) },
  { id: 'career-offer', group: 'Career', title: 'Offer received', description: 'Get an internship offer', check: (c) => apps(c).some((a) => a.status === 'offer') },
  { id: 'career-week-goal', group: 'Career', title: 'On target', description: 'Meet your weekly application goal', check: (c) => c.data.internships.weeklyGoal > 0 && [0, -1, -2, -3].some((w) => appliedInWeek(apps(c), c.today, w) >= c.data.internships.weeklyGoal) },
];

export const ACHIEVEMENTS: Achievement[] = DEFS.map(({ id, title, description, group }) => ({ id, title, description, group }));

export function reachedAchievements(c: AchievementContext): string[] {
  return DEFS.filter((d) => {
    try {
      return d.check(c);
    } catch {
      return false;
    }
  }).map((d) => d.id);
}

export function buildContext(data: AchievementContext['data'], today: DateKey): AchievementContext {
  return { data, streaks: allStreaks(activityByDate(data), today), today };
}

/** Marker stored once the existing history has been scanned (so old milestones aren't celebrated). */
export const ACH_INIT = '__init';
