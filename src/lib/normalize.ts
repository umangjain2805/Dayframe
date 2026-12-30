/**
 * Defensive normalizers that coerce unknown data (from storage or imported JSON) into the
 * app's typed shapes, dropping invalid items and filling defaults.
 */
import type {
  AgendaEvent, AppData, DateKey, Habit, HabitIcon, Note, NotesState, PomodoroSettings, PomodoroState,
  Priority, QuickLink, RecurringTemplate, SearchEngineId, Settings, Stats, StoreKey, Task, ThemeMode, WidgetId,
} from '../types';
import { isHexColor } from './color';
import { isDateKey, isTimeString } from './date';
import { DEFAULT_POMODORO, defaultData, defaultSettings } from './defaults';
import { ALL_WIDGETS, normalizeLayout } from './layout';
import { normalizeLinkUrl } from './search';
import { normWellbeing } from './wellbeing';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const num = (v: unknown, d: number, min = -Infinity, max = Infinity): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
const oneOf = <T extends string>(v: unknown, opts: readonly T[], d: T): T => (opts.includes(v as T) ? (v as T) : d);
const time = (v: unknown): string | null => (isTimeString(v) ? v : null);

function list<T>(v: unknown, fn: (item: unknown) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  const ids = new Set<string>();
  for (const item of v) {
    const n = fn(item);
    if (!n) continue;
    const id = (n as { id?: unknown }).id;
    if (typeof id === 'string') {
      if (ids.has(id)) continue;
      ids.add(id);
    }
    out.push(n);
  }
  return out;
}

const PRIORITIES: Priority[] = ['high', 'medium', 'low'];
const HABIT_ICONS: HabitIcon[] = ['code', 'book', 'dumbbell', 'droplet', 'moon', 'brain', 'music', 'pen', 'heart', 'footprints', 'coffee', 'sun'];
const THEMES: ThemeMode[] = ['dark', 'light', 'system'];
const ENGINES: SearchEngineId[] = ['google', 'duckduckgo', 'bing', 'brave', 'ecosia', 'custom'];

export function normTask(v: unknown): Task | null {
  if (!isObj(v) || typeof v.id !== 'string' || !str(v.title).trim() || !isDateKey(v.dueDate)) return null;
  const completed = bool(v.completed, false);
  return {
    id: v.id,
    title: str(v.title).slice(0, 500),
    priority: oneOf(v.priority, PRIORITIES, 'medium'),
    dueDate: v.dueDate,
    dueTime: time(v.dueTime),
    completed,
    completedAt: completed ? num(v.completedAt, Date.now()) : null,
    order: num(v.order, 0),
    createdAt: num(v.createdAt, Date.now()),
    templateId: typeof v.templateId === 'string' ? v.templateId : null,
    carriedFrom: isDateKey(v.carriedFrom) ? v.carriedFrom : null,
    carryDismissed: bool(v.carryDismissed, false),
  };
}

export function normTemplate(v: unknown): RecurringTemplate | null {
  if (!isObj(v) || typeof v.id !== 'string' || !str(v.title).trim() || !isDateKey(v.startDate)) return null;
  return {
    id: v.id,
    title: str(v.title),
    priority: oneOf(v.priority, PRIORITIES, 'medium'),
    dueTime: time(v.dueTime),
    recurrence: oneOf(v.recurrence, ['daily', 'weekly'] as const, 'daily'),
    weekday: Math.round(num(v.weekday, 1, 0, 6)),
    startDate: v.startDate,
    lastGenerated: isDateKey(v.lastGenerated) ? v.lastGenerated : v.startDate,
  };
}

export function normHabit(v: unknown): Habit | null {
  if (!isObj(v) || typeof v.id !== 'string' || !str(v.name).trim()) return null;
  const completions: Record<DateKey, true> = {};
  if (isObj(v.completions)) for (const [k, val] of Object.entries(v.completions)) if (val === true && isDateKey(k)) completions[k] = true;
  return {
    id: v.id,
    name: str(v.name).slice(0, 60),
    icon: oneOf(v.icon, HABIT_ICONS, 'code'),
    createdAt: num(v.createdAt, Date.now()),
    order: num(v.order, 0),
    completions,
  };
}

export function normEvent(v: unknown): AgendaEvent | null {
  if (!isObj(v) || typeof v.id !== 'string' || !str(v.title).trim() || !isDateKey(v.date) || !isTimeString(v.start)) return null;
  return { id: v.id, title: str(v.title).slice(0, 200), date: v.date, start: v.start, end: time(v.end), createdAt: num(v.createdAt, Date.now()) };
}

export function normNote(v: unknown): Note | null {
  if (!isObj(v) || typeof v.id !== 'string') return null;
  return {
    id: v.id,
    title: str(v.title, 'Untitled').slice(0, 80) || 'Untitled',
    content: str(v.content),
    createdAt: num(v.createdAt, Date.now()),
    updatedAt: num(v.updatedAt, Date.now()),
  };
}

export function normNotes(v: unknown): NotesState {
  const items = isObj(v) ? list(v.items, normNote) : [];
  if (!items.length) return defaultData().notes;
  const activeId = isObj(v) && typeof v.activeId === 'string' && items.some((n) => n.id === v.activeId) ? v.activeId : items[0].id;
  return { items, activeId };
}

export function normLink(v: unknown): QuickLink | null {
  if (!isObj(v) || typeof v.id !== 'string') return null;
  const url = normalizeLinkUrl(str(v.url));
  if (!url) return null;
  return { id: v.id, title: str(v.title).trim().slice(0, 40) || new URL(url).hostname, url };
}

export function normStats(v: unknown): Stats {
  const taskCompletions: Record<DateKey, string[]> = {};
  if (isObj(v) && isObj(v.taskCompletions))
    for (const [k, ids] of Object.entries(v.taskCompletions))
      if (isDateKey(k) && Array.isArray(ids)) {
        const clean = ids.filter((x): x is string => typeof x === 'string');
        if (clean.length) taskCompletions[k] = Array.from(new Set(clean));
      }
  const focusSessions = isObj(v)
    ? list(v.focusSessions, (s) =>
        isObj(s) && typeof s.id === 'string' && typeof s.completedAt === 'number' && typeof s.minutes === 'number'
          ? { id: s.id, completedAt: s.completedAt, minutes: num(s.minutes, 0, 0, 600) }
          : null,
      )
    : [];
  return { taskCompletions, focusSessions };
}

export function normPomodoroSettings(v: unknown): PomodoroSettings {
  const o = isObj(v) ? v : {};
  const d = DEFAULT_POMODORO;
  return {
    focusMin: Math.round(num(o.focusMin, d.focusMin, 1, 180)),
    shortBreakMin: Math.round(num(o.shortBreakMin, d.shortBreakMin, 1, 60)),
    longBreakMin: Math.round(num(o.longBreakMin, d.longBreakMin, 1, 120)),
    longBreakInterval: Math.round(num(o.longBreakInterval, d.longBreakInterval, 1, 12)),
    autoStartBreaks: bool(o.autoStartBreaks, d.autoStartBreaks),
    autoStartFocus: bool(o.autoStartFocus, d.autoStartFocus),
    notifications: bool(o.notifications, d.notifications),
  };
}

export function normSettings(v: unknown): Settings {
  const d = defaultSettings();
  if (!isObj(v)) return d;
  const bg = isObj(v.background) ? v.background : {};
  const google = isObj(v.google) ? v.google : {};
  return {
    userName: str(v.userName, d.userName).slice(0, 40),
    theme: oneOf(v.theme, THEMES, d.theme),
    accent: isHexColor(v.accent) ? v.accent.toLowerCase() : d.accent,
    background: {
      type: oneOf(bg.type, ['none', 'preset', 'image'] as const, d.background.type),
      preset: str(bg.preset, d.background.preset),
      dim: num(bg.dim, d.background.dim, 0, 0.95),
    },
    hiddenWidgets: Array.isArray(v.hiddenWidgets)
      ? Array.from(new Set(v.hiddenWidgets.filter((w): w is WidgetId => ALL_WIDGETS.includes(w as WidgetId))))
      : [],
    layout: normalizeLayout(v.layout),
    searchEngine: oneOf(v.searchEngine, ENGINES, d.searchEngine),
    customSearchUrl: str(v.customSearchUrl),
    clock24h: bool(v.clock24h, d.clock24h),
    pomodoro: normPomodoroSettings(v.pomodoro),
    google: { clientId: str(google.clientId).trim(), connected: bool(google.connected, false) },
    wellbeing: normWellbeing(v.wellbeing),
  };
}

export function normPomodoroState(v: unknown, fallback: PomodoroState): PomodoroState {
  if (!isObj(v)) return fallback;
  const status = oneOf(v.status, ['idle', 'running', 'paused'] as const, 'idle');
  const durationMs = num(v.durationMs, fallback.durationMs, 1000);
  const endsAt = status === 'running' && typeof v.endsAt === 'number' ? v.endsAt : null;
  return {
    phase: oneOf(v.phase, ['focus', 'shortBreak', 'longBreak'] as const, 'focus'),
    status: status === 'running' && endsAt === null ? 'idle' : status,
    endsAt,
    remainingMs: num(v.remainingMs, durationMs, 0, durationMs),
    durationMs,
    cycleCount: Math.round(num(v.cycleCount, 0, 0, 100)),
    updatedAt: num(v.updatedAt, Date.now()),
  };
}

/** Normalizes the value of a single storage key. */
export function normalizeKey<K extends StoreKey>(key: K, value: unknown): AppData[K] {
  const d = defaultData();
  const out: { [P in StoreKey]: () => AppData[P] } = {
    settings: () => normSettings(value),
    tasks: () => list(value, normTask),
    templates: () => list(value, normTemplate),
    habits: () => (value === undefined ? d.habits : list(value, normHabit)),
    events: () => list(value, normEvent),
    notes: () => normNotes(value),
    links: () => (value === undefined ? d.links : list(value, normLink)),
    stats: () => normStats(value),
    pomodoro: () => normPomodoroState(value, d.pomodoro),
    bgImage: () => (typeof value === 'string' && value.startsWith('data:image/') ? value : null),
  };
  return out[key]();
}

export const STORE_KEYS: StoreKey[] = ['settings', 'tasks', 'templates', 'habits', 'events', 'notes', 'links', 'stats', 'pomodoro', 'bgImage'];
