/**
 * Digital Wellbeing: pure logic for the YouTube Shorts limiter, shared by the dashboard,
 * the service worker (the only writer of usage data) and the YouTube content script.
 *
 * Usage is keyed by local calendar date, so the daily allowance "resets" at local midnight
 * without any timer: a new day simply has no entry yet.
 */
import type { DateKey, ShortsDay, ShortsUsage, WellbeingSettings } from '../types';
import { addDays, isDateKey, toDateKey } from './date';

export const SHORTS_KEY = 'shorts';
export const DEFAULT_SHORTS_LIMIT = 10;
export const MIN_SHORTS_LIMIT = 1;
export const MAX_SHORTS_LIMIT = 200;
/** Active playback required before a Short counts. */
export const COUNT_AFTER_MS = 3000;
/** Days of history kept. */
export const HISTORY_DAYS = 120;
/** Safety cap on ids stored per day (only reachable with the limiter disabled). */
const MAX_IDS_PER_DAY = 2000;
/** Largest single watch-time increment accepted from a tab. */
export const MAX_TIME_DELTA_MS = 120_000;

const SHORT_ID = /^[A-Za-z0-9_-]{11}$/;

export function defaultWellbeing(): WellbeingSettings {
  return { enabled: true, dailyLimit: DEFAULT_SHORTS_LIMIT, strict: false, pending: null };
}

export function emptyUsage(): ShortsUsage {
  return { days: {} };
}

export function isShortId(v: unknown): v is string {
  return typeof v === 'string' && SHORT_ID.test(v);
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

const clampLimit = (n: number) => Math.round(Math.min(MAX_SHORTS_LIMIT, Math.max(MIN_SHORTS_LIMIT, n)));

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export function normWellbeing(v: unknown): WellbeingSettings {
  const d = defaultWellbeing();
  if (!isObj(v)) return d;
  const limit = typeof v.dailyLimit === 'number' && Number.isFinite(v.dailyLimit) ? clampLimit(v.dailyLimit) : d.dailyLimit;
  const p = v.pending;
  const pending =
    isObj(p) && isDateKey(p.effectiveDate)
      ? {
          enabled: typeof p.enabled === 'boolean' ? p.enabled : d.enabled,
          dailyLimit: typeof p.dailyLimit === 'number' && Number.isFinite(p.dailyLimit) ? clampLimit(p.dailyLimit) : limit,
          strict: typeof p.strict === 'boolean' ? p.strict : false,
          effectiveDate: p.effectiveDate,
        }
      : null;
  return {
    enabled: typeof v.enabled === 'boolean' ? v.enabled : d.enabled,
    dailyLimit: limit,
    strict: typeof v.strict === 'boolean' ? v.strict : d.strict,
    pending,
  };
}

export function normShortsUsage(v: unknown): ShortsUsage {
  const out: ShortsUsage = { days: {} };
  if (!isObj(v) || !isObj(v.days)) return out;
  for (const [k, day] of Object.entries(v.days)) {
    if (!isDateKey(k) || !isObj(day)) continue;
    const ids = Array.isArray(day.ids) ? Array.from(new Set(day.ids.filter(isShortId))).slice(0, MAX_IDS_PER_DAY) : [];
    const ms = typeof day.ms === 'number' && Number.isFinite(day.ms) ? Math.max(0, Math.round(day.ms)) : 0;
    out.days[k] = { ids, ms };
  }
  return out;
}

export interface EffectiveWellbeing {
  enabled: boolean;
  dailyLimit: number;
  strict: boolean;
}

/** Settings in force on `today` (a deferred strict-mode change applies once its date arrives). */
export function effectiveWellbeing(w: WellbeingSettings, today: DateKey): EffectiveWellbeing {
  if (w.pending && w.pending.effectiveDate <= today) {
    return { enabled: w.pending.enabled, dailyLimit: w.pending.dailyLimit, strict: w.pending.strict };
  }
  return { enabled: w.enabled, dailyLimit: w.dailyLimit, strict: w.strict };
}

/** Folds a due pending change into the active settings. */
export function settleWellbeing(w: WellbeingSettings, today: DateKey): WellbeingSettings {
  if (!w.pending || w.pending.effectiveDate > today) return w;
  return { ...effectiveWellbeing(w, today), pending: null };
}

/**
 * Applies a settings change. Without strict mode everything applies immediately.
 * In strict mode, tightening (enabling, lowering the limit, turning strict on) applies now,
 * while relaxing (disabling, raising the limit, turning strict off) is deferred to tomorrow.
 */
export function changeWellbeing(w: WellbeingSettings, patch: Partial<EffectiveWellbeing>, today: DateKey): WellbeingSettings {
  const base = effectiveWellbeing(w, today);
  const pendingDue = !!w.pending && w.pending.effectiveDate > today;
  // What the user ultimately wants: their patch over any change already scheduled.
  const desired: EffectiveWellbeing = {
    ...(pendingDue && w.pending ? { enabled: w.pending.enabled, dailyLimit: w.pending.dailyLimit, strict: w.pending.strict } : base),
    ...patch,
  };
  desired.dailyLimit = clampLimit(desired.dailyLimit);

  if (!base.strict) return { ...desired, pending: null };

  const now: EffectiveWellbeing = {
    enabled: base.enabled || desired.enabled,
    dailyLimit: Math.min(base.dailyLimit, desired.dailyLimit),
    strict: true,
  };
  const same = now.enabled === desired.enabled && now.dailyLimit === desired.dailyLimit && now.strict === desired.strict;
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
  if (p.enabled !== w.enabled) parts.push(p.enabled ? 'limiter on' : 'limiter off');
  if (p.strict !== w.strict) parts.push(p.strict ? 'strict mode on' : 'strict mode off');
  return parts.length ? parts.join(', ') : null;
}

export function dayOf(usage: ShortsUsage, date: DateKey): ShortsDay {
  return usage.days[date] ?? { ids: [], ms: 0 };
}

export type ShortVerdict =
  | { allowed: true; counted: boolean }
  | { allowed: false; counted: false };

/** Whether a Short may play: already-counted Shorts stay watchable, new ones need allowance. */
export function verdictFor(usage: ShortsUsage, eff: EffectiveWellbeing, today: DateKey, id: string): ShortVerdict {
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
