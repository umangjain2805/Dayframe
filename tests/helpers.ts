import type { Changes, StorageAdapter } from '../src/storage/adapter';

/** In-memory storage adapter that emits change events like chrome.storage. */
export function memoryAdapter(initial: Record<string, unknown>): StorageAdapter & { data: Record<string, unknown>; writes: number } {
  const data = { ...initial };
  const subs = new Set<(c: Changes) => void>();
  return {
    data,
    writes: 0,
    async get(keys) {
      return Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, structuredClone(data[k])]));
    },
    async set(items) {
      this.writes++;
      Object.assign(data, structuredClone(items));
      const changes = Object.fromEntries(Object.entries(items).map(([k, v]) => [k, { newValue: v }]));
      subs.forEach((s) => s(changes));
    },
    async remove(keys) {
      keys.forEach((k) => delete data[k]);
    },
    subscribe(cb) {
      subs.add(cb);
      return () => subs.delete(cb);
    },
  };
}
