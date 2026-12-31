/**
 * Defensive normalizers that coerce unknown data (from storage or imported JSON) into the
 * app's typed shapes, dropping invalid items and filling defaults. Every load passes
 * through here, so corrupted or partial storage can never crash the UI.
 */
import type {
  AchievementsState, ActivityCategory, AgendaEvent, AppData, Application, Appearance, AppStatus, DateKey, Difficulty, DsaState,
  FocusSchedule, FocusSession, FocusSettings, Habit, HabitIcon, InternshipsState, Interview, NoteKind, SpeakingDimension, SpeakingNote, SpeakingScores, SpeakingSession, SpeakingState, LearningState, Milestone, Note,
  NotesState, PomodoroSettings, PomodoroState, Priority, Problem, ProblemStatus, Project, ProjectStatus, ProjectsState,
  ProjectTask, QuickLink, RecurringTemplate, Resource, Roadmap, ScreenTimeSettings, SearchEngineId, Settings, SiteCategory,
  SiteLimitRules, Stats, StoreKey, StrictBox, Subject, Task, TaskLink, TempAllow, ThemeMode, Topic, UnlockRules, WidgetId,
} from '../types';
import { isHexColor } from './color';
import { isDateKey, isTimeString, toDateKey } from './date';
import { DEFAULT_POMODORO, defaultAppearance, defaultData, defaultScreenTime, defaultSettings } from './defaults';
import { ALL_WIDGETS, DEFAULT_HIDDEN, gridFromLegacy, normalizeGrid } from './grid';
import { normalizeLayout } from './layout';
import { normalizeLinkUrl } from './search';
import { normWellbeing } from './wellbeing';
import { defaultFocusSettings, MAX_FOCUS_MIN, MIN_FOCUS_MIN } from './focus';
import { normalizeDomain, uniqueDomains } from './domains';
import { defaultLimitRules, defaultUnlockRules } from './unlock';

type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, d = '', max = 2000): string => (typeof v === 'string' ? v.slice(0, max) : d);
const num = (v: unknown, d: number, min = -Infinity, max = Infinity): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;
const int = (v: unknown, d: number, min = -Infinity, max = Infinity) => Math.round(num(v, d, min, max));
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
const oneOf = <T extends string>(v: unknown, opts: readonly T[], d: T): T => (opts.includes(v as T) ? (v as T) : d);
const time = (v: unknown): string | null => (isTimeString(v) ? v : null);
const date = (v: unknown): DateKey | null => (isDateKey(v) ? v : null);
const id = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length < 200;

/** Only http(s) links are kept, so user data can never inject javascript: URLs. */
export function safeUrl(v: unknown): string {
  if (typeof v !== 'string' || !v.trim()) return '';
  return normalizeLinkUrl(v.trim()) ?? '';
}

export function list<T>(v: unknown, fn: (item: unknown) => T | null, max = 5000): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  const ids = new Set<string>();
  for (const item of v) {
    if (out.length >= max) break;
    const n = fn(item);
    if (!n) continue;
    const nid = (n as { id?: unknown }).id;
    if (typeof nid === 'string') {
      if (ids.has(nid)) continue;
      ids.add(nid);
    }
    out.push(n);
  }
  return out;
}

const PRIORITIES: Priority[] = ['high', 'medium', 'low'];
const HABIT_ICONS: HabitIcon[] = ['code', 'book', 'dumbbell', 'droplet', 'moon', 'brain', 'music', 'pen', 'heart', 'footprints', 'coffee', 'sun'];
const THEMES: ThemeMode[] = ['dark', 'light', 'amoled', 'system', 'custom'];
const ENGINES: SearchEngineId[] = ['google', 'duckduckgo', 'bing', 'brave', 'ecosia', 'custom'];
const CATEGORIES: ActivityCategory[] = ['tasks', 'coding', 'focus', 'habits'];

function normLink_(v: unknown): TaskLink | null {
  if (!isObj(v) || !id(v.refId)) return null;
  return { kind: oneOf(v.kind, ['dsa', 'project', 'learning'] as const, 'dsa'), refId: v.refId, itemId: id(v.itemId) ? v.itemId : null };
}

export function normTask(v: unknown): Task | null {
  if (!isObj(v) || !id(v.id) || !str(v.title).trim() || !isDateKey(v.dueDate)) return null;
  const completed = bool(v.completed, false);
  return {
    id: v.id,
    title: str(v.title, '', 500),
    priority: oneOf(v.priority, PRIORITIES, 'medium'),
    dueDate: v.dueDate,
    dueTime: time(v.dueTime),
    completed,
    completedAt: completed ? num(v.completedAt, Date.now()) : null,
    order: num(v.order, 0),
    createdAt: num(v.createdAt, Date.now()),
    templateId: typeof v.templateId === 'string' ? v.templateId : null,
    carriedFrom: date(v.carriedFrom),
    carryDismissed: bool(v.carryDismissed, false),
    mandatory: bool(v.mandatory, false),
    link: normLink_(v.link),
  };
}

export function normTemplate(v: unknown): RecurringTemplate | null {
  if (!isObj(v) || !id(v.id) || !str(v.title).trim() || !isDateKey(v.startDate)) return null;
  return {
    id: v.id,
    title: str(v.title, '', 500),
    priority: oneOf(v.priority, PRIORITIES, 'medium'),
    dueTime: time(v.dueTime),
    recurrence: oneOf(v.recurrence, ['daily', 'weekly'] as const, 'daily'),
    weekday: int(v.weekday, 1, 0, 6),
    startDate: v.startDate,
    lastGenerated: isDateKey(v.lastGenerated) ? v.lastGenerated : v.startDate,
    mandatory: bool(v.mandatory, false),
  };
}

export function normHabit(v: unknown): Habit | null {
  if (!isObj(v) || !id(v.id) || !str(v.name).trim()) return null;
  const completions: Record<DateKey, true> = {};
  if (isObj(v.completions)) for (const [k, val] of Object.entries(v.completions)) if (val === true && isDateKey(k)) completions[k] = true;
  return {
    id: v.id,
    name: str(v.name, '', 60),
    icon: oneOf(v.icon, HABIT_ICONS, 'code'),
    mandatory: bool(v.mandatory, false),
    createdAt: num(v.createdAt, Date.now()),
    order: num(v.order, 0),
    completions,
  };
}

export function normEvent(v: unknown): AgendaEvent | null {
  if (!isObj(v) || !id(v.id) || !str(v.title).trim() || !isDateKey(v.date) || !isTimeString(v.start)) return null;
  return { id: v.id, title: str(v.title, '', 200), date: v.date, start: v.start, end: time(v.end), createdAt: num(v.createdAt, Date.now()) };
}

export function normNote(v: unknown): Note | null {
  if (!isObj(v) || !id(v.id)) return null;
  return {
    id: v.id,
    title: str(v.title, 'Untitled', 80) || 'Untitled',
    content: str(v.content, '', 200_000),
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
  if (!isObj(v) || !id(v.id)) return null;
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
    ? list(v.focusSessions, (s): FocusSession | null =>
        isObj(s) && id(s.id) && typeof s.completedAt === 'number' && Number.isFinite(s.completedAt) && typeof s.minutes === 'number'
          ? { id: s.id, completedAt: s.completedAt, minutes: num(s.minutes, 0, 0, 600), deep: bool(s.deep, false) }
          : null,
      20_000)
    : [];
  return { taskCompletions, focusSessions };
}

export function normPomodoroSettings(v: unknown): PomodoroSettings {
  const o = isObj(v) ? v : {};
  const d = DEFAULT_POMODORO;
  return {
    focusMin: int(o.focusMin, d.focusMin, 1, 180),
    shortBreakMin: int(o.shortBreakMin, d.shortBreakMin, 1, 60),
    longBreakMin: int(o.longBreakMin, d.longBreakMin, 1, 120),
    longBreakInterval: int(o.longBreakInterval, d.longBreakInterval, 1, 12),
    autoStartBreaks: bool(o.autoStartBreaks, d.autoStartBreaks),
    autoStartFocus: bool(o.autoStartFocus, d.autoStartFocus),
    notifications: bool(o.notifications, d.notifications),
  };
}

function normAppearance(v: unknown): Appearance {
  const d = defaultAppearance();
  if (!isObj(v)) return d;
  const c = isObj(v.custom) ? v.custom : {};
  return {
    custom: {
      base: oneOf(c.base, ['dark', 'light'] as const, d.custom.base),
      bg: isHexColor(c.bg) ? c.bg.toLowerCase() : d.custom.bg,
      surface: isHexColor(c.surface) ? c.surface.toLowerCase() : d.custom.surface,
    },
    blur: num(v.blur, d.blur, 0, 40),
    brightness: num(v.brightness, d.brightness, 0.3, 1.5),
    widgetOpacity: num(v.widgetOpacity, d.widgetOpacity, 0.4, 1),
    reducedMotion: oneOf(v.reducedMotion, ['system', 'on', 'off'] as const, d.reducedMotion),
  };
}

function normSchedule(v: unknown): FocusSchedule | null {
  if (!isObj(v) || !id(v.id) || !isTimeString(v.start)) return null;
  const days = Array.isArray(v.days) ? Array.from(new Set(v.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))).sort() : [];
  return {
    id: v.id,
    label: str(v.label, '', 60),
    days,
    start: v.start,
    durationMin: int(v.durationMin, 50, MIN_FOCUS_MIN, MAX_FOCUS_MIN),
    strict: bool(v.strict, false),
    enabled: bool(v.enabled, true),
  };
}

export function normFocusSettings(v: unknown): FocusSettings {
  const d = defaultFocusSettings();
  if (!isObj(v)) return d;
  return {
    blocklist: Array.isArray(v.blocklist) ? uniqueDomains(v.blocklist) : d.blocklist,
    allowlist: uniqueDomains(v.allowlist),
    blockDuringPomodoro: bool(v.blockDuringPomodoro, d.blockDuringPomodoro),
    defaultStrict: bool(v.defaultStrict, d.defaultStrict),
    customMin: int(v.customMin, d.customMin, MIN_FOCUS_MIN, MAX_FOCUS_MIN),
    dailyGoalMin: int(v.dailyGoalMin, d.dailyGoalMin, 0, 960),
    schedules: list(v.schedules, normSchedule, 50),
  };
}

export function normBox<T>(v: unknown, normValue: (x: unknown) => T, fallback: T): StrictBox<T> {
  if (!isObj(v)) return { value: fallback, strict: false, pending: null };
  const p = v.pending;
  return {
    value: normValue(v.value),
    strict: bool(v.strict, false),
    pending: isObj(p) && isDateKey(p.effectiveDate) ? { value: normValue(p.value), strict: bool(p.strict, false), effectiveDate: p.effectiveDate } : null,
  };
}

export function normUnlockRules(v: unknown): UnlockRules {
  const d = defaultUnlockRules();
  if (!isObj(v)) return d;
  return {
    enabled: bool(v.enabled, d.enabled),
    sites: Array.isArray(v.sites) ? uniqueDomains(v.sites) : d.sites,
    requireMandatory: bool(v.requireMandatory, d.requireMandatory),
    minTasks: int(v.minTasks, 0, 0, 50),
    minFocusMin: int(v.minFocusMin, 0, 0, 960),
  };
}

export function normLimitRules(v: unknown): SiteLimitRules {
  const d = defaultLimitRules();
  if (!isObj(v)) return d;
  const seen = new Set<string>();
  const sites = Array.isArray(v.sites)
    ? v.sites.flatMap((s) => {
        if (!isObj(s)) return [];
        const domain = normalizeDomain(s.domain);
        if (!domain || seen.has(domain)) return [];
        seen.add(domain);
        return [{ domain, minutes: int(s.minutes, 30, 1, 1440) }];
      })
    : [];
  return { enabled: bool(v.enabled, d.enabled), sites: sites.slice(0, 100) };
}

function normScreenTime(v: unknown): ScreenTimeSettings {
  const d = defaultScreenTime();
  if (!isObj(v)) return d;
  const categories: Record<string, SiteCategory> = {};
  if (isObj(v.categories))
    for (const [k, c] of Object.entries(v.categories)) {
      const dom = normalizeDomain(k);
      if (dom && (c === 'productive' || c === 'distracting' || c === 'neutral')) categories[dom] = c;
    }
  return {
    enabled: bool(v.enabled, d.enabled),
    categories,
    idleSeconds: int(v.idleSeconds, d.idleSeconds, 15, 3600),
    audibleCountsAsActive: bool(v.audibleCountsAsActive, d.audibleCountsAsActive),
  };
}

export function normSettings(v: unknown): Settings {
  const d = defaultSettings();
  if (!isObj(v)) return d;
  const bg = isObj(v.background) ? v.background : {};
  const google = isObj(v.google) ? v.google : {};
  const legacy = !Array.isArray(v.grid);
  const layout = normalizeLayout(v.layout);
  let hidden = Array.isArray(v.hiddenWidgets)
    ? Array.from(new Set(v.hiddenWidgets.filter((w): w is WidgetId => ALL_WIDGETS.includes(w as WidgetId))))
    : [...d.hiddenWidgets];
  // v1 settings: keep the user's arrangement and keep the new V2 widgets out of the way.
  if (legacy) hidden = Array.from(new Set([...hidden, ...DEFAULT_HIDDEN]));
  const modules = isObj(v.modules) ? v.modules : {};
  return {
    userName: str(v.userName, d.userName, 40),
    theme: oneOf(v.theme, THEMES, d.theme),
    accent: isHexColor(v.accent) ? v.accent.toLowerCase() : d.accent,
    background: {
      type: oneOf(bg.type, ['none', 'preset', 'image'] as const, d.background.type),
      preset: str(bg.preset, d.background.preset, 40),
      dim: num(bg.dim, d.background.dim, 0, 0.95),
    },
    appearance: normAppearance(v.appearance),
    hiddenWidgets: hidden,
    layout,
    grid: legacy ? gridFromLegacy(layout) : normalizeGrid(v.grid),
    searchEngine: oneOf(v.searchEngine, ENGINES, d.searchEngine),
    customSearchUrl: str(v.customSearchUrl, '', 500),
    clock24h: bool(v.clock24h, d.clock24h),
    pomodoro: normPomodoroSettings(v.pomodoro),
    google: { clientId: str(google.clientId, '', 300).trim(), connected: bool(google.connected, false) },
    wellbeing: normWellbeing(v.wellbeing),
    reels: normWellbeing(v.reels),
    focus: normFocusSettings(v.focus),
    unlock: normBox(v.unlock, normUnlockRules, defaultUnlockRules()),
    limits: normBox(v.limits, normLimitRules, defaultLimitRules()),
    screenTime: normScreenTime(v.screenTime),
    heatmapCategories: Array.isArray(v.heatmapCategories)
      ? CATEGORIES.filter((c) => (v.heatmapCategories as unknown[]).includes(c))
      : [...d.heatmapCategories],
    modules: {
      developer: bool(modules.developer, true),
      internships: bool(modules.internships, true),
      speaking: bool(modules.speaking, true),
      achievements: bool(modules.achievements, true),
      reminders: bool(modules.reminders, true),
    },
  };
}

export function normPomodoroState(v: unknown, fallback: PomodoroState): PomodoroState {
  if (!isObj(v)) return fallback;
  const status = oneOf(v.status, ['idle', 'running', 'paused'] as const, 'idle');
  const durationMs = num(v.durationMs, fallback.durationMs, 1000, 24 * 3_600_000);
  const endsAt = status === 'running' && typeof v.endsAt === 'number' && Number.isFinite(v.endsAt) ? v.endsAt : null;
  const phase = oneOf(v.phase, ['focus', 'shortBreak', 'longBreak'] as const, 'focus');
  const deep = phase === 'focus' && bool(v.deep, false);
  return {
    phase,
    status: status === 'running' && endsAt === null ? 'idle' : status,
    endsAt,
    remainingMs: num(v.remainingMs, durationMs, 0, durationMs),
    durationMs,
    cycleCount: int(v.cycleCount, 0, 0, 100),
    updatedAt: num(v.updatedAt, Date.now()),
    deep,
    strict: deep && bool(v.strict, false),
    scheduleId: deep && id(v.scheduleId) ? v.scheduleId : null,
  };
}

// --- Developer module ---------------------------------------------------------------------

const DIFFS: Difficulty[] = ['easy', 'medium', 'hard'];
const PSTATUS: ProblemStatus[] = ['todo', 'attempted', 'solved', 'revisit'];

function strList(v: unknown, maxItems = 20, maxLen = 40): string[] {
  if (!Array.isArray(v)) return [];
  return Array.from(new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.trim().slice(0, maxLen)).filter(Boolean))).slice(0, maxItems);
}

export function normProblem(v: unknown): Problem | null {
  if (!isObj(v) || !id(v.id) || !str(v.title).trim()) return null;
  return {
    id: v.id,
    title: str(v.title, '', 200).trim(),
    url: safeUrl(v.url),
    platform: str(v.platform, 'LeetCode', 40),
    difficulty: oneOf(v.difficulty, DIFFS, 'medium'),
    topics: strList(v.topics),
    status: oneOf(v.status, PSTATUS, 'todo'),
    notes: str(v.notes, '', 20_000),
    solutionUrl: safeUrl(v.solutionUrl),
    createdAt: num(v.createdAt, Date.now()),
    solvedDate: date(v.solvedDate),
    reviewOn: date(v.reviewOn),
    reviewCount: int(v.reviewCount, 0, 0, 100),
  };
}

function dayLog(v: unknown): Record<DateKey, string[]> {
  const out: Record<DateKey, string[]> = {};
  if (!isObj(v)) return out;
  for (const [k, ids] of Object.entries(v)) {
    if (!isDateKey(k) || !Array.isArray(ids)) continue;
    const clean = Array.from(new Set(ids.filter(id)));
    if (clean.length) out[k] = clean.slice(0, 200);
  }
  return out;
}

export function normDsa(v: unknown): DsaState {
  const d = defaultData().dsa;
  if (!isObj(v)) return d;
  return {
    problems: list(v.problems, normProblem),
    dailyGoal: int(v.dailyGoal, d.dailyGoal, 0, 50),
    weeklyGoal: int(v.weeklyGoal, d.weeklyGoal, 0, 300),
    log: dayLog(v.log),
  };
}

function normResource(v: unknown): Resource | null {
  if (!isObj(v) || !id(v.id)) return null;
  const url = safeUrl(v.url);
  if (!url) return null;
  return { id: v.id, title: str(v.title, '', 120).trim() || new URL(url).hostname, url };
}

function normTopic(v: unknown): Topic | null {
  if (!isObj(v) || !id(v.id) || !str(v.title).trim()) return null;
  const done = bool(v.done, false);
  return {
    id: v.id,
    title: str(v.title, '', 200).trim(),
    done,
    doneDate: done ? date(v.doneDate) : null,
    milestone: bool(v.milestone, false),
    notes: str(v.notes, '', 20_000),
    resources: list(v.resources, normResource, 50),
  };
}

function normSubject(v: unknown): Subject | null {
  if (!isObj(v) || !id(v.id) || !str(v.title).trim()) return null;
  return { id: v.id, title: str(v.title, '', 120).trim(), topics: list(v.topics, normTopic, 500) };
}

function normRoadmap(v: unknown): Roadmap | null {
  if (!isObj(v) || !id(v.id) || !str(v.title).trim()) return null;
  return {
    id: v.id,
    title: str(v.title, '', 120).trim(),
    description: str(v.description, '', 2000),
    createdAt: num(v.createdAt, Date.now()),
    subjects: list(v.subjects, normSubject, 100),
  };
}

export function normLearning(v: unknown): LearningState {
  return { roadmaps: isObj(v) ? list(v.roadmaps, normRoadmap, 100) : [] };
}

function normMilestone(v: unknown): Milestone | null {
  if (!isObj(v) || !id(v.id) || !str(v.title).trim()) return null;
  return { id: v.id, title: str(v.title, '', 200).trim(), due: date(v.due), done: bool(v.done, false) };
}

function normProjectTask(v: unknown): ProjectTask | null {
  if (!isObj(v) || !id(v.id) || !str(v.title).trim()) return null;
  const done = bool(v.done, false);
  return { id: v.id, title: str(v.title, '', 300).trim(), done, doneDate: done ? date(v.doneDate) : null, due: date(v.due) };
}

const PROJ: ProjectStatus[] = ['planning', 'active', 'paused', 'done'];

function normProject(v: unknown): Project | null {
  if (!isObj(v) || !id(v.id) || !str(v.name).trim()) return null;
  return {
    id: v.id,
    name: str(v.name, '', 120).trim(),
    description: str(v.description, '', 5000),
    repoUrl: safeUrl(v.repoUrl),
    status: oneOf(v.status, PROJ, 'active'),
    deadline: date(v.deadline),
    createdAt: num(v.createdAt, Date.now()),
    milestones: list(v.milestones, normMilestone, 200),
    tasks: list(v.tasks, normProjectTask, 1000),
  };
}

export function normProjects(v: unknown): ProjectsState {
  return { items: isObj(v) ? list(v.items, normProject, 200) : [] };
}

// --- Internships --------------------------------------------------------------------------

export const APP_STATUSES: AppStatus[] = ['saved', 'applied', 'oa', 'interview', 'offer', 'rejected'];

function normInterview(v: unknown): Interview | null {
  if (!isObj(v) || !id(v.id) || !isDateKey(v.date)) return null;
  return { id: v.id, date: v.date, time: time(v.time), round: str(v.round, 'Interview', 80), notes: str(v.notes, '', 5000) };
}

export function normApplication(v: unknown): Application | null {
  if (!isObj(v) || !id(v.id) || !str(v.company).trim()) return null;
  const status = oneOf(v.status, APP_STATUSES, 'saved');
  const history = Array.isArray(v.history)
    ? v.history.flatMap((h) => (isObj(h) && APP_STATUSES.includes(h.status as AppStatus) && typeof h.at === 'number' ? [{ status: h.status as AppStatus, at: h.at }] : [])).slice(-50)
    : [];
  return {
    id: v.id,
    company: str(v.company, '', 120).trim(),
    role: str(v.role, '', 120).trim(),
    location: str(v.location, '', 120).trim(),
    link: safeUrl(v.link),
    status,
    appliedDate: date(v.appliedDate),
    deadline: date(v.deadline),
    contactName: str(v.contactName, '', 120),
    contactEmail: str(v.contactEmail, '', 200),
    notes: str(v.notes, '', 20_000),
    interviews: list(v.interviews, normInterview, 50),
    followUp: date(v.followUp),
    history: history.length ? history : [{ status, at: num(v.createdAt, Date.now()) }],
    createdAt: num(v.createdAt, Date.now()),
    updatedAt: num(v.updatedAt, Date.now()),
    order: num(v.order, 0),
  };
}

export function normInternships(v: unknown): InternshipsState {
  if (!isObj(v)) return defaultData().internships;
  return { apps: list(v.apps, normApplication, 2000), weeklyGoal: int(v.weeklyGoal, 5, 0, 200) };
}

// --- Speak & Reflect ----------------------------------------------------------------------

export const SPEAKING_DIMENSIONS: SpeakingDimension[] = ['confidence', 'fluency', 'grammar', 'clarity', 'eyeContact', 'bodyLanguage'];
const NOTE_KINDS: NoteKind[] = ['mistake', 'improve', 'good'];
export const VIDEO_TTL_MS = 5 * 86_400_000;

function normSpeakingNote(v: unknown): SpeakingNote | null {
  if (!isObj(v) || !id(v.id) || !str(v.text).trim()) return null;
  return { id: v.id, at: num(v.at, 0, 0, 86_400), kind: oneOf(v.kind, NOTE_KINDS, 'improve'), text: str(v.text, '', 1000).trim() };
}

export function normSpeakingSession(v: unknown): SpeakingSession | null {
  if (!isObj(v) || !id(v.id) || !str(v.topic).trim() || typeof v.createdAt !== 'number' || !Number.isFinite(v.createdAt)) return null;
  const sc = isObj(v.scores) ? v.scores : {};
  const scores = Object.fromEntries(SPEAKING_DIMENSIONS.map((k) => [k, int(sc[k], 0, 0, 5)])) as SpeakingScores;
  const deletedAt = typeof v.videoDeletedAt === 'number' && Number.isFinite(v.videoDeletedAt) ? v.videoDeletedAt : null;
  return {
    id: v.id,
    topic: str(v.topic, '', 200).trim(),
    createdAt: v.createdAt,
    date: isDateKey(v.date) ? v.date : toDateKey(new Date(v.createdAt)),
    durationSec: int(v.durationSec, 0, 0, 86_400),
    hasVideo: bool(v.hasVideo, false) && deletedAt === null,
    videoExpiresAt: num(v.videoExpiresAt, v.createdAt + VIDEO_TTL_MS),
    videoDeletedAt: deletedAt,
    scores,
    summary: str(v.summary, '', 5000),
    notes: list(v.notes, normSpeakingNote, 500).sort((a, b) => a.at - b.at),
  };
}

export function normSpeaking(v: unknown): SpeakingState {
  return { sessions: isObj(v) ? list(v.sessions, normSpeakingSession, 1000) : [] };
}

function normAchievements(v: unknown): AchievementsState {
  const unlocked: Record<string, number> = {};
  if (isObj(v) && isObj(v.unlocked))
    for (const [k, at] of Object.entries(v.unlocked)) if (typeof at === 'number' && Number.isFinite(at) && k.length < 80) unlocked[k] = at;
  return { unlocked };
}

function normAllowances(v: unknown): TempAllow[] {
  if (!Array.isArray(v)) return [];
  return v
    .flatMap((a) => {
      if (!isObj(a) || typeof a.until !== 'number' || !Number.isFinite(a.until)) return [];
      const domain = normalizeDomain(a.domain);
      return domain ? [{ domain, until: a.until }] : [];
    })
    .slice(0, 50);
}

/** Normalizes the value of a single storage key. */
export function normalizeKey<K extends StoreKey>(key: K, value: unknown): AppData[K] {
  const d = defaultData();
  const out: { [P in StoreKey]: () => AppData[P] } = {
    settings: () => normSettings(value),
    tasks: () => list(value, normTask, 20_000),
    templates: () => list(value, normTemplate),
    habits: () => (value === undefined ? d.habits : list(value, normHabit, 100)),
    events: () => list(value, normEvent),
    notes: () => normNotes(value),
    links: () => (value === undefined ? d.links : list(value, normLink, 200)),
    stats: () => normStats(value),
    pomodoro: () => normPomodoroState(value, d.pomodoro),
    bgImage: () => (typeof value === 'string' && value.startsWith('data:image/') ? value : null),
    dsa: () => normDsa(value),
    learning: () => normLearning(value),
    projects: () => normProjects(value),
    internships: () => normInternships(value),
    speaking: () => normSpeaking(value),
    achievements: () => normAchievements(value),
    allowances: () => normAllowances(value),
  };
  return out[key]();
}

export const STORE_KEYS: StoreKey[] = [
  'settings', 'tasks', 'templates', 'habits', 'events', 'notes', 'links', 'stats', 'pomodoro', 'bgImage',
  'dsa', 'learning', 'projects', 'internships', 'speaking', 'achievements', 'allowances',
];
