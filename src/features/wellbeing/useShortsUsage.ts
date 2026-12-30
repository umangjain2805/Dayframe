/**
 * Read-only view of Shorts usage for the dashboard. The `shorts` key is written only by the
 * service worker, so the page never writes it (no cross-context write races).
 */
import { useSyncExternalStore } from 'react';
import type { ShortsUsage } from '../../types';
import { storage } from '../../storage/adapter';
import { isExtension } from '../../lib/env';
import { normShortsUsage, SHORTS_KEY } from '../../lib/wellbeing';

let usage: ShortsUsage = { days: {} };
let started = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function start() {
  if (started) return;
  started = true;
  void storage.get([SHORTS_KEY]).then((raw) => {
    usage = normShortsUsage(raw[SHORTS_KEY]);
    emit();
  });
  storage.subscribe((changes) => {
    if (!(SHORTS_KEY in changes)) return;
    usage = normShortsUsage(changes[SHORTS_KEY].newValue);
    emit();
  });
}

export function useShortsUsage(): ShortsUsage {
  return useSyncExternalStore(
    (l) => {
      start();
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => usage,
  );
}

/** Asks the service worker to drop history (today's count is always kept). */
export async function clearShortsHistory(): Promise<void> {
  if (isExtension) await chrome.runtime.sendMessage({ type: 'shorts:clear-history' });
}
