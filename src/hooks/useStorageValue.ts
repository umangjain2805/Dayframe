/**
 * Read-only, lazily loaded view of storage keys written only by the service worker
 * (shorts, reels, screentime). Pages never write them, so there are no cross-context write
 * races, and a key is only read once some component actually needs it.
 */
import { useSyncExternalStore } from 'react';
import { storage } from '../storage/adapter';

interface Entry<T> {
  value: T;
  loaded: boolean;
  started: boolean;
  listeners: Set<() => void>;
}

const entries = new Map<string, Entry<unknown>>();

function entryFor<T>(key: string, normalize: (v: unknown) => T): Entry<T> {
  let e = entries.get(key) as Entry<T> | undefined;
  if (!e) {
    e = { value: normalize(undefined), loaded: false, started: false, listeners: new Set() };
    entries.set(key, e as Entry<unknown>);
  }
  if (!e.started) {
    e.started = true;
    const entry = e;
    const emit = () => entry.listeners.forEach((l) => l());
    void storage.get([key]).then((raw) => {
      entry.value = normalize(raw[key]);
      entry.loaded = true;
      emit();
    });
    storage.subscribe((changes) => {
      if (!(key in changes)) return;
      entry.value = normalize(changes[key].newValue);
      entry.loaded = true;
      emit();
    });
  }
  return e;
}

export function useStorageValue<T>(key: string, normalize: (v: unknown) => T): T {
  const e = entryFor(key, normalize);
  return useSyncExternalStore(
    (l) => {
      e.listeners.add(l);
      return () => e.listeners.delete(l);
    },
    () => e.value,
  );
}
