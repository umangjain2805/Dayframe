/**
 * Local video storage for Speak & Reflect. Recordings live only in this browser's IndexedDB
 * (never uploaded) and are deleted automatically 5 days after creation. Session metadata
 * (topic, scores, notes) lives in chrome.storage and outlives the video.
 *
 * The VideoStore interface lets the cleanup logic be tested without a browser.
 */
import type { StorageAdapter } from '../storage/adapter';
import { normalizeKey } from './normalize';
import { expiredSessions, markVideoDeleted, VIDEO_TTL_MS } from './speaking';

export interface VideoRecord {
  id: string;
  blob: Blob;
  mime: string;
  createdAt: number;
  size: number;
}

export interface VideoStore {
  put(rec: VideoRecord): Promise<void>;
  get(id: string): Promise<VideoRecord | null>;
  delete(id: string): Promise<void>;
  /** Ids and creation times only; does not load the blobs. */
  list(): Promise<{ id: string; createdAt: number }[]>;
  clear(): Promise<void>;
}

const DB_NAME = 'dayframe-speaking';
const STORE = 'videos';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB unavailable'));
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB error'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB aborted (storage may be full)'));
    });
  } finally {
    db.close();
  }
}

export const idbVideoStore: VideoStore = {
  put: async (rec) => void (await run('readwrite', (s) => s.put(rec))),
  get: async (id) => ((await run('readonly', (s) => s.get(id))) as VideoRecord | undefined) ?? null,
  delete: async (id) => void (await run('readwrite', (s) => s.delete(id))),
  async list() {
    const db = await open();
    try {
      return await new Promise<{ id: string; createdAt: number }[]>((resolve, reject) => {
        const out: { id: string; createdAt: number }[] = [];
        const req = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
        req.onsuccess = () => {
          const c = req.result;
          if (!c) return resolve(out);
          const v = c.value as VideoRecord;
          out.push({ id: v.id, createdAt: v.createdAt });
          c.continue();
        };
        req.onerror = () => reject(req.error ?? new Error('IndexedDB error'));
      });
    } finally {
      db.close();
    }
  },
  clear: async () => void (await run('readwrite', (s) => s.clear())),
};

export interface CleanupResult {
  deletedVideos: number;
  updatedSessions: number;
}

/**
 * Deletes every video older than 5 days (judged by the video's own creation time, so it
 * works even if the metadata is missing) and marks the matching sessions as video-deleted.
 * Also reconciles sessions that claim a video which no longer exists (e.g. the browser's
 * site data was cleared). Idempotent and safe to run from several contexts at once.
 */
export async function cleanupExpiredVideos(videos: VideoStore, storage: StorageAdapter, now = Date.now()): Promise<CleanupResult> {
  const records = await videos.list();
  const gone = new Set<string>();
  for (const r of records) {
    if (r.createdAt + VIDEO_TTL_MS <= now) {
      await videos.delete(r.id);
      gone.add(r.id);
    }
  }
  const alive = new Set(records.filter((r) => !gone.has(r.id)).map((r) => r.id));

  const raw = await storage.get(['speaking']);
  let state = normalizeKey('speaking', raw.speaking);
  let updated = 0;
  for (const s of state.sessions) {
    if (!s.hasVideo) continue;
    if (!alive.has(s.id) || expiredSessions({ sessions: [s] }, now).length) {
      state = markVideoDeleted(state, s.id, now);
      updated++;
    }
  }
  if (updated) await storage.set({ speaking: state });
  return { deletedVideos: gone.size, updatedSessions: updated };
}
