/**
 * Screen time (browser activity only): pure accumulation and aggregation.
 * Stored under `screentime` as milliseconds per domain per local date; written only by the
 * service worker, which measures the active tab of the focused window while the user is
 * not idle and the screen is not locked.
 */
import type { DateKey, SiteCategory } from '../types';
import { addDays, isDateKey, toDateKey } from './date';
import { categoryOf } from './domains';

export const SCREENTIME_KEY = 'screentime';
export const SCREENTIME_HISTORY_DAYS = 400;
/** Longest stretch credited in one go; longer gaps mean the browser wasn't observing (sleep). */
export const MAX_SEGMENT_MS = 90_000;

export interface ScreenTimeData {
  days: Record<DateKey, Record<string, number>>;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const HOST_RE = /^[a-z0-9.-]{1,253}$/;

export function normScreenTimeData(v: unknown): ScreenTimeData {
  const out: ScreenTimeData = { days: {} };
  if (!isObj(v) || !isObj(v.days)) return out;
  for (const [k, day] of Object.entries(v.days)) {
    if (!isDateKey(k) || !isObj(day)) continue;
    const clean: Record<string, number> = {};
    for (const [host, ms] of Object.entries(day))
      if (HOST_RE.test(host) && typeof ms === 'number' && Number.isFinite(ms) && ms > 0) clean[host] = Math.round(Math.min(ms, 86_400_000));
    out.days[k] = clean;
  }
  return out;
}

/** Credits [start, end) on `host`, splitting the interval at local midnights. */
export function addUsage(data: ScreenTimeData, host: string, start: number, end: number): ScreenTimeData {
  if (!host || !(end > start)) return data;
  const days = { ...data.days };
  let t = start;
  while (t < end) {
    const d = new Date(t);
    const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const sliceEnd = Math.min(end, midnight);
    const key = toDateKey(d);
    const day = { ...(days[key] ?? {}) };
    day[host] = Math.round((day[host] ?? 0) + (sliceEnd - t));
    days[key] = day;
    t = sliceEnd;
  }
  return { days };
}

export function pruneScreenTime(data: ScreenTimeData, today: DateKey, keepDays = SCREENTIME_HISTORY_DAYS): ScreenTimeData {
  const oldest = addDays(today, -(keepDays - 1));
  const tomorrow = addDays(today, 1);
  let dropped = false;
  const days: ScreenTimeData['days'] = {};
  for (const [k, v] of Object.entries(data.days)) {
    if (k >= oldest && k <= tomorrow) days[k] = v;
    else dropped = true;
  }
  return dropped ? { days } : data;
}

export function dayUsage(data: ScreenTimeData, date: DateKey): Record<string, number> {
  return data.days[date] ?? {};
}

export function totalMs(day: Record<string, number>): number {
  let t = 0;
  for (const v of Object.values(day)) t += v;
  return t;
}

/** Usage summed over several dates, per host. */
export function rangeUsage(data: ScreenTimeData, dates: DateKey[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of dates) for (const [h, ms] of Object.entries(data.days[d] ?? {})) out[h] = (out[h] ?? 0) + ms;
  return out;
}

export function topSites(usage: Record<string, number>, n = 10): { host: string; ms: number }[] {
  return Object.entries(usage)
    .map(([host, ms]) => ({ host, ms }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, n);
}

export type CategoryTotals = Record<SiteCategory, number>;

export function byCategory(usage: Record<string, number>, overrides: Record<string, SiteCategory>): CategoryTotals {
  const out: CategoryTotals = { productive: 0, distracting: 0, neutral: 0 };
  for (const [h, ms] of Object.entries(usage)) out[categoryOf(h, overrides)] += ms;
  return out;
}

/** Usage today for each limited domain (subdomains count towards their parent entry). */
export function usageForDomain(day: Record<string, number>, domain: string): number {
  let t = 0;
  for (const [h, ms] of Object.entries(day)) if (h === domain || h.endsWith(`.${domain}`)) t += ms;
  return t;
}

export function formatDuration(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return ms >= 1000 ? `${Math.round(ms / 1000)}s` : '0m';
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h}h ${min % 60}m` : `${h}h`;
}

export function hours(ms: number, digits = 1): number {
  return Number((ms / 3_600_000).toFixed(digits));
}
