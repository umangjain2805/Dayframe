/**
 * Digital Wellbeing: pure logic for the short-video limiters (YouTube Shorts, Instagram
 * Reels), shared by the dashboard, the service worker (the only writer of usage data) and
 * the content scripts.
 *
 * Usage is keyed by local calendar date, so the daily allowance "resets" at local midnight
 * without any timer: a new day simply has no entry yet.
 */
import type { DateKey, Settings, ShortsDay, ShortsUsage, WellbeingSettings } from '../types';
import { addDays, isDateKey, toDateKey } from './date';

export const SHORTS_KEY = 'shorts';
export const REELS_KEY = 'reels';
export const DEFAULT_SHORTS_LIMIT = 10;
export const MIN_SHORTS_LIMIT = 1;
export const MAX_SHORTS_LIMIT = 200;
export const MAX_TIME_LIMIT_MIN = 600;
/** Active playback required before a Short counts. */
export const COUNT_AFTER_MS = 3000;
/** Days of history kept. */
export const HISTORY_DAYS = 120;
/** Safety cap on ids stored per day (only reachable with the limiter disabled). */
const MAX_IDS_PER_DAY = 2000;
/** Largest single watch-time increment accepted from a tab. */
export const MAX_TIME_DELTA_MS = 120_000;

const SHORT_ID = /^[A-Za-z0-9_-]{11}$/;
const REEL_ID = /^[A-Za-z0-9_-]{5,64}$/;

export type Platform = 'youtube' | 'instagram';

export interface PlatformInfo {
  id: Platform;
  /** chrome.storage key holding usage. */
  usageKey: typeof SHORTS_KEY | typeof REELS_KEY;
  /** Settings field holding the limiter settings. */
  settingsKey: 'wellbeing' | 'reels';
  plural: string;
  singular: string;
  site: string;
  homeUrl: string;
  isId(v: unknown): v is string;
  idFromUrl(url: string): string | null;
}

export function isShortId(v: unknown): v is string {
  return typeof v === 'string' && SHORT_ID.test(v);
}

export function isReelId(v: unknown): v is string {
  return typeof v === 'string' && REEL_ID.test(v);
}

/** Video id of a Shorts URL (youtube.com/shorts/<id>), or null for any other page. */
export function shortIdFromUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (!/(^|\.)youtube\.com$/.test(u.hostname)) return null;
  const m = /^\/shorts\/([A-Za-z0-9_-]{11})(?:[/?#]|$)/.exec(u.pathname);
  return m ? m[1] : null;
}

/** Shortcode of an Instagram Reel URL (instagram.com/reel/<code> or /reels/<code>). */
export function reelIdFromUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (!/(^|\.)instagram\.com$/.test(u.hostname)) return null;
  const m = /^\/reels?\/([A-Za-z0-9_-]{5,64})(?:[/?#]|$)/.exec(u.pathname);
  return m && m[1] !== 'audio' ? m[1] : null;
}

export const PLATFORMS: Record<Platform, PlatformInfo> = {
  youtube: {
    id: 'youtube',
    usageKey: SHORTS_KEY,
    settingsKey: 'wellbeing',
    plural: 'Shorts',
    singular: 'Short',
    site: 'YouTube',
    homeUrl: '/',
    isId: isShortId,
    idFromUrl: shortIdFromUrl,
  },
  instagram: {
    id: 'instagram',
    usageKey: REELS_KEY,
    settingsKey: 'reels',
    plural: 'Reels',
    singular: 'Reel',
    site: 'Instagram',
    homeUrl: '/',
    isId: isReelId,
    idFromUrl: reelIdFromUrl,
  },
};

export function limiterSettings(settings: Settings, platform: Platform): WellbeingSettings {
  return settings[PLATFORMS[platform].settingsKey];
}

export function defaultWellbeing(): WellbeingSettings {
  return { enabled: true, dailyLimit: DEFAULT_SHORTS_LIMIT, timeLimitMin: 0, strict: false, pending: null };
}

export function emptyUsage(): ShortsUsage {
  return { days: {} };
}

const clampLimit = (n: number) => Math.round(Math.min(MAX_SHORTS_LIMIT, Math.max(MIN_SHORTS_LIMIT, n)));
const clampTime = (n: number) => Math.round(Math.min(MAX_TIME_LIMIT_MIN, Math.max(0, n)));

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function normWellbeing(v: unknown): WellbeingSettings {
  const d = defaultWellbeing();
  if (!isObj(v)) return d;
  const limit = finite(v.dailyLimit) ? clampLimit(v.dailyLimit) : d.dailyLimit;
  const time = finite(v.timeLimitMin) ? clampTime(v.timeLimitMin) : 0;
  const p = v.pending;
  const pending =
    isObj(p) && isDateKey(p.effectiveDate)
      ? {
          enabled: typeof p.enabled === 'boolean' ? p.enabled : d.enabled,
          dailyLimit: finite(p.dailyLimit) ? clampLimit(p.dailyLimit) : limit,
          timeLimitMin: finite(p.timeLimitMin) ? clampTime(p.timeLimitMin) : time,
          strict: typeof p.strict === 'boolean' ? p.strict : false,
          effectiveDate: p.effectiveDate,
        }
      : null;
  return {
    enabled: typeof v.enabled === 'boolean' ? v.enabled : d.enabled,
    dailyLimit: limit,
    timeLimitMin: time,
    strict: typeof v.strict === 'boolean' ? v.strict : d.strict,
    pending,
  };
}

export function normShortsUsage(v: unknown, isId: (v: unknown) => v is string = isShortId): ShortsUsage {
  const out: ShortsUsage = { days: {} };
  if (!isObj(v) || !isObj(v.days)) return out;
  for (const [k, day] of Object.entries(v.days)) {
    if (!isDateKey(k) || !isObj(day)) continue;
    const ids = Array.isArray(day.ids) ? Array.from(new Set(day.ids.filter(isId))).slice(0, MAX_IDS_PER_DAY) : [];
    const ms = finite(day.ms) ? Math.max(0, Math.round(day.ms)) : 0;
    out.days[k] = { ids, ms };
  }
  return out;
}

export interface EffectiveWellbeing {
  enabled: boolean;
  dailyLimit: number;
  /** 0 = no time limit. Optional for callers that only care about counts. */
  timeLimitMin?: number;
  strict: boolean;
}

/** Settings in force on `today` (a deferred strict-mode change applies once its date arrives). */
export function effectiveWellbeing(w: WellbeingSettings, today: DateKey): Required<EffectiveWellbeing> {
  if (w.pending && w.pending.effectiveDate <= today) {
    const p = w.pending;
    return { enabled: p.enabled, dailyLimit: p.dailyLimit, timeLimitMin: p.timeLimitMin, strict: p.strict };
  }
  return { enabled: w.enabled, dailyLimit: w.dailyLimit, timeLimitMin: w.timeLimitMin, strict: w.strict };
}

/** Folds a due pending change into the active settings. */
export function settleWellbeing(w: WellbeingSettings, today: DateKey): WellbeingSettings {
  if (!w.pending || w.pending.effectiveDate > today) return w;
  return { ...effectiveWellbeing(w, today), pending: null };
}

/** Stricter of two time limits, where 0 means "no limit" (the loosest). */
const tighterTime = (a: number, b: number) => (a === 0 ? b : b === 0 ? a : Math.min(a, b));

/**
 * Applies a settings change. Without strict mode everything applies immediately.
 * In strict mode, tightening (enabling, lowering a limit, turning strict on) applies now,
 * while relaxing (disabling, raising a limit, turning strict off) is deferred to tomorrow.
 */
export function changeWellbeing(w: WellbeingSettings, patch: Partial<EffectiveWellbeing>, today: DateKey): WellbeingSettings {
  const base = effectiveWellbeing(w, today);
  const pendingDue = !!w.pending && w.pending.effectiveDate > today;
  // What the user ultimately wants: their patch over any change already scheduled.
  const prior: Required<EffectiveWellbeing> =
    pendingDue && w.pending
      ? { enabled: w.pending.enabled, dailyLimit: w.pending.dailyLimit, timeLimitMin: w.pending.timeLimitMin, strict: w.pending.strict }
      : base;
  const desired: Required<EffectiveWellbeing> = { ...prior, ...(patch as Partial<Required<EffectiveWellbeing>>) };
  desired.dailyLimit = clampLimit(desired.dailyLimit);
  desired.timeLimitMin = clampTime(desired.timeLimitMin);

  if (!base.strict) return { ...desired, pending: null };

  const now: Required<EffectiveWellbeing> = {
    enabled: base.enabled || desired.enabled,
    dailyLimit: Math.min(base.dailyLimit, desired.dailyLimit),
    timeLimitMin: tighterTime(base.timeLimitMin, desired.timeLimitMin),
    strict: true,
  };
  const same =
    now.enabled === desired.enabled && now.dailyLimit === desired.dailyLimit && now.timeLimitMin === desired.timeLimitMin && now.strict === desired.strict;
  return { ...now, pending: same ? null : { ...desired, effectiveDate: addDays(today, 1) } };
}

/**
 * Replacing wellbeing settings wholesale (reset, import, erase) goes through the same
 * strict-mode rules as a manual change, so it can't be used to bypass the limit.
 */
export function protectWellbeing(current: WellbeingSettings, incoming: WellbeingSettings, today: DateKey): WellbeingSettings {
  if (!effectiveWellbeing(current, today).strict) return incoming;
  return changeWellbeing(current, effectiveWellbeing(incoming, today), today);
}

/** Human-readable list of deferred changes, e.g. "limit 10 → 15, limiter off". */
export function describePending(w: WellbeingSettings, today: DateKey): string | null {
  if (!w.pending || w.pending.effectiveDate <= today) return null;
  const p = w.pending;
  const parts: string[] = [];
  if (p.dailyLimit !== w.dailyLimit) parts.push(`daily limit ${w.dailyLimit} → ${p.dailyLimit}`);
  if (p.timeLimitMin !== w.timeLimitMin) parts.push(`time limit ${w.timeLimitMin || 'off'} → ${p.timeLimitMin ? `${p.timeLimitMin} min` : 'off'}`);
  if (p.enabled !== w.enabled) parts.push(p.enabled ? 'limiter on' : 'limiter off');
  if (p.strict !== w.strict) parts.push(p.strict ? 'strict mode on' : 'strict mode off');
  return parts.length ? parts.join(', ') : null;
}

export function dayOf(usage: ShortsUsage, date: DateKey): ShortsDay {
  return usage.days[date] ?? { ids: [], ms: 0 };
}

export function timeLimitReached(usage: ShortsUsage, eff: EffectiveWellbeing, today: DateKey): boolean {
  const t = eff.timeLimitMin ?? 0;
  return eff.enabled && t > 0 && dayOf(usage, today).ms >= t * 60_000;
}

export type ShortVerdict =
  | { allowed: true; counted: boolean }
  | { allowed: false; counted: false; reason?: 'time' };

/**
 * Whether a Short may play: already-counted Shorts stay watchable, new ones need allowance.
 * Once a daily time limit is used up, nothing plays.
 */
export function verdictFor(usage: ShortsUsage, eff: EffectiveWellbeing, today: DateKey, id: string): ShortVerdict {
  if (timeLimitReached(usage, eff, today)) return { allowed: false, counted: false, reason: 'time' };
  const day = dayOf(usage, today);
  if (day.ids.includes(id)) return { allowed: true, counted: true };
  if (eff.enabled && day.ids.length >= eff.dailyLimit) return { allowed: false, counted: false };
  return { allowed: true, counted: false };
}

export type CountResult =
  | { status: 'counted'; count: number }
  | { status: 'duplicate'; count: number }
  | { status: 'blocked'; count: number };

/** Records one Short for `today`. Idempotent per id and never exceeds the limit. */
export function recordShort(usage: ShortsUsage, eff: EffectiveWellbeing, today: DateKey, id: string): { usage: ShortsUsage; result: CountResult } {
  const day = dayOf(usage, today);
  if (day.ids.includes(id)) return { usage, result: { status: 'duplicate', count: day.ids.length } };
  if ((eff.enabled && day.ids.length >= eff.dailyLimit) || day.ids.length >= MAX_IDS_PER_DAY) {
    return { usage, result: { status: 'blocked', count: day.ids.length } };
  }
  const next: ShortsDay = { ids: [...day.ids, id], ms: day.ms };
  return { usage: { days: { ...usage.days, [today]: next } }, result: { status: 'counted', count: next.ids.length } };
}

export function addWatchTime(usage: ShortsUsage, date: DateKey, ms: number): ShortsUsage {
  const delta = Math.round(Math.min(MAX_TIME_DELTA_MS, Math.max(0, ms)));
  if (!delta) return usage;
  const day = dayOf(usage, date);
  return { days: { ...usage.days, [date]: { ids: day.ids, ms: day.ms + delta } } };
}

/** Drops days older than the history window (and days in the future, e.g. after a clock change). */
export function pruneUsage(usage: ShortsUsage, today: DateKey, keepDays = HISTORY_DAYS): ShortsUsage {
  const oldest = addDays(today, -(keepDays - 1));
  const days: ShortsUsage['days'] = {};
  let dropped = false;
  for (const [k, v] of Object.entries(usage.days)) {
    if (k >= oldest && k <= addDays(today, 1)) days[k] = v;
    else dropped = true;
  }
  return dropped ? { days } : usage;
}

/** Keeps only today's entry (used by "Erase all data": the current allowance is never reset). */
export function clearHistory(usage: ShortsUsage, today: DateKey): ShortsUsage {
  return usage.days[today] ? { days: { [today]: usage.days[today] } } : { days: {} };
}

/** Next local midnight after `now` (epoch ms). DST-safe because it uses calendar arithmetic. */
export function nextMidnight(now: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

export function formatResetCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function formatWatchTime(ms: number): string {
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h}h ${min % 60}m` : `${h}h`;
}

export interface ShortsPoint {
  date: DateKey;
  count: number;
  ms: number;
}

export function shortsSeries(usage: ShortsUsage, dates: DateKey[]): ShortsPoint[] {
  return dates.map((date) => {
    const d = dayOf(usage, date);
    return { date, count: d.ids.length, ms: d.ms };
  });
}

export function todayKey(now = Date.now()): DateKey {
  return toDateKey(new Date(now));
}
