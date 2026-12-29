import { describe, expect, it } from 'vitest';
import type { RecurringTemplate, Stats, Task } from '../src/types';
import {
  addTask, carryForward, deleteTask, dismissCarryOver, materializeRecurring, moveTask, pendingCarryOver, progress,
  pruneOldTasks, reorderTasks, tasksForDate, toggleTask, updateTask, upcomingTasks,
} from '../src/lib/tasks';

const TODAY = '2026-12-29'; // Tuesday
const NOW = new Date(2026, 11, 29, 21, 41).getTime();
const emptyStats = (): Stats => ({ taskCompletions: {}, focusSessions: [] });

function make(title: string, dueDate = TODAY) {
  return addTask([], [], { title, priority: 'medium', dueDate, dueTime: null, recurrence: 'none' }, NOW);
}

function addMany(titles: string[], date = TODAY) {
  let tasks: Task[] = [];
  let templates: RecurringTemplate[] = [];
  for (const title of titles) {
    const r = addTask(tasks, templates, { title, priority: 'low', dueDate: date, dueTime: null, recurrence: 'none' }, NOW);
    tasks = r.tasks;
    templates = r.templates;
  }
  return { tasks, templates };
}

describe('task basics', () => {
  it('adds tasks with increasing order and trims titles', () => {
    const { tasks } = addMany(['  A ', 'B', 'C']);
    expect(tasks.map((t) => t.title)).toEqual(['A', 'B', 'C']);
    expect(tasks.map((t) => t.order)).toEqual([0, 1, 2]);
  });

  it('computes progress', () => {
    expect(progress([])).toEqual({ done: 0, total: 0, percent: 0 });
    const { tasks } = addMany(['a', 'b', 'c', 'd', 'e']);
    const done = tasks.map((t, i) => (i < 3 ? { ...t, completed: true } : t));
    expect(progress(done)).toEqual({ done: 3, total: 5, percent: 60 });
  });

  it('toggles completion and records it in stats, removing it when un-done', () => {
    const { tasks } = make('Read');
    const id = tasks[0].id;
    const r1 = toggleTask(tasks, emptyStats(), id, NOW, TODAY);
    expect(r1.tasks[0].completed).toBe(true);
    expect(r1.tasks[0].completedAt).toBe(NOW);
    expect(r1.stats.taskCompletions[TODAY]).toEqual([id]);
    const r2 = toggleTask(r1.tasks, r1.stats, id, NOW, TODAY);
    expect(r2.tasks[0].completed).toBe(false);
    expect(r2.stats.taskCompletions[TODAY]).toBeUndefined();
  });

  it('keeps completion history after a task is deleted', () => {
    const { tasks, templates } = make('Ship it');
    const r = toggleTask(tasks, emptyStats(), tasks[0].id, NOW, TODAY);
    const d = deleteTask(r.tasks, templates, tasks[0].id, false);
    expect(d.tasks).toHaveLength(0);
    expect(r.stats.taskCompletions[TODAY]).toHaveLength(1);
  });

  it('reorders tasks within a day by drag target', () => {
    const { tasks } = addMany(['A', 'B', 'C', 'D']);
    const [a, , , d] = tasks;
    const moved = reorderTasks(tasks, d.id, a.id);
    expect(tasksForDate(moved, TODAY).map((t) => t.title)).toEqual(['D', 'A', 'B', 'C']);
    const back = reorderTasks(moved, d.id, tasks[2].id); // drag D down onto C
    expect(tasksForDate(back, TODAY).map((t) => t.title)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('moves tasks up and down with keyboard nudges', () => {
    const { tasks } = addMany(['A', 'B', 'C']);
    const up = moveTask(tasks, tasks[2].id, -1);
    expect(tasksForDate(up, TODAY).map((t) => t.title)).toEqual(['A', 'C', 'B']);
    expect(moveTask(tasks, tasks[0].id, -1)).toBe(tasks);
  });
});

describe('recurring tasks', () => {
  it('creates a template and deterministic first occurrence', () => {
    const r = addTask([], [], { title: 'Standup', priority: 'high', dueDate: TODAY, dueTime: '09:00', recurrence: 'daily' }, NOW);
    expect(r.templates).toHaveLength(1);
    expect(r.task.templateId).toBe(r.templates[0].id);
    expect(r.task.id).toBe(`${r.templates[0].id}@${TODAY}`);
  });

  it('materializes daily occurrences once per day (idempotent)', () => {
    const r = addTask([], [], { title: 'Standup', priority: 'high', dueDate: TODAY, dueTime: '09:00', recurrence: 'daily' }, NOW);
    const tomorrow = '2026-12-30';
    const m1 = materializeRecurring(r.tasks, r.templates, tomorrow, NOW);
    expect(m1.changed).toBe(true);
    expect(tasksForDate(m1.tasks, tomorrow)).toHaveLength(1);
    expect(tasksForDate(m1.tasks, tomorrow)[0]).toMatchObject({ title: 'Standup', dueTime: '09:00', completed: false });
    const m2 = materializeRecurring(m1.tasks, m1.templates, tomorrow, NOW);
    expect(m2.changed).toBe(false);
    expect(m2.tasks).toHaveLength(2);
  });

  it('weekly templates only fire on the same weekday', () => {
    const r = addTask([], [], { title: 'Review', priority: 'low', dueDate: TODAY, dueTime: null, recurrence: 'weekly' }, NOW);
    expect(materializeRecurring(r.tasks, r.templates, '2026-12-30', NOW).changed).toBe(false);
    const nextTue = materializeRecurring(r.tasks, r.templates, '2027-01-05', NOW);
    expect(nextTue.changed).toBe(true);
    expect(tasksForDate(nextTue.tasks, '2027-01-05')).toHaveLength(1);
  });

  it('does not regenerate a deleted occurrence on the same day; stopping removes the template', () => {
    const r = addTask([], [], { title: 'Walk', priority: 'low', dueDate: TODAY, dueTime: null, recurrence: 'daily' }, NOW);
    const del = deleteTask(r.tasks, r.templates, r.task.id, false);
    expect(materializeRecurring(del.tasks, del.templates, TODAY, NOW).tasks).toHaveLength(0);
    const stop = deleteTask(r.tasks, r.templates, r.task.id, true);
    expect(stop.templates).toHaveLength(0);
  });

  it('editing recurrence to none removes the template; enabling creates one', () => {
    const r = addTask([], [], { title: 'Walk', priority: 'low', dueDate: TODAY, dueTime: null, recurrence: 'daily' }, NOW);
    const off = updateTask(r.tasks, r.templates, r.task.id, { title: 'Walk', priority: 'low', dueDate: TODAY, dueTime: null, recurrence: 'none' });
    expect(off.templates).toHaveLength(0);
    expect(off.tasks[0].templateId).toBeNull();
    const on = updateTask(off.tasks, off.templates, r.task.id, { title: 'Walk!', priority: 'high', dueDate: TODAY, dueTime: '07:00', recurrence: 'weekly' });
    expect(on.templates).toHaveLength(1);
    expect(on.templates[0]).toMatchObject({ title: 'Walk!', recurrence: 'weekly', dueTime: '07:00' });
    expect(on.tasks[0].templateId).toBe(on.templates[0].id);
  });
});

describe('carry forward', () => {
  it('finds unfinished past one-off tasks only', () => {
    const past = addMany(['old', 'done'], '2026-12-27').tasks;
    past[1] = { ...past[1], completed: true };
    const recurring = addTask([], [], { title: 'r', priority: 'low', dueDate: '2026-12-28', dueTime: null, recurrence: 'daily' }, NOW).tasks;
    const todayTasks = addMany(['today']).tasks;
    const all = [...past, ...recurring, ...todayTasks];
    expect(pendingCarryOver(all, TODAY).map((t) => t.title)).toEqual(['old']);
  });

  it('carries tasks to today and remembers the original date', () => {
    const { tasks } = addMany(['old'], '2026-12-27');
    const moved = carryForward(tasks, [tasks[0].id], TODAY);
    expect(moved[0]).toMatchObject({ dueDate: TODAY, carriedFrom: '2026-12-27' });
    expect(pendingCarryOver(moved, TODAY)).toHaveLength(0);
  });

  it('dismissed tasks are not offered again', () => {
    const { tasks } = addMany(['old'], '2026-12-27');
    expect(pendingCarryOver(dismissCarryOver(tasks, [tasks[0].id]), TODAY)).toHaveLength(0);
  });
});

describe('upcoming & pruning', () => {
  it('lists upcoming incomplete tasks within the window, sorted', () => {
    const a = addMany(['later'], '2027-01-03').tasks;
    const b = addMany(['soon'], '2026-12-30').tasks;
    const c = addMany(['far'], '2027-02-01').tasks;
    expect(upcomingTasks([...a, ...b, ...c], TODAY).map((t) => t.title)).toEqual(['soon', 'later']);
  });

  it('prunes old completed tasks but keeps unfinished ones', () => {
    const old = addMany(['old-done', 'old-open'], '2026-09-01').tasks;
    old[0] = { ...old[0], completed: true };
    expect(pruneOldTasks(old, TODAY).map((t) => t.title)).toEqual(['old-open']);
    const fresh = addMany(['x']).tasks;
    expect(pruneOldTasks(fresh, TODAY)).toBe(fresh);
  });
});
