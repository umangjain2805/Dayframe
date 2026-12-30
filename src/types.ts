/** Calendar date in local time, formatted YYYY-MM-DD. */
export type DateKey = string;

export type Priority = 'high' | 'medium' | 'low';
export type Recurrence = 'none' | 'daily' | 'weekly';

export interface Task {
  id: string;
  title: string;
  priority: Priority;
  dueDate: DateKey;
  /** 24h "HH:mm" or null when the task has no time. */
  dueTime: string | null;
  completed: boolean;
  completedAt: number | null;
  order: number;
  createdAt: number;
  /** Set when the task is an occurrence of a recurring template. */
  templateId: string | null;
  /** Original due date if the task was carried forward. */
  carriedFrom: DateKey | null;
  /** User chose not to carry this overdue task forward. */
  carryDismissed: boolean;
}

export interface RecurringTemplate {
  id: string;
  title: string;
  priority: Priority;
  dueTime: string | null;
  recurrence: 'daily' | 'weekly';
  /** JS weekday (0 = Sunday) used by weekly templates. */
  weekday: number;
  startDate: DateKey;
  /** Last date an occurrence was generated for. */
  lastGenerated: DateKey;
}

export type HabitIcon =
  | 'code' | 'book' | 'dumbbell' | 'droplet' | 'moon' | 'brain'
  | 'music' | 'pen' | 'heart' | 'footprints' | 'coffee' | 'sun';

export interface Habit {
  id: string;
  name: string;
  icon: HabitIcon;
  createdAt: number;
  order: number;
  /** Dates on which the habit was completed. */
  completions: Record<DateKey, true>;
}

export interface AgendaEvent {
  id: string;
  title: string;
  date: DateKey;
  start: string; // HH:mm
  end: string | null; // HH:mm
  createdAt: number;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
}

export interface NotesState {
  items: Note[];
  activeId: string | null;
}

export interface QuickLink {
  id: string;
  title: string;
  url: string;
}

export type PomodoroPhase = 'focus' | 'shortBreak' | 'longBreak';
export type PomodoroStatus = 'idle' | 'running' | 'paused';

export interface PomodoroState {
  phase: PomodoroPhase;
  status: PomodoroStatus;
  /** Epoch ms when the running phase ends. Only set while running. */
  endsAt: number | null;
  /** Remaining time while idle/paused. */
  remainingMs: number;
  /** Full length of the current phase. */
  durationMs: number;
  /** Focus sessions completed since the last long break. */
  cycleCount: number;
  updatedAt: number;
}

export interface PomodoroSettings {
  focusMin: number;
  shortBreakMin: number;
  longBreakMin: number;
  longBreakInterval: number;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  notifications: boolean;
}

export interface FocusSession {
  id: string;
  completedAt: number;
  minutes: number;
}

export interface Stats {
  /** Task ids completed on each day (survives task deletion). */
  taskCompletions: Record<DateKey, string[]>;
  focusSessions: FocusSession[];
}

export type WidgetId = 'tasks' | 'pomodoro' | 'habits' | 'agenda' | 'notes' | 'links' | 'analytics' | 'wellbeing';

export interface WellbeingSettings {
  /** Shorts limiter on/off (as currently in force). */
  enabled: boolean;
  dailyLimit: number;
  /** Strict mode: relaxing changes only take effect the following day. */
  strict: boolean;
  /** A relaxing change scheduled by strict mode; applies from `effectiveDate`. */
  pending: { enabled: boolean; dailyLimit: number; strict: boolean; effectiveDate: DateKey } | null;
}

export interface ShortsDay {
  /** Unique Shorts video ids counted on this day, in order. */
  ids: string[];
  /** Active Shorts playback time. */
  ms: number;
}

/** Stored under the `shorts` key. Written only by the service worker. */
export interface ShortsUsage {
  days: Record<DateKey, ShortsDay>;
}

/** rows -> columns -> widgets */
export type Layout = WidgetId[][][];

export type ThemeMode = 'dark' | 'light' | 'system';
export type SearchEngineId = 'google' | 'duckduckgo' | 'bing' | 'brave' | 'ecosia' | 'custom';
export type BackgroundType = 'none' | 'preset' | 'image';

export interface Settings {
  userName: string;
  theme: ThemeMode;
  accent: string;
  background: { type: BackgroundType; preset: string; dim: number };
  hiddenWidgets: WidgetId[];
  layout: Layout;
  searchEngine: SearchEngineId;
  customSearchUrl: string;
  clock24h: boolean;
  pomodoro: PomodoroSettings;
  google: { clientId: string; connected: boolean };
  wellbeing: WellbeingSettings;
}

export interface AppData {
  settings: Settings;
  tasks: Task[];
  templates: RecurringTemplate[];
  habits: Habit[];
  events: AgendaEvent[];
  notes: NotesState;
  links: QuickLink[];
  stats: Stats;
  pomodoro: PomodoroState;
  bgImage: string | null;
}

export type StoreKey = keyof AppData;
