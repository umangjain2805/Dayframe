/** Calendar date in local time, formatted YYYY-MM-DD. */
export type DateKey = string;

export type Priority = 'high' | 'medium' | 'low';
export type Recurrence = 'none' | 'daily' | 'weekly';

/** A daily task created from (and linked back to) a developer-tracker item. */
export interface TaskLink {
  kind: 'dsa' | 'project' | 'learning';
  /** Problem id, project id or roadmap id. */
  refId: string;
  /** Project task id or roadmap topic id. */
  itemId: string | null;
}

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
  /** Task-to-Unlock: must be done before entertainment sites unlock. */
  mandatory: boolean;
  link: TaskLink | null;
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
  mandatory: boolean;
}

export type HabitIcon =
  | 'code' | 'book' | 'dumbbell' | 'droplet' | 'moon' | 'brain'
  | 'music' | 'pen' | 'heart' | 'footprints' | 'coffee' | 'sun';

export interface Habit {
  id: string;
  name: string;
  icon: HabitIcon;
  mandatory?: boolean;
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
  /** Deep Work: distracting sites are blocked during this focus phase. */
  deep: boolean;
  /** Deep Work strict mode: the session can't be paused, reset or ended early. */
  strict: boolean;
  /** Set when the session was started by a focus schedule. */
  scheduleId: string | null;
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
  /** Sites were blocked during this session (Deep Work). */
  deep: boolean;
}

export interface Stats {
  /** Task ids completed on each day (survives task deletion). */
  taskCompletions: Record<DateKey, string[]>;
  focusSessions: FocusSession[];
}

export type WidgetId =
  | 'tasks' | 'pomodoro' | 'habits' | 'agenda' | 'notes' | 'links' | 'analytics' | 'wellbeing'
  | 'unlock' | 'screentime' | 'heatmap' | 'streaks' | 'dsa' | 'internships' | 'speaking';

export interface WellbeingSettings {
  /** Limiter on/off (as currently in force). */
  enabled: boolean;
  dailyLimit: number;
  /** Daily watch-time limit in minutes; 0 = no time limit. */
  timeLimitMin: number;
  /** Strict mode: relaxing changes only take effect the following day. */
  strict: boolean;
  /** A relaxing change scheduled by strict mode; applies from `effectiveDate`. */
  pending: { enabled: boolean; dailyLimit: number; timeLimitMin: number; strict: boolean; effectiveDate: DateKey } | null;
}

export interface ShortsDay {
  /** Unique video ids counted on this day, in order. */
  ids: string[];
  /** Active playback time. */
  ms: number;
}

/** Stored under the `shorts` (YouTube) and `reels` (Instagram) keys. Written only by the service worker. */
export interface ShortsUsage {
  days: Record<DateKey, ShortsDay>;
}

/** Legacy v1 layout: rows -> columns -> widgets. Kept only for migration. */
export type Layout = WidgetId[][][];

/** Dashboard grid item, in grid units (see lib/grid.ts). */
export interface GridItem {
  i: WidgetId;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ThemeMode = 'dark' | 'light' | 'amoled' | 'system' | 'custom';
export type SearchEngineId = 'google' | 'duckduckgo' | 'bing' | 'brave' | 'ecosia' | 'custom';
export type BackgroundType = 'none' | 'preset' | 'image';

export interface Appearance {
  custom: { base: 'dark' | 'light'; bg: string; surface: string };
  /** Wallpaper blur in px. */
  blur: number;
  /** Wallpaper brightness multiplier (CSS filter). */
  brightness: number;
  /** Card background opacity (0.4–1). */
  widgetOpacity: number;
  reducedMotion: 'system' | 'on' | 'off';
}

export interface FocusSchedule {
  id: string;
  label: string;
  /** JS weekdays (0 = Sunday). */
  days: number[];
  start: string; // HH:mm
  durationMin: number;
  strict: boolean;
  enabled: boolean;
}

export interface FocusSettings {
  blocklist: string[];
  /** Domains that stay reachable during focus even when a parent domain is blocked. */
  allowlist: string[];
  /** Block distracting sites during every Pomodoro focus phase, not only Deep Work sessions. */
  blockDuringPomodoro: boolean;
  defaultStrict: boolean;
  customMin: number;
  dailyGoalMin: number;
  schedules: FocusSchedule[];
}

/** A setting protected by strict mode: relaxing changes are deferred to the next day. */
export interface StrictBox<T> {
  value: T;
  strict: boolean;
  pending: { value: T; strict: boolean; effectiveDate: DateKey } | null;
}

export interface UnlockRules {
  enabled: boolean;
  /** Entertainment domains locked until the requirements are met. */
  sites: string[];
  /** All of today's mandatory tasks must be completed. */
  requireMandatory: boolean;
  /** Minimum tasks completed today (0 = off). */
  minTasks: number;
  /** Minimum focus minutes today (0 = off). */
  minFocusMin: number;
}

export interface SiteLimit {
  domain: string;
  minutes: number;
}

export interface SiteLimitRules {
  enabled: boolean;
  sites: SiteLimit[];
}

export type SiteCategory = 'productive' | 'distracting' | 'neutral';

export interface ScreenTimeSettings {
  enabled: boolean;
  /** User overrides of the built-in site classification. */
  categories: Record<string, SiteCategory>;
  /** Seconds without input before the user is considered idle. */
  idleSeconds: number;
  /** Keep counting while idle if the tab is playing audio (videos, lectures). */
  audibleCountsAsActive: boolean;
}

export type ActivityCategory = 'tasks' | 'coding' | 'focus' | 'habits';

export interface ModuleFlags {
  developer: boolean;
  internships: boolean;
  /** Speak & Reflect: recorded speaking practice with self-review. */
  speaking: boolean;
  achievements: boolean;
  /** Desktop notifications for interviews, follow-ups, deadlines and revisions. */
  reminders: boolean;
}

export interface Settings {
  userName: string;
  theme: ThemeMode;
  accent: string;
  background: { type: BackgroundType; preset: string; dim: number };
  appearance: Appearance;
  hiddenWidgets: WidgetId[];
  /** Legacy (v1) layout, retained so a downgrade still finds it. */
  layout: Layout;
  grid: GridItem[];
  searchEngine: SearchEngineId;
  customSearchUrl: string;
  clock24h: boolean;
  pomodoro: PomodoroSettings;
  google: { clientId: string; connected: boolean };
  /** YouTube Shorts limiter. */
  wellbeing: WellbeingSettings;
  /** Instagram Reels limiter. */
  reels: WellbeingSettings;
  focus: FocusSettings;
  unlock: StrictBox<UnlockRules>;
  limits: StrictBox<SiteLimitRules>;
  screenTime: ScreenTimeSettings;
  heatmapCategories: ActivityCategory[];
  modules: ModuleFlags;
}

// --- Developer module ---------------------------------------------------------------------

export type Difficulty = 'easy' | 'medium' | 'hard';
export type ProblemStatus = 'todo' | 'attempted' | 'solved' | 'revisit';

export interface Problem {
  id: string;
  title: string;
  url: string;
  platform: string;
  difficulty: Difficulty;
  topics: string[];
  status: ProblemStatus;
  notes: string;
  solutionUrl: string;
  createdAt: number;
  /** Local date the problem was first solved. */
  solvedDate: DateKey | null;
  /** Next revision date (spaced repetition). */
  reviewOn: DateKey | null;
  reviewCount: number;
}

export interface DsaState {
  problems: Problem[];
  dailyGoal: number;
  weeklyGoal: number;
  /** Ids solved or revised per day; survives deletion (feeds streaks and the heatmap). */
  log: Record<DateKey, string[]>;
}

export interface Resource {
  id: string;
  title: string;
  url: string;
}

export interface Topic {
  id: string;
  title: string;
  done: boolean;
  doneDate: DateKey | null;
  milestone: boolean;
  notes: string;
  resources: Resource[];
}

export interface Subject {
  id: string;
  title: string;
  topics: Topic[];
}

export interface Roadmap {
  id: string;
  title: string;
  description: string;
  createdAt: number;
  subjects: Subject[];
}

export interface LearningState {
  roadmaps: Roadmap[];
}

export type ProjectStatus = 'planning' | 'active' | 'paused' | 'done';

export interface Milestone {
  id: string;
  title: string;
  due: DateKey | null;
  done: boolean;
}

export interface ProjectTask {
  id: string;
  title: string;
  done: boolean;
  doneDate: DateKey | null;
  due: DateKey | null;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  repoUrl: string;
  status: ProjectStatus;
  deadline: DateKey | null;
  createdAt: number;
  milestones: Milestone[];
  tasks: ProjectTask[];
}

export interface ProjectsState {
  items: Project[];
}

// --- Internships --------------------------------------------------------------------------

export type AppStatus = 'saved' | 'applied' | 'oa' | 'interview' | 'offer' | 'rejected';

export interface Interview {
  id: string;
  date: DateKey;
  time: string | null;
  round: string;
  notes: string;
}

export interface Application {
  id: string;
  company: string;
  role: string;
  location: string;
  link: string;
  status: AppStatus;
  appliedDate: DateKey | null;
  deadline: DateKey | null;
  contactName: string;
  contactEmail: string;
  notes: string;
  interviews: Interview[];
  followUp: DateKey | null;
  history: { status: AppStatus; at: number }[];
  createdAt: number;
  updatedAt: number;
  order: number;
}

export interface InternshipsState {
  apps: Application[];
  weeklyGoal: number;
}

// --- Speak & Reflect ----------------------------------------------------------------------

export type SpeakingDimension = 'confidence' | 'fluency' | 'grammar' | 'clarity' | 'eyeContact' | 'bodyLanguage';
/** Self-assessment per dimension: 1-5, or 0 when not rated yet. */
export type SpeakingScores = Record<SpeakingDimension, number>;
export type NoteKind = 'mistake' | 'improve' | 'good';

export interface SpeakingNote {
  id: string;
  /** Position in the recording, in seconds. */
  at: number;
  kind: NoteKind;
  text: string;
}

export interface SpeakingSession {
  id: string;
  topic: string;
  createdAt: number;
  date: DateKey;
  durationSec: number;
  /** The video lives only in IndexedDB and is deleted automatically after 5 days. */
  hasVideo: boolean;
  videoExpiresAt: number;
  videoDeletedAt: number | null;
  scores: SpeakingScores;
  /** Overall improvement notes. */
  summary: string;
  notes: SpeakingNote[];
}

export interface SpeakingState {
  sessions: SpeakingSession[];
}

// --- Misc runtime -------------------------------------------------------------------------

/** Temporary, user-requested exception to a non-strict block. */
export interface TempAllow {
  domain: string;
  until: number;
}

export interface AchievementsState {
  /** Achievement id -> epoch ms first reached. */
  unlocked: Record<string, number>;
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
  dsa: DsaState;
  learning: LearningState;
  projects: ProjectsState;
  internships: InternshipsState;
  speaking: SpeakingState;
  achievements: AchievementsState;
  allowances: TempAllow[];
}

export type StoreKey = keyof AppData;
