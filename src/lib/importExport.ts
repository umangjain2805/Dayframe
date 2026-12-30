import type { AppData, DateKey, ShortsUsage, StoreKey } from '../types';
import { SCHEMA_VERSION } from './defaults';
import { isObj, normalizeKey, STORE_KEYS } from './normalize';
import { idleState } from './pomodoro';
import { isReelId, isShortId, normShortsUsage } from './wellbeing';
import { normScreenTimeData, type ScreenTimeData } from './screentime';

export const EXPORT_APP_ID = 'dayframe';

/** Keys that are exported. The running timer and temporary exceptions are device-local. */
export const EXPORT_KEYS: StoreKey[] = STORE_KEYS.filter((k) => k !== 'pomodoro' && k !== 'allowances');

/** Usage history written by the service worker (exported alongside the data). */
export interface UsageHistory {
  shorts: ShortsUsage;
  reels: ShortsUsage;
  screentime: ScreenTimeData;
}

export interface ExportFile {
  app: typeof EXPORT_APP_ID;
  schemaVersion: number;
  exportedAt: string;
  data: Partial<AppData>;
  history?: UsageHistory;
}

export function buildExport(data: AppData, now = new Date(), history?: UsageHistory): ExportFile {
  const out: Partial<AppData> = {};
  for (const k of EXPORT_KEYS) (out as Record<string, unknown>)[k] = data[k];
  return { app: EXPORT_APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), data: out, ...(history ? { history } : {}) };
}

export type ImportResult = { ok: true; data: Partial<AppData>; history: UsageHistory | null; summary: string } | { ok: false; error: string };

export function parseImport(text: string, now = Date.now()): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }
  if (typeof parsed !== 'object' || parsed === null) return { ok: false, error: 'Unexpected file contents.' };
  const file = parsed as Record<string, unknown>;
  if (file.app !== EXPORT_APP_ID || typeof file.data !== 'object' || file.data === null) {
    return { ok: false, error: 'This does not look like a Dayframe export.' };
  }
  if (typeof file.schemaVersion === 'number' && file.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, error: 'This export was made by a newer version of Dayframe.' };
  }
  // Older (v1) exports go through the same normalizers as a storage migration.
  const raw = file.data as Record<string, unknown>;
  const data: Partial<AppData> = {};
  for (const k of EXPORT_KEYS) {
    if (k in raw) (data as Record<string, unknown>)[k] = normalizeKey(k, raw[k]);
  }
  if (data.settings) data.pomodoro = idleState('focus', data.settings.pomodoro, 0, now);
  const h = isObj(file.history) ? file.history : null;
  const history: UsageHistory | null = h
    ? { shorts: normShortsUsage(h.shorts, isShortId), reels: normShortsUsage(h.reels, isReelId), screentime: normScreenTimeData(h.screentime) }
    : null;
  const summary = [
    data.tasks && `${data.tasks.length} tasks`,
    data.habits && `${data.habits.length} habits`,
    data.events && `${data.events.length} events`,
    data.notes && `${data.notes.items.length} notes`,
    data.links && `${data.links.length} links`,
    data.dsa && data.dsa.problems.length > 0 && `${data.dsa.problems.length} problems`,
    data.learning && data.learning.roadmaps.length > 0 && `${data.learning.roadmaps.length} roadmaps`,
    data.projects && data.projects.items.length > 0 && `${data.projects.items.length} projects`,
    data.internships && data.internships.apps.length > 0 && `${data.internships.apps.length} applications`,
    data.speaking && data.speaking.sessions.length > 0 && `${data.speaking.sessions.length} speaking sessions`,
    history && Object.keys(history.screentime.days).length > 0 && `${Object.keys(history.screentime.days).length} days of screen time`,
  ]
    .filter(Boolean)
    .join(', ');
  return { ok: true, data, history, summary: summary || 'settings' };
}

/**
 * Merges imported history into the current one. Today's entry always stays as it is, so an
 * old backup can never reset today's allowance (strict or not).
 */
export function mergeHistory<T extends { days: Record<DateKey, unknown> }>(current: T, incoming: T, today: DateKey): T {
  const days = { ...incoming.days, ...current.days };
  if (current.days[today] === undefined) delete days[today];
  return { ...current, days } as T;
}
