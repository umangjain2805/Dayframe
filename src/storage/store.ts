/**
 * In-memory app store backed by persistent storage. Each top-level key is stored
 * separately so a change to one domain doesn't rewrite the others. Changes made in other
 * tabs (or by the service worker) arrive via the adapter's change events.
 */
import { useSyncExternalStore } from 'react';
import type { AppData, StoreKey } from '../types';
import { defaultData, SCHEMA_VERSION } from '../lib/defaults';
import { normalizeKey, STORE_KEYS } from '../lib/normalize';
import { storage, type StorageAdapter } from './adapter';
import { runMigrations } from './migrations';

type Listener = () => void;

let state: AppData = defaultData();
const listeners = new Set<Listener>();
/** Serialized values this tab wrote that haven't echoed back through onChanged yet. */
const pending = new Map<StoreKey, string[]>();
let adapter: StorageAdapter = storage;
let unsubscribe: (() => void) | null = null;
let errorHandler: (msg: string) => void = (msg) => console.error(msg);

function emit() {
  for (const l of listeners) l();
}

export function onStoreError(fn: (msg: string) => void) {
  errorHandler = fn;
}

export async function initStore(customAdapter?: StorageAdapter): Promise<void> {
  if (customAdapter) adapter = customAdapter;
  // Upgrade older data first (no-op when current). Failure falls back to normalizing.
  await runMigrations(adapter).catch((err: unknown) => console.error('Dayframe: migration failed', err));
  const raw = await adapter.get([...STORE_KEYS, 'schemaVersion']);
  const next = { ...state };
  const missing: Record<string, unknown> = {};
  for (const key of STORE_KEYS) {
    (next as Record<string, unknown>)[key] = normalizeKey(key, raw[key]);
    if (raw[key] === undefined && key !== 'bgImage') missing[key] = next[key];
  }
  state = next;
  // Persist first-run defaults so every tab and the service worker see the same data.
  if (raw.schemaVersion === undefined) missing.schemaVersion = SCHEMA_VERSION;
  if (Object.keys(missing).length) await adapter.set(missing).catch(() => undefined);

  unsubscribe?.();
  unsubscribe = adapter.subscribe((changes) => {
    let changed = false;
    for (const [k, change] of Object.entries(changes)) {
      if (!(STORE_KEYS as string[]).includes(k)) continue;
      const key = k as StoreKey;
      const serialized = JSON.stringify(change.newValue ?? null);
      const queue = pending.get(key);
      const echoIdx = queue ? queue.indexOf(serialized) : -1;
      if (queue && echoIdx !== -1) {
        // Our own write echoing back; drop it and anything older.
        queue.splice(0, echoIdx + 1);
        continue;
      }
      state = { ...state, [key]: normalizeKey(key, change.newValue) } as AppData;
      changed = true;
    }
    if (changed) emit();
  });
  emit();
}

export function getState(): AppData {
  return state;
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Updates one key in memory immediately and persists it. */
export function setKey<K extends StoreKey>(key: K, updater: AppData[K] | ((prev: AppData[K]) => AppData[K])): void {
  const prev = state[key];
  const next = typeof updater === 'function' ? (updater as (p: AppData[K]) => AppData[K])(prev) : updater;
  if (next === prev) return;
  state = { ...state, [key]: next };
  emit();
  persist({ [key]: next } as Partial<AppData>);
}

/** Updates several keys at once (single storage write). */
export function setMany(patch: Partial<AppData>): void {
  state = { ...state, ...patch };
  emit();
  persist(patch);
}

function persist(patch: Partial<AppData>) {
  const items: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    const key = k as StoreKey;
    const q = pending.get(key) ?? [];
    q.push(JSON.stringify(v ?? null));
    if (q.length > 50) q.shift();
    pending.set(key, q);
    items[key] = v;
  }
  adapter.set(items).catch((err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    errorHandler(/quota/i.test(msg) ? 'Storage is full. Try removing the background image.' : `Could not save: ${msg}`);
  });
}

/** Removes all stored data and restores defaults. */
export function resetAll(keep: StoreKey[] = []): void {
  const fresh = defaultData();
  const patch: Partial<AppData> = {};
  for (const k of STORE_KEYS) if (!keep.includes(k)) (patch as Record<string, unknown>)[k] = fresh[k];
  setMany(patch);
}

export function useStore<K extends StoreKey>(key: K): AppData[K] {
  return useSyncExternalStore(
    subscribe,
    () => state[key],
    () => state[key],
  );
}
