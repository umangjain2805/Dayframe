import type { AppData, StoreKey } from '../types';
import { SCHEMA_VERSION } from './defaults';
import { normalizeKey, STORE_KEYS } from './normalize';
import { idleState } from './pomodoro';

export const EXPORT_APP_ID = 'dayframe';

/** Keys that are exported. The running timer state is device-local and excluded. */
export const EXPORT_KEYS: StoreKey[] = STORE_KEYS.filter((k) => k !== 'pomodoro');

export interface ExportFile {
  app: typeof EXPORT_APP_ID;
  schemaVersion: number;
  exportedAt: string;
  data: Partial<AppData>;
}

export function buildExport(data: AppData, now = new Date()): ExportFile {
  const out: Partial<AppData> = {};
  for (const k of EXPORT_KEYS) (out as Record<string, unknown>)[k] = data[k];
  return { app: EXPORT_APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), data: out };
}

export type ImportResult = { ok: true; data: Partial<AppData>; summary: string } | { ok: false; error: string };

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
  const raw = file.data as Record<string, unknown>;
  const data: Partial<AppData> = {};
  for (const k of EXPORT_KEYS) {
    if (k in raw) (data as Record<string, unknown>)[k] = normalizeKey(k, raw[k]);
  }
  if (data.settings) data.pomodoro = idleState('focus', data.settings.pomodoro, 0, now);
  const summary = [
    data.tasks && `${data.tasks.length} tasks`,
    data.habits && `${data.habits.length} habits`,
    data.events && `${data.events.length} events`,
    data.notes && `${data.notes.items.length} notes`,
    data.links && `${data.links.length} links`,
  ]
    .filter(Boolean)
    .join(', ');
  return { ok: true, data, summary: summary || 'settings' };
}
