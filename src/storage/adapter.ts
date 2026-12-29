/**
 * Storage adapter: chrome.storage.local inside the extension, localStorage in the dev
 * server. Both expose change events so multiple tabs stay in sync.
 */
import { isExtension } from '../lib/env';

export type Changes = Record<string, { newValue?: unknown }>;

export interface StorageAdapter {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
  subscribe(cb: (changes: Changes) => void): () => void;
}

export const chromeAdapter: StorageAdapter = {
  get: (keys) => chrome.storage.local.get(keys),
  set: (items) => chrome.storage.local.set(items),
  remove: (keys) => chrome.storage.local.remove(keys),
  subscribe(cb) {
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local') cb(changes);
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  },
};

const PREFIX = 'dayframe:';

export const localAdapter: StorageAdapter = {
  async get(keys) {
    const out: Record<string, unknown> = {};
    for (const k of keys) {
      const raw = localStorage.getItem(PREFIX + k);
      if (raw !== null) {
        try {
          out[k] = JSON.parse(raw);
        } catch {
          /* ignore corrupt entry */
        }
      }
    }
    return out;
  },
  async set(items) {
    for (const [k, v] of Object.entries(items)) localStorage.setItem(PREFIX + k, JSON.stringify(v));
  },
  async remove(keys) {
    for (const k of keys) localStorage.removeItem(PREFIX + k);
  },
  subscribe(cb) {
    const listener = (e: StorageEvent) => {
      if (!e.key?.startsWith(PREFIX)) return;
      let newValue: unknown;
      try {
        newValue = e.newValue === null ? undefined : JSON.parse(e.newValue);
      } catch {
        return;
      }
      cb({ [e.key.slice(PREFIX.length)]: { newValue } });
    };
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  },
};

export const storage: StorageAdapter = isExtension ? chromeAdapter : localAdapter;
