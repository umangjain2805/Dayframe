import type { AppData, Habit, Note, PomodoroSettings, QuickLink, Settings } from '../types';
import { cloneLayout, DEFAULT_LAYOUT } from './layout';
import { idleState } from './pomodoro';
import { defaultWellbeing } from './wellbeing';

export const SCHEMA_VERSION = 1;

export const DEFAULT_POMODORO: PomodoroSettings = {
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  longBreakInterval: 4,
  autoStartBreaks: false,
  autoStartFocus: false,
  notifications: true,
};

export function defaultSettings(): Settings {
  return {
    userName: 'Umang',
    theme: 'dark',
    accent: '#74deb0',
    background: { type: 'none', preset: 'aurora', dim: 0.55 },
    hiddenWidgets: [],
    layout: cloneLayout(DEFAULT_LAYOUT),
    searchEngine: 'google',
    customSearchUrl: '',
    clock24h: false,
    pomodoro: { ...DEFAULT_POMODORO },
    google: { clientId: '', connected: false },
    wellbeing: defaultWellbeing(),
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
  };
}
