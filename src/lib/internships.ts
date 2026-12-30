/** Internship tracker: pure helpers for applications, pipeline views, analytics and reminders. */
import type { Application, AppStatus, DateKey, InternshipsState } from '../types';
import { addDays, diffDays, weekDates } from './date';
import { uid } from './id';

export const STATUS_ORDER: AppStatus[] = ['saved', 'applied', 'oa', 'interview', 'offer', 'rejected'];

export const STATUS_LABEL: Record<AppStatus, string> = {
  saved: 'Saved',
  applied: 'Applied',
  oa: 'Online Assessment',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
};

export type AppInput = Omit<Application, 'id' | 'history' | 'createdAt' | 'updatedAt' | 'order'>;

export function emptyApp(): AppInput {
  return {
    company: '',
    role: '',
    location: '',
    link: '',
    status: 'saved',
    appliedDate: null,
    deadline: null,
    contactName: '',
    contactEmail: '',
    notes: '',
    interviews: [],
    followUp: null,
  };
}

export function createApp(state: InternshipsState, input: AppInput, today: DateKey, now = Date.now()): InternshipsState {
  const appliedDate = input.appliedDate ?? (input.status !== 'saved' ? today : null);
  const app: Application = {
    ...input,
    appliedDate,
    id: uid('a'),
    history: [{ status: input.status, at: now }],
    createdAt: now,
    updatedAt: now,
    order: Math.min(0, ...state.apps.map((a) => a.order)) - 1,
  };
  return { ...state, apps: [app, ...state.apps] };
}

export function updateApp(state: InternshipsState, id: string, input: AppInput, today: DateKey, now = Date.now()): InternshipsState {
  return {
    ...state,
    apps: state.apps.map((a) => {
      if (a.id !== id) return a;
      const changed = a.status !== input.status;
      return {
        ...a,
        ...input,
        appliedDate: input.appliedDate ?? (changed && input.status !== 'saved' ? today : a.appliedDate),
        history: changed ? [...a.history, { status: input.status, at: now }] : a.history,
        updatedAt: now,
      };
    }),
  };
}

export function moveApp(state: InternshipsState, id: string, status: AppStatus, today: DateKey, now = Date.now(), beforeId?: string): InternshipsState {
  const app = state.apps.find((a) => a.id === id);
  if (!app) return state;
  let apps = state.apps.map((a) =>
    a.id === id && a.status !== status
      ? {
          ...a,
          status,
          appliedDate: a.appliedDate ?? (status !== 'saved' ? today : null),
          history: [...a.history, { status, at: now }],
          updatedAt: now,
        }
      : a,
  );
  // Reorder within the target column.
  const column = apps.filter((a) => a.status === status && a.id !== id).sort((a, b) => a.order - b.order);
  const idx = beforeId ? column.findIndex((a) => a.id === beforeId) : -1;
  const moved = apps.find((a) => a.id === id)!;
  column.splice(idx === -1 ? column.length : idx, 0, moved);
  const orders = new Map(column.map((a, i) => [a.id, i]));
  apps = apps.map((a) => (orders.has(a.id) ? { ...a, order: orders.get(a.id)! } : a));
  return { ...state, apps };
}

export function deleteApp(state: InternshipsState, id: string): InternshipsState {
  return { ...state, apps: state.apps.filter((a) => a.id !== id) };
}

export type SortKey = 'updated' | 'company' | 'deadline' | 'applied' | 'status';

export interface AppFilter {
  query: string;
  statuses: AppStatus[];
  sort: SortKey;
  dir: 'asc' | 'desc';
}

export function filterApps(apps: Application[], f: AppFilter): Application[] {
  const q = f.query.trim().toLowerCase();
  const list = apps.filter(
    (a) =>
      (f.statuses.length === 0 || f.statuses.includes(a.status)) &&
      (!q || [a.company, a.role, a.location, a.notes, a.contactName].some((s) => s.toLowerCase().includes(q))),
  );
  const cmpNull = (x: string | null, y: string | null) => (x === y ? 0 : x === null ? 1 : y === null ? -1 : x.localeCompare(y));
  const cmp: Record<SortKey, (a: Application, b: Application) => number> = {
    updated: (a, b) => a.updatedAt - b.updatedAt,
    company: (a, b) => a.company.localeCompare(b.company, undefined, { sensitivity: 'base' }),
    deadline: (a, b) => cmpNull(a.deadline, b.deadline),
    applied: (a, b) => cmpNull(a.appliedDate, b.appliedDate),
    status: (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status),
  };
  const sign = f.dir === 'asc' ? 1 : -1;
  // Null dates sort last in both directions.
  return [...list].sort((a, b) => {
    if (f.sort === 'deadline' || f.sort === 'applied') {
      const ka = f.sort === 'deadline' ? a.deadline : a.appliedDate;
      const kb = f.sort === 'deadline' ? b.deadline : b.appliedDate;
      if (ka === null || kb === null) return cmpNull(ka, kb);
    }
    return sign * cmp[f.sort](a, b) || a.company.localeCompare(b.company);
  });
}

export function statusCounts(apps: Application[]): Record<AppStatus, number> {
  const out = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0])) as Record<AppStatus, number>;
  for (const a of apps) out[a.status]++;
  return out;
}

/** Applications that reached each stage at some point (from their history). */
export function funnel(apps: Application[]): Record<AppStatus, number> {
  const out = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0])) as Record<AppStatus, number>;
  for (const a of apps) {
    const reached = new Set(a.history.map((h) => h.status).concat(a.status));
    for (const s of reached) out[s]++;
  }
  return out;
}

export function appliedInWeek(apps: Application[], today: DateKey, weekOffset = 0): number {
  const dates = new Set(weekDates(today, weekOffset));
  return apps.filter((a) => a.appliedDate && dates.has(a.appliedDate)).length;
}

export function responseRate(apps: Application[]): number | null {
  const applied = apps.filter((a) => a.status !== 'saved');
  if (!applied.length) return null;
  const responded = applied.filter((a) => a.history.some((h) => h.status === 'oa' || h.status === 'interview' || h.status === 'offer') || a.status === 'rejected');
  return responded.length / applied.length;
}

export interface UpcomingItem {
  key: string;
  appId: string;
  kind: 'interview' | 'deadline' | 'followup';
  date: DateKey;
  time: string | null;
  title: string;
  daysLeft: number;
}

export function upcomingItems(apps: Application[], today: DateKey, days = 14): UpcomingItem[] {
  const out: UpcomingItem[] = [];
  for (const a of apps) {
    if (a.status === 'rejected') continue;
    const name = a.role ? `${a.company} · ${a.role}` : a.company;
    for (const iv of a.interviews) {
      const d = diffDays(today, iv.date);
      if (d >= 0 && d <= days) out.push({ key: `i-${iv.id}`, appId: a.id, kind: 'interview', date: iv.date, time: iv.time, title: `${iv.round || 'Interview'}: ${name}`, daysLeft: d });
    }
    if (a.deadline && a.status === 'saved') {
      const d = diffDays(today, a.deadline);
      if (d >= -1 && d <= days) out.push({ key: `d-${a.id}`, appId: a.id, kind: 'deadline', date: a.deadline, time: null, title: `Apply: ${name}`, daysLeft: d });
    }
    if (a.followUp && a.status !== 'offer') {
      const d = diffDays(today, a.followUp);
      if (d <= days) out.push({ key: `f-${a.id}`, appId: a.id, kind: 'followup', date: a.followUp, time: null, title: `Follow up: ${name}`, daysLeft: d });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99'));
}

/** Weekly application counts for the last `n` weeks (oldest first). */
export function weeklyApplied(apps: Application[], today: DateKey, n = 8): { week: DateKey; count: number }[] {
  return Array.from({ length: n }, (_, i) => {
    const off = i - (n - 1);
    return { week: weekDates(today, off)[0], count: appliedInWeek(apps, today, off) };
  });
}

export function defaultFollowUp(today: DateKey): DateKey {
  return addDays(today, 7);
}
