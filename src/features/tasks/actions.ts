import type { DateKey } from '../../types';
import { getState, setKey, setMany } from '../../storage/store';
import {
  addTask, carryForward, deleteTask, dismissCarryOver, moveTask, reorderTasks, toggleTask, updateTask, type TaskInput,
} from '../../lib/tasks';

export function createTask(input: TaskInput) {
  const s = getState();
  const r = addTask(s.tasks, s.templates, input, Date.now());
  setMany({ tasks: r.tasks, templates: r.templates });
}

export function saveTask(id: string, input: TaskInput) {
  const s = getState();
  setMany(updateTask(s.tasks, s.templates, id, input));
}

export function removeTask(id: string, stopRepeating = false) {
  const s = getState();
  setMany(deleteTask(s.tasks, s.templates, id, stopRepeating));
}

export function toggleTaskDone(id: string, today: DateKey) {
  const s = getState();
  setMany(toggleTask(s.tasks, s.stats, id, Date.now(), today));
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
