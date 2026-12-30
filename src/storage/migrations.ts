/**
 * Versioned storage migrations. Each step upgrades raw storage from version N-1 to N.
 * Before the first step runs, a snapshot of the previous data is saved under
 * `backup:v<old>` so nothing can be lost even if a migration had a bug.
 *
 * Migrations are idempotent (they normalize and rewrite), so it is safe for the service
 * worker (onInstalled) and an already-open page to run them at the same time.
 * Data written by a *newer* version is never touched (downgrade protection).
 */
import type { StorageAdapter } from './adapter';
import { SCHEMA_VERSION } from '../lib/defaults';
import { normalizeKey, STORE_KEYS } from '../lib/normalize';
import type { StoreKey } from '../types';

type Raw = Record<string, unknown>;

/** Keys every step rewrites through the current normalizers. */
const NORMALIZED: StoreKey[] = STORE_KEYS.filter((k) => k !== 'bgImage');

export const MIGRATIONS: Record<number, (raw: Raw) => Raw> = {
  /**
   * v1 → v2: settings gain the grid layout (converted from the rows/columns layout, new
   * widgets hidden), Deep Work, Task-to-Unlock, site limits, Reels, appearance and module
   * flags; tasks/templates gain `mandatory`; focus sessions gain `deep`; new tracker keys
   * are created empty. All of this is expressed by the normalizers, which fill defaults
   * while keeping every existing value.
   */
  2: (raw) => {
    const out: Raw = {};
    for (const key of NORMALIZED) out[key] = normalizeKey(key, raw[key]);
    return out;
  },
};

export interface MigrationResult {
  from: number;
  to: number;
  migrated: boolean;
}

export function storedVersion(raw: Raw): number {
  const v = raw.schemaVersion;
  // Data without a version marker but with settings predates versioning: treat as v1.
  if (typeof v !== 'number' || !Number.isFinite(v)) return raw.settings === undefined ? SCHEMA_VERSION : 1;
  return Math.floor(v);
}

/** Runs pending migrations against storage. Safe to call on every startup. */
export async function runMigrations(adapter: StorageAdapter): Promise<MigrationResult> {
  const raw = await adapter.get([...STORE_KEYS, 'schemaVersion']);
  const from = storedVersion(raw);
  if (from >= SCHEMA_VERSION) {
    if (raw.schemaVersion === undefined) await adapter.set({ schemaVersion: SCHEMA_VERSION });
    return { from, to: from, migrated: false };
  }
  const backup: Raw = {};
  for (const k of STORE_KEYS) if (k !== 'bgImage' && raw[k] !== undefined) backup[k] = raw[k];
  await adapter.set({ [`backup:v${from}`]: { at: Date.now(), schemaVersion: from, data: backup } });

  let data: Raw = { ...raw };
  for (let v = from + 1; v <= SCHEMA_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (step) data = { ...data, ...step(data) };
  }
  const patch: Raw = { schemaVersion: SCHEMA_VERSION };
  for (const k of NORMALIZED) patch[k] = data[k];
  await adapter.set(patch);
  return { from, to: SCHEMA_VERSION, migrated: true };
}
