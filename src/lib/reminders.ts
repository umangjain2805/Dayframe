/**
 * Reminder planning (pure): which notifications are due right now for interviews,
 * follow-ups, application deadlines, project deadlines and DSA revisions. The service
 * worker calls this every minute and remembers what it already sent.
 */
import type { AppData, DateKey } from '../types';
import { addDays, parseDateKey } from './date';
import { dueRevisions } from './dsa';
import { upcomingDeadlines } from './projects';

export interface Reminder {
  id: string;
  /** Epoch ms when it becomes due. */
  at: number;
  title: string;
  message: string;
  /** Extension page to open on click. */
  path: string;
}

/** Morning reminders fire at this local hour (or as soon as the browser runs afterwards). */
export const MORNING_HOUR = 9;
/** Reminders older than this are dropped instead of being shown late. */
export const STALE_MS = 6 * 3_600_000;

function at(date: DateKey, hhmm: string | null, offsetMin = 0): number {
  const d = parseDateKey(date);
  const [h, m] = (hhmm ?? `${String(MORNING_HOUR).padStart(2, '0')}:00`).split(':').map(Number);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m - offsetMin).getTime();
}

export function planReminders(data: Pick<AppData, 'internships' | 'dsa' | 'projects'>, today: DateKey): Reminder[] {
  const out: Reminder[] = [];
  const days = [addDays(today, -1), today, addDays(today, 1)];
  for (const a of data.internships.apps) {
    if (a.status === 'rejected') continue;
    const name = a.role ? `${a.company} (${a.role})` : a.company;
    for (const iv of a.interviews) {
      if (!days.includes(iv.date)) continue;
      out.push({
        id: `iv-${iv.id}-${iv.date}-${iv.time ?? ''}`,
        at: iv.time ? at(iv.date, iv.time, 30) : at(iv.date, null),
        title: `${iv.round || 'Interview'} ${iv.time ? 'in 30 minutes' : 'today'}`,
        message: name,
        path: 'app.html#/internships',
      });
    }
    if (a.followUp && days.includes(a.followUp) && a.status !== 'offer')
      out.push({ id: `fu-${a.id}-${a.followUp}`, at: at(a.followUp, null), title: 'Follow up on your application', message: name, path: 'app.html#/internships' });
    if (a.deadline && a.status === 'saved') {
      const dayBefore = addDays(a.deadline, -1);
      if (days.includes(dayBefore))
        out.push({ id: `dl1-${a.id}-${a.deadline}`, at: at(dayBefore, null), title: 'Application deadline tomorrow', message: name, path: 'app.html#/internships' });
      if (days.includes(a.deadline))
        out.push({ id: `dl0-${a.id}-${a.deadline}`, at: at(a.deadline, null), title: 'Application deadline today', message: name, path: 'app.html#/internships' });
    }
  }
  for (const d of upcomingDeadlines(data.projects, today, 1)) {
    if (d.daysLeft < 0) continue;
    out.push({
      id: `pd-${d.key}-${d.date}`,
      at: at(d.daysLeft === 0 ? d.date : addDays(d.date, -1), null),
      title: d.daysLeft === 0 ? 'Project deadline today' : 'Project deadline tomorrow',
      message: d.kind === 'project' ? d.title : `${d.projectName}: ${d.title}`,
      path: 'app.html#/projects',
    });
  }
  const due = dueRevisions(data.dsa.problems, today);
  if (due.length)
    out.push({
      id: `rev-${today}`,
      at: at(today, null),
      title: `${due.length} problem${due.length > 1 ? 's' : ''} to revise today`,
      message: due.slice(0, 3).map((p) => p.title).join(', ') + (due.length > 3 ? '…' : ''),
      path: 'app.html#/dsa',
    });
  return out;
}

/** Reminders that should be shown now: due, not stale, not sent before. */
export function dueReminders(all: Reminder[], sent: ReadonlySet<string>, now: number): Reminder[] {
  return all.filter((r) => r.at <= now && now - r.at < STALE_MS && !sent.has(r.id));
}
