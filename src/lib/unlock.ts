/** Task-to-Unlock and site time-limit rules: defaults, strict-mode merge and evaluation. */
import type { DateKey, Habit, RecurringTemplate, Settings, SiteLimitRules, Stats, Task, UnlockRules } from '../types';
import { toDateKey } from './date';
import { isDone } from './habits';
import { effectiveBox } from './strict';
import { focusOn } from './focus';
import { occurrenceId, templateAppliesOn } from './tasks';

export const DEFAULT_UNLOCK_SITES = ['youtube.com', 'instagram.com', 'netflix.com', 'reddit.com', 'x.com', 'twitter.com'];

export function defaultUnlockRules(): UnlockRules {
  return { enabled: false, sites: [...DEFAULT_UNLOCK_SITES], requireMandatory: true, minTasks: 0, minFocusMin: 0 };
}

export function defaultLimitRules(): SiteLimitRules {
  return { enabled: false, sites: [] };
}

const union = (a: string[], b: string[]) => Array.from(new Set([...b, ...a]));

/** Strictest combination of two unlock rule sets (used by strict mode). */
export function tightenUnlock(cur: UnlockRules, want: UnlockRules): UnlockRules {
  if (!cur.enabled) return want;
  if (!want.enabled) return cur;
  return {
    enabled: true,
    sites: union(cur.sites, want.sites),
    requireMandatory: cur.requireMandatory || want.requireMandatory,
    minTasks: Math.max(cur.minTasks, want.minTasks),
    minFocusMin: Math.max(cur.minFocusMin, want.minFocusMin),
  };
}

/** Strictest combination of two site-limit rule sets: lowest minutes per domain, all domains. */
export function tightenLimits(cur: SiteLimitRules, want: SiteLimitRules): SiteLimitRules {
  if (!cur.enabled) return want;
  if (!want.enabled) return cur;
  const map = new Map<string, number>();
  for (const s of want.sites) map.set(s.domain, s.minutes);
  for (const s of cur.sites) map.set(s.domain, Math.min(s.minutes, map.get(s.domain) ?? Infinity));
  return { enabled: true, sites: [...map].map(([domain, minutes]) => ({ domain, minutes })) };
}

export interface Requirement {
  key: 'mandatory' | 'habits' | 'tasks' | 'focus';
  label: string;
  done: number;
  target: number;
  met: boolean;
}

export interface UnlockStatus {
  /** Rules are on and at least one site is listed. */
  active: boolean;
  unlocked: boolean;
  requirements: Requirement[];
  pendingTasks: Task[];
  mandatoryTasks: Task[];
  mandatoryHabits: Habit[];
}

function isMandatoryHabitToday(habit: Habit, today: DateKey): boolean {
  return habit.mandatory === true && toDateKey(new Date(habit.createdAt)) <= today;
}

export function isMandatoryHabitLocked(habit: Habit, settings: Settings, today: DateKey): boolean {
  const eff = effectiveBox(settings.unlock, today);
  return eff.strict && eff.value.enabled && isMandatoryHabitToday(habit, today) && !isDone(habit, today);
}

/**
 * Today's mandatory tasks. Mandatory recurring tasks whose occurrence for today hasn't been
 * created yet (no Dayframe page opened today) are included as virtual, pending tasks, so the
 * requirement can't be skipped by simply not opening the dashboard.
 */
export function mandatoryTasksFor(tasks: Task[], today: DateKey, templates: RecurringTemplate[] = []): Task[] {
  const real = tasks.filter((t) => t.mandatory && t.dueDate === today).sort((a, b) => a.order - b.order);
  const virtual: Task[] = templates
    .filter((tpl) => tpl.mandatory && templateAppliesOn(tpl, today) && !tasks.some((t) => t.id === occurrenceId(tpl.id, today)))
    .map((tpl, i) => ({
      id: occurrenceId(tpl.id, today),
      title: tpl.title,
      priority: tpl.priority,
      dueDate: today,
      dueTime: tpl.dueTime,
      completed: false,
      completedAt: null,
      order: 10_000 + i,
      createdAt: 0,
      templateId: tpl.id,
      carriedFrom: null,
      carryDismissed: false,
      mandatory: true,
      link: null,
    }));
  return [...real, ...virtual];
}

export function unlockStatus(rules: UnlockRules, tasks: Task[], stats: Stats, today: DateKey, templates: RecurringTemplate[] = [], habits: Habit[] = []): UnlockStatus {
  const mandatory = mandatoryTasksFor(tasks, today, templates);
  const pendingTasks = mandatory.filter((t) => !t.completed);
  const requirements: Requirement[] = [];
  const mandatoryHabits = habits.filter((habit) => isMandatoryHabitToday(habit, today)).sort((a, b) => a.order - b.order);
  if (rules.requireMandatory) {
    const done = mandatory.length - pendingTasks.length;
    requirements.push({ key: 'mandatory', label: 'Mandatory tasks', done, target: mandatory.length, met: pendingTasks.length === 0 });
  }
  if (rules.minTasks > 0) {
    const done = stats.taskCompletions[today]?.length ?? 0;
    requirements.push({ key: 'tasks', label: 'Tasks completed today', done, target: rules.minTasks, met: done >= rules.minTasks });
  }
  if (mandatoryHabits.length > 0) {
    const done = mandatoryHabits.filter((habit) => isDone(habit, today)).length;
    requirements.push({ key: 'habits', label: 'Mandatory habits', done, target: mandatoryHabits.length, met: done === mandatoryHabits.length });
  }
  if (rules.minFocusMin > 0) {
    const done = focusOn(stats, today).minutes;
    requirements.push({ key: 'focus', label: 'Focus minutes today', done, target: rules.minFocusMin, met: done >= rules.minFocusMin });
  }
  const active = rules.enabled && rules.sites.length > 0;
  return { active, unlocked: !active || requirements.every((r) => r.met), requirements, pendingTasks, mandatoryTasks: mandatory, mandatoryHabits };
}

/**
 * In strict Task-to-Unlock mode, today's open mandatory tasks are locked: they can't be
 * deleted, un-marked or moved to another day until tomorrow (that would weaken the rule).
 */
export function isMandatoryLocked(task: Task, settings: Settings, today: DateKey): boolean {
  const eff = effectiveBox(settings.unlock, today);
  return eff.strict && eff.value.enabled && task.mandatory && task.dueDate === today && !task.completed;
}
