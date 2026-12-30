/** Learning roadmaps and personal projects: pure progress helpers. */
import type { DateKey, LearningState, Project, ProjectsState, Roadmap, Subject } from '../types';
import { diffDays } from './date';

export function subjectProgress(s: Subject): { done: number; total: number; percent: number } {
  const total = s.topics.length;
  const done = s.topics.filter((t) => t.done).length;
  return { done, total, percent: total ? Math.round((done / total) * 100) : 0 };
}

export function roadmapProgress(r: Roadmap): { done: number; total: number; percent: number; milestones: number; milestonesDone: number } {
  let done = 0;
  let total = 0;
  let milestones = 0;
  let milestonesDone = 0;
  for (const s of r.subjects)
    for (const t of s.topics) {
      total++;
      if (t.done) done++;
      if (t.milestone) {
        milestones++;
        if (t.done) milestonesDone++;
      }
    }
  return { done, total, percent: total ? Math.round((done / total) * 100) : 0, milestones, milestonesDone };
}

export function topicsDoneOn(state: LearningState, date: DateKey): number {
  let n = 0;
  for (const r of state.roadmaps) for (const s of r.subjects) for (const t of s.topics) if (t.done && t.doneDate === date) n++;
  return n;
}

export function projectProgress(p: Project): { done: number; total: number; percent: number } {
  const total = p.tasks.length + p.milestones.length;
  const done = p.tasks.filter((t) => t.done).length + p.milestones.filter((m) => m.done).length;
  return { done, total, percent: total ? Math.round((done / total) * 100) : p.status === 'done' ? 100 : 0 };
}

export function projectTasksDoneOn(state: ProjectsState, date: DateKey): number {
  let n = 0;
  for (const p of state.items) for (const t of p.tasks) if (t.done && t.doneDate === date) n++;
  return n;
}

export interface Deadline {
  key: string;
  projectId: string;
  projectName: string;
  title: string;
  date: DateKey;
  daysLeft: number;
  kind: 'project' | 'milestone' | 'task';
}

/** Open deadlines (project, milestone, task) from `today` within `days`, soonest first; overdue included. */
export function upcomingDeadlines(state: ProjectsState, today: DateKey, days = 14): Deadline[] {
  const out: Deadline[] = [];
  for (const p of state.items) {
    if (p.status === 'done') continue;
    const push = (key: string, title: string, date: DateKey | null, kind: Deadline['kind']) => {
      if (!date) return;
      const daysLeft = diffDays(today, date);
      if (daysLeft <= days) out.push({ key, projectId: p.id, projectName: p.name, title, date, daysLeft, kind });
    };
    push(`p-${p.id}`, p.name, p.deadline, 'project');
    for (const m of p.milestones) if (!m.done) push(`m-${m.id}`, m.title, m.due, 'milestone');
    for (const t of p.tasks) if (!t.done) push(`t-${t.id}`, t.title, t.due, 'task');
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export const PROJECT_STATUS_LABEL: Record<Project['status'], string> = {
  planning: 'Planning',
  active: 'Active',
  paused: 'Paused',
  done: 'Shipped',
};
