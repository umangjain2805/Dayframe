import type { AppData, DateKey, Task, TaskLink } from '../../types';
import { getState, setKey, setMany } from '../../storage/store';
import { toast } from '../../storage/ui';
import {
  addTask, carryForward, deleteTask, dismissCarryOver, moveTask, reorderTasks, toggleTask, updateTask, type TaskInput,
} from '../../lib/tasks';
import { isMandatoryLocked } from '../../lib/unlock';
import { toDateKey } from '../../lib/date';
import { markRevised, setProblemStatus } from '../../lib/dsa';

const LOCK_MSG = 'Strict Task-to-Unlock: today’s mandatory tasks can be changed tomorrow.';

function locked(task: Task | undefined): boolean {
  return !!task && isMandatoryLocked(task, getState().settings, toDateKey(new Date()));
}

export function createTask(input: TaskInput) {
  const s = getState();
  const r = addTask(s.tasks, s.templates, input, Date.now());
  setMany({ tasks: r.tasks, templates: r.templates });
}

export function saveTask(id: string, input: TaskInput): boolean {
  const s = getState();
  const task = s.tasks.find((t) => t.id === id);
  if (locked(task) && (input.mandatory === false || input.dueDate !== task!.dueDate)) {
    toast(LOCK_MSG, 'error');
    return false;
  }
  setMany(updateTask(s.tasks, s.templates, id, input));
  return true;
}

export function removeTask(id: string, stopRepeating = false): boolean {
  const s = getState();
  if (locked(s.tasks.find((t) => t.id === id))) {
    toast(LOCK_MSG, 'error');
    return false;
  }
  setMany(deleteTask(s.tasks, s.templates, id, stopRepeating));
  return true;
}

export function setMandatory(id: string, mandatory: boolean) {
  const s = getState();
  const task = s.tasks.find((t) => t.id === id);
  if (!task) return;
  if (!mandatory && locked(task)) return toast(LOCK_MSG, 'error');
  setKey('tasks', (tasks) => tasks.map((t) => (t.id === id ? { ...t, mandatory } : t)));
}

/** Completing a task created from a tracker item also completes that item. */
function trackerPatch(s: AppData, link: TaskLink, today: DateKey): Partial<AppData> {
  if (link.kind === 'dsa') {
    const p = s.dsa.problems.find((x) => x.id === link.refId);
    if (!p) return {};
    const due = p.solvedDate && p.reviewOn && p.reviewOn <= today;
    return { dsa: due ? markRevised(s.dsa, p.id, today) : p.solvedDate ? s.dsa : setProblemStatus(s.dsa, p.id, 'solved', today) };
  }
  if (link.kind === 'project')
    return {
      projects: {
        items: s.projects.items.map((p) =>
          p.id !== link.refId ? p : { ...p, tasks: p.tasks.map((t) => (t.id === link.itemId && !t.done ? { ...t, done: true, doneDate: today } : t)) },
        ),
      },
    };
  return {
    learning: {
      roadmaps: s.learning.roadmaps.map((r) =>
        r.id !== link.refId
          ? r
          : { ...r, subjects: r.subjects.map((sub) => ({ ...sub, topics: sub.topics.map((t) => (t.id === link.itemId && !t.done ? { ...t, done: true, doneDate: today } : t)) })) },
      ),
    },
  };
}

export function toggleTaskDone(id: string, today: DateKey) {
  const s = getState();
  const task = s.tasks.find((t) => t.id === id);
  const patch: Partial<AppData> = toggleTask(s.tasks, s.stats, id, Date.now(), today);
  if (task && !task.completed && task.link) Object.assign(patch, trackerPatch(s, task.link, today));
  setMany(patch);
}

/** Adds a tracker item to today's task list (once). */
export function addLinkedTask(title: string, link: TaskLink, today: DateKey) {
  const s = getState();
  const exists = s.tasks.some((t) => t.dueDate === today && t.link?.refId === link.refId && t.link?.itemId === link.itemId && t.link?.kind === link.kind);
  if (exists) return toast('Already on today’s tasks.');
  createTask({ title, priority: 'medium', dueDate: today, dueTime: null, recurrence: 'none', link });
  toast('Added to today’s tasks.');
}

export function reorder(dragId: string, targetId: string) {
  setKey('tasks', (tasks) => reorderTasks(tasks, dragId, targetId));
}

export function nudge(id: string, dir: -1 | 1) {
  setKey('tasks', (tasks) => moveTask(tasks, id, dir));
}

export function carry(ids: string[], today: DateKey) {
  setKey('tasks', (tasks) => carryForward(tasks, ids, today));
}

export function dismissCarry(ids: string[]) {
  setKey('tasks', (tasks) => dismissCarryOver(tasks, ids));
}
