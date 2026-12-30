import type { DateKey, Priority, Recurrence, RecurringTemplate, Stats, Task, TaskLink } from '../types';
import { addDays, diffDays, parseDateKey } from './date';
import { uid } from './id';

export const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

export interface TaskInput {
  title: string;
  priority: Priority;
  dueDate: DateKey;
  dueTime: string | null;
  recurrence: Recurrence;
  /** Task-to-Unlock requirement. */
  mandatory?: boolean;
  link?: TaskLink | null;
}

export function tasksForDate(tasks: Task[], date: DateKey): Task[] {
  return tasks.filter((t) => t.dueDate === date).sort((a, b) => a.order - b.order);
}

export function progress(tasks: Task[]): { done: number; total: number; percent: number } {
  const total = tasks.length;
  const done = tasks.filter((t) => t.completed).length;
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

function nextOrder(tasks: Task[], date: DateKey): number {
  return tasks.reduce((max, t) => (t.dueDate === date ? Math.max(max, t.order) : max), -1) + 1;
}

export function occurrenceId(templateId: string, date: DateKey): string {
  return `${templateId}@${date}`;
}

export function makeTemplate(input: TaskInput, id = uid('r')): RecurringTemplate | null {
  if (input.recurrence === 'none') return null;
  return {
    id,
    title: input.title,
    priority: input.priority,
    dueTime: input.dueTime,
    recurrence: input.recurrence,
    weekday: parseDateKey(input.dueDate).getDay(),
    startDate: input.dueDate,
    lastGenerated: input.dueDate,
    mandatory: !!input.mandatory,
  };
}

/** Creates a task (and a recurring template when requested). */
export function addTask(
  tasks: Task[],
  templates: RecurringTemplate[],
  input: TaskInput,
  now: number,
): { tasks: Task[]; templates: RecurringTemplate[]; task: Task } {
  const template = makeTemplate({ ...input, title: input.title.trim() });
  const task: Task = {
    id: template ? occurrenceId(template.id, input.dueDate) : uid('t'),
    title: input.title.trim(),
    priority: input.priority,
    dueDate: input.dueDate,
    dueTime: input.dueTime,
    completed: false,
    completedAt: null,
    order: nextOrder(tasks, input.dueDate),
    createdAt: now,
    templateId: template?.id ?? null,
    carriedFrom: null,
    carryDismissed: false,
    mandatory: !!input.mandatory,
    link: input.link ?? null,
  };
  return {
    tasks: [...tasks, task],
    templates: template ? [...templates, template] : templates,
    task,
  };
}

/**
 * Applies an edit to a task. Changes to title/priority/time/recurrence also update the
 * recurring template so future occurrences follow the edit.
 */
export function updateTask(
  tasks: Task[],
  templates: RecurringTemplate[],
  id: string,
  input: TaskInput,
): { tasks: Task[]; templates: RecurringTemplate[] } {
  const existing = tasks.find((t) => t.id === id);
  if (!existing) return { tasks, templates };
  let nextTemplates = templates;
  let templateId = existing.templateId;

  if (input.recurrence === 'none') {
    if (templateId) nextTemplates = templates.filter((t) => t.id !== templateId);
    templateId = null;
  } else if (templateId && templates.some((t) => t.id === templateId)) {
    nextTemplates = templates.map((t) =>
      t.id === templateId
        ? {
            ...t,
            title: input.title.trim(),
            priority: input.priority,
            dueTime: input.dueTime,
            recurrence: input.recurrence as 'daily' | 'weekly',
            weekday: parseDateKey(input.dueDate).getDay(),
            mandatory: input.mandatory ?? t.mandatory,
          }
        : t,
    );
  } else {
    const tpl = makeTemplate(input)!;
    nextTemplates = [...templates, tpl];
    templateId = tpl.id;
  }

  const moved = existing.dueDate !== input.dueDate;
  return {
    templates: nextTemplates,
    tasks: tasks.map((t) =>
      t.id === id
        ? {
            ...t,
            title: input.title.trim(),
            priority: input.priority,
            dueDate: input.dueDate,
            dueTime: input.dueTime,
            templateId,
            order: moved ? nextOrder(tasks, input.dueDate) : t.order,
            carryDismissed: moved ? false : t.carryDismissed,
            mandatory: input.mandatory ?? t.mandatory,
          }
        : t,
    ),
  };
}

export function deleteTask(
  tasks: Task[],
  templates: RecurringTemplate[],
  id: string,
  stopRepeating: boolean,
): { tasks: Task[]; templates: RecurringTemplate[] } {
  const task = tasks.find((t) => t.id === id);
  return {
    tasks: tasks.filter((t) => t.id !== id),
    templates: stopRepeating && task?.templateId ? templates.filter((t) => t.id !== task.templateId) : templates,
  };
}

/** Toggles completion and records the change in the analytics log. */
export function toggleTask(tasks: Task[], stats: Stats, id: string, now: number, today: DateKey): { tasks: Task[]; stats: Stats } {
  const task = tasks.find((t) => t.id === id);
  if (!task) return { tasks, stats };
  const completing = !task.completed;
  const log = { ...stats.taskCompletions };
  if (completing) {
    log[today] = Array.from(new Set([...(log[today] ?? []), id]));
  } else {
    for (const day of Object.keys(log)) {
      if (log[day].includes(id)) {
        const rest = log[day].filter((x) => x !== id);
        if (rest.length) log[day] = rest;
        else delete log[day];
      }
    }
  }
  return {
    tasks: tasks.map((t) => (t.id === id ? { ...t, completed: completing, completedAt: completing ? now : null } : t)),
    stats: { ...stats, taskCompletions: log },
  };
}

/** Moves task `dragId` to the position of `targetId` within the same date. */
export function reorderTasks(tasks: Task[], dragId: string, targetId: string): Task[] {
  const drag = tasks.find((t) => t.id === dragId);
  const target = tasks.find((t) => t.id === targetId);
  if (!drag || !target || drag.dueDate !== target.dueDate || dragId === targetId) return tasks;
  const day = tasksForDate(tasks, drag.dueDate).filter((t) => t.id !== dragId);
  const idx = day.findIndex((t) => t.id === targetId);
  const fromIdx = tasksForDate(tasks, drag.dueDate).findIndex((t) => t.id === dragId);
  const toIdx = tasksForDate(tasks, drag.dueDate).findIndex((t) => t.id === targetId);
  day.splice(fromIdx < toIdx ? idx + 1 : idx, 0, drag);
  const orders = new Map(day.map((t, i) => [t.id, i]));
  return tasks.map((t) => (orders.has(t.id) ? { ...t, order: orders.get(t.id)! } : t));
}

export function moveTask(tasks: Task[], id: string, direction: -1 | 1): Task[] {
  const task = tasks.find((t) => t.id === id);
  if (!task) return tasks;
  const day = tasksForDate(tasks, task.dueDate);
  const idx = day.findIndex((t) => t.id === id);
  const swap = day[idx + direction];
  if (!swap) return tasks;
  return reorderTasks(tasks, id, swap.id);
}

export function templateAppliesOn(tpl: RecurringTemplate, date: DateKey): boolean {
  if (diffDays(tpl.startDate, date) < 0) return false;
  if (tpl.recurrence === 'daily') return true;
  return parseDateKey(date).getDay() === tpl.weekday;
}

/** Generates today's occurrences for recurring templates. Idempotent. */
export function materializeRecurring(
  tasks: Task[],
  templates: RecurringTemplate[],
  today: DateKey,
  now: number,
): { tasks: Task[]; templates: RecurringTemplate[]; changed: boolean } {
  let changed = false;
  let nextTasks = tasks;
  const nextTemplates = templates.map((tpl) => {
    if (diffDays(tpl.lastGenerated, today) <= 0 || !templateAppliesOn(tpl, today)) return tpl;
    const id = occurrenceId(tpl.id, today);
    if (!nextTasks.some((t) => t.id === id)) {
      nextTasks = [
        ...nextTasks,
        {
          id,
          title: tpl.title,
          priority: tpl.priority,
          dueDate: today,
          dueTime: tpl.dueTime,
          completed: false,
          completedAt: null,
          order: nextOrder(nextTasks, today),
          createdAt: now,
          templateId: tpl.id,
          carriedFrom: null,
          carryDismissed: false,
          mandatory: tpl.mandatory,
          link: null,
        },
      ];
    }
    changed = true;
    return { ...tpl, lastGenerated: today };
  });
  return { tasks: nextTasks, templates: changed ? nextTemplates : templates, changed };
}

/** Unfinished one-off tasks from previous days that the user has not dismissed. */
export function pendingCarryOver(tasks: Task[], today: DateKey): Task[] {
  return tasks.filter((t) => !t.completed && !t.carryDismissed && !t.templateId && diffDays(t.dueDate, today) > 0);
}

export function carryForward(tasks: Task[], ids: string[], today: DateKey): Task[] {
  const set = new Set(ids);
  let order = nextOrder(tasks, today);
  return tasks.map((t) =>
    set.has(t.id) ? { ...t, carriedFrom: t.carriedFrom ?? t.dueDate, dueDate: today, order: order++ } : t,
  );
}

export function dismissCarryOver(tasks: Task[], ids: string[]): Task[] {
  const set = new Set(ids);
  return tasks.map((t) => (set.has(t.id) ? { ...t, carryDismissed: true } : t));
}

/** Upcoming incomplete tasks after today, within `days`. */
export function upcomingTasks(tasks: Task[], today: DateKey, days = 7): Task[] {
  const limit = addDays(today, days);
  return tasks
    .filter((t) => !t.completed && diffDays(today, t.dueDate) > 0 && diffDays(t.dueDate, limit) >= 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99'));
}

/** Drops completed tasks older than `keepDays`; analytics history lives in Stats. */
export function pruneOldTasks(tasks: Task[], today: DateKey, keepDays = 60): Task[] {
  const next = tasks.filter((t) => !(t.completed && diffDays(t.dueDate, today) > keepDays));
  return next.length === tasks.length ? tasks : next;
}
