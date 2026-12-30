import type { AppData, Appearance, Habit, Note, PomodoroSettings, QuickLink, ScreenTimeSettings, Settings } from '../types';
import { cloneLayout, DEFAULT_LAYOUT } from './layout';
import { DEFAULT_HIDDEN, defaultGrid } from './grid';
import { idleState } from './pomodoro';
import { defaultWellbeing } from './wellbeing';
import { defaultFocusSettings } from './focus';
import { defaultLimitRules, defaultUnlockRules } from './unlock';
import { boxOf } from './strict';

/**
 * Storage schema version.
 * 1: Dayframe 1.x.
 * 2: Dayframe V2: grid layout, Deep Work, Task-to-Unlock, screen time, Reels, developer and
 *    internship trackers, achievements (see lib/migrations.ts).
 */
export const SCHEMA_VERSION = 2;

export const DEFAULT_POMODORO: PomodoroSettings = {
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  longBreakInterval: 4,
  autoStartBreaks: false,
  autoStartFocus: false,
  notifications: true,
};

export function defaultAppearance(): Appearance {
  return {
    custom: { base: 'dark', bg: '#0d0f10', surface: '#15181a' },
    blur: 0,
    brightness: 1,
    widgetOpacity: 1,
    reducedMotion: 'system',
  };
}

export function defaultScreenTime(): ScreenTimeSettings {
  return { enabled: true, categories: {}, idleSeconds: 120, audibleCountsAsActive: true };
}

export function defaultSettings(): Settings {
  return {
    userName: 'Umang',
    theme: 'dark',
    accent: '#74deb0',
    background: { type: 'none', preset: 'aurora', dim: 0.55 },
    appearance: defaultAppearance(),
    hiddenWidgets: [...DEFAULT_HIDDEN],
    layout: cloneLayout(DEFAULT_LAYOUT),
    grid: defaultGrid(),
    searchEngine: 'google',
    customSearchUrl: '',
    clock24h: false,
    pomodoro: { ...DEFAULT_POMODORO },
    google: { clientId: '', connected: false },
    wellbeing: defaultWellbeing(),
    reels: defaultWellbeing(),
    focus: defaultFocusSettings(),
    unlock: boxOf(defaultUnlockRules()),
    limits: boxOf(defaultLimitRules()),
    screenTime: defaultScreenTime(),
    heatmapCategories: ['tasks', 'coding', 'focus', 'habits'],
    modules: { developer: true, internships: true, speaking: true, achievements: true, reminders: true },
  };
}

export const DEFAULT_LINKS: QuickLink[] = [
  { id: 'l-github', title: 'GitHub', url: 'https://github.com/' },
  { id: 'l-linkedin', title: 'LinkedIn', url: 'https://www.linkedin.com/' },
  { id: 'l-leetcode', title: 'LeetCode', url: 'https://leetcode.com/' },
  { id: 'l-youtube', title: 'YouTube', url: 'https://www.youtube.com/' },
  { id: 'l-calendar', title: 'Calendar', url: 'https://calendar.google.com/' },
  { id: 'l-gmail', title: 'Gmail', url: 'https://mail.google.com/' },
];

export function defaultHabits(now: number): Habit[] {
  return [
    { id: 'h-coding', name: 'Coding', icon: 'code', createdAt: now, order: 0, completions: {} },
    { id: 'h-reading', name: 'Reading', icon: 'book', createdAt: now, order: 1, completions: {} },
    { id: 'h-exercise', name: 'Exercise', icon: 'dumbbell', createdAt: now, order: 2, completions: {} },
  ];
}

export function defaultNote(now: number): Note {
  return { id: 'n-default', title: 'Notes', content: '', createdAt: now, updatedAt: now };
}

export function defaultData(now = Date.now()): AppData {
  const settings = defaultSettings();
  const note = defaultNote(now);
  return {
    settings,
    tasks: [],
    templates: [],
    habits: defaultHabits(now),
    events: [],
    notes: { items: [note], activeId: note.id },
    links: DEFAULT_LINKS.map((l) => ({ ...l })),
    stats: { taskCompletions: {}, focusSessions: [] },
    pomodoro: idleState('focus', settings.pomodoro, 0, now),
    bgImage: null,
    dsa: { problems: [], dailyGoal: 2, weeklyGoal: 10, log: {} },
    learning: { roadmaps: [] },
    projects: { items: [] },
    internships: { apps: [], weeklyGoal: 5 },
    speaking: { sessions: [] },
    achievements: { unlocked: {} },
    allowances: [],
  };
}
