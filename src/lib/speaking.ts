/** Speak & Reflect: pure helpers for sessions, notes, scores, streaks and progress. */
import type { DateKey, NoteKind, SpeakingDimension, SpeakingNote, SpeakingScores, SpeakingSession, SpeakingState } from '../types';
import { addDays, toDateKey } from './date';
import { uid } from './id';
import { SPEAKING_DIMENSIONS, VIDEO_TTL_MS } from './normalize';

export { SPEAKING_DIMENSIONS, VIDEO_TTL_MS };

export const PREP_SECONDS = 30;
export const MAX_RECORD_SECONDS = 300;

export const DIMENSION_LABEL: Record<SpeakingDimension, string> = {
  confidence: 'Confidence',
  fluency: 'Fluency',
  grammar: 'Grammar',
  clarity: 'Clarity',
  eyeContact: 'Eye contact',
  bodyLanguage: 'Body language',
};

export const NOTE_LABEL: Record<NoteKind, string> = { mistake: 'Mistake', improve: 'Improve', good: 'Went well' };

export const emptyScores = (): SpeakingScores => ({ confidence: 0, fluency: 0, grammar: 0, clarity: 0, eyeContact: 0, bodyLanguage: 0 });

export function cleanTopic(t: string): string {
  return t.replace(/\s+/g, ' ').trim().slice(0, 200);
}

export function createSession(topic: string, durationSec: number, now: number, id = uid('sp-')): SpeakingSession {
  return {
    id,
    topic: cleanTopic(topic),
    createdAt: now,
    date: toDateKey(new Date(now)),
    durationSec: Math.max(0, Math.min(MAX_RECORD_SECONDS + 5, Math.round(durationSec))),
    hasVideo: true,
    videoExpiresAt: now + VIDEO_TTL_MS,
    videoDeletedAt: null,
    scores: emptyScores(),
    summary: '',
    notes: [],
  };
}

export const newestFirst = (sessions: SpeakingSession[]) => [...sessions].sort((a, b) => b.createdAt - a.createdAt);

function patch(state: SpeakingState, id: string, fn: (s: SpeakingSession) => SpeakingSession): SpeakingState {
  return { sessions: state.sessions.map((s) => (s.id === id ? fn(s) : s)) };
}

export function addSession(state: SpeakingState, s: SpeakingSession): SpeakingState {
  return { sessions: [...state.sessions.filter((x) => x.id !== s.id), s] };
}

export function removeSession(state: SpeakingState, id: string): SpeakingState {
  return { sessions: state.sessions.filter((s) => s.id !== id) };
}

export function setScore(state: SpeakingState, id: string, dim: SpeakingDimension, value: number): SpeakingState {
  const v = Math.max(0, Math.min(5, Math.round(value)));
  return patch(state, id, (s) => ({ ...s, scores: { ...s.scores, [dim]: v } }));
}

export function setSummary(state: SpeakingState, id: string, summary: string): SpeakingState {
  return patch(state, id, (s) => ({ ...s, summary: summary.slice(0, 5000) }));
}

export function addNote(state: SpeakingState, id: string, at: number, kind: NoteKind, text: string, noteId = uid('n-')): SpeakingState {
  const t = text.trim().slice(0, 1000);
  if (!t) return state;
  const note: SpeakingNote = { id: noteId, at: Math.max(0, Math.round(at * 10) / 10), kind, text: t };
  return patch(state, id, (s) => ({ ...s, notes: [...s.notes, note].sort((a, b) => a.at - b.at) }));
}

export function removeNote(state: SpeakingState, id: string, noteId: string): SpeakingState {
  return patch(state, id, (s) => ({ ...s, notes: s.notes.filter((n) => n.id !== noteId) }));
}

/** Marks the video as gone; topic, scores, notes and history are untouched. */
export function markVideoDeleted(state: SpeakingState, id: string, now: number): SpeakingState {
  return patch(state, id, (s) => (s.hasVideo ? { ...s, hasVideo: false, videoDeletedAt: now } : s));
}

/** Sessions whose video is still marked as stored but has passed its expiry. */
export function expiredSessions(state: SpeakingState, now: number): SpeakingSession[] {
  return state.sessions.filter((s) => s.hasVideo && s.videoExpiresAt <= now);
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "3d 4h", "5h 10m", "12m" until the video is deleted; null if already gone. */
export function timeUntilExpiry(s: SpeakingSession, now: number): string | null {
  if (!s.hasVideo) return null;
  const ms = s.videoExpiresAt - now;
  if (ms <= 0) return 'soon';
  const m = Math.floor(ms / 60_000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m % 60}m`;
  return `${Math.max(1, m)}m`;
}

export function downloadName(s: SpeakingSession, ext = 'webm'): string {
  const slug = s.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'recording';
  return `dayframe-${s.date}-${slug}.${ext}`;
}

/** Average of the rated dimensions (ignores 0 = unrated); null when nothing is rated. */
export function overallScore(sc: SpeakingScores): number | null {
  const rated = SPEAKING_DIMENSIONS.map((d) => sc[d]).filter((v) => v > 0);
  return rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null;
}

export function practiceDays(state: SpeakingState): Set<DateKey> {
  return new Set(state.sessions.map((s) => s.date));
}

export interface SpeakingStreak {
  current: number;
  best: number;
  practicedToday: boolean;
}

/** Consecutive practice days. The current streak stays alive until the end of today. */
export function speakingStreak(state: SpeakingState, today: DateKey): SpeakingStreak {
  const days = practiceDays(state);
  const practicedToday = days.has(today);
  let current = 0;
  for (let d = practicedToday ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) current++;
  const sorted = [...days].sort();
  let best = 0;
  let run = 0;
  let prev: DateKey | null = null;
  for (const d of sorted) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return { current, best, practicedToday };
}

export interface SpeakingProgress {
  sessions: number;
  totalMinutes: number;
  /** Average per dimension over sessions that rated it (null if never rated). */
  averages: Record<SpeakingDimension, number | null>;
  /** Overall score of rated sessions in chronological order. */
  trend: { id: string; date: DateKey; label: string; overall: number }[];
  /** Overall average of the last 5 rated sessions minus the 5 before; null if not enough data. */
  improvement: number | null;
  last7Days: { date: DateKey; count: number }[];
}

export function speakingProgress(state: SpeakingState, today: DateKey): SpeakingProgress {
  const chrono = [...state.sessions].sort((a, b) => a.createdAt - b.createdAt);
  const averages = {} as Record<SpeakingDimension, number | null>;
  for (const d of SPEAKING_DIMENSIONS) {
    const v = chrono.map((s) => s.scores[d]).filter((x) => x > 0);
    averages[d] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  const trend = chrono.flatMap((s) => {
    const o = overallScore(s.scores);
    return o === null ? [] : [{ id: s.id, date: s.date, label: s.date.slice(5), overall: Math.round(o * 100) / 100 }];
  });
  const mean = (a: { overall: number }[]) => a.reduce((x, y) => x + y.overall, 0) / a.length;
  const recent = trend.slice(-5);
  const before = trend.slice(-10, -5);
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    return { date, count: state.sessions.filter((s) => s.date === date).length };
  });
  return {
    sessions: chrono.length,
    totalMinutes: Math.round(chrono.reduce((a, s) => a + s.durationSec, 0) / 60),
    averages,
    trend,
    improvement: recent.length && before.length ? mean(recent) - mean(before) : null,
    last7Days,
  };
}
