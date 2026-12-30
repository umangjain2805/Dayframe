/**
 * Completes a due Pomodoro phase. Runs in the service worker (extension) or the page
 * (dev server). It works directly on persisted storage, so completion is recorded exactly
 * once even if several tabs are open.
 */
import type { FocusSession, PomodoroState } from '../types';
import { normalizeKey } from '../lib/normalize';
import { completePhase, completionMessage, isDue } from '../lib/pomodoro';
import type { StorageAdapter } from '../storage/adapter';
import { uid } from '../lib/id';

export interface Notifier {
  (title: string, message: string): void;
}

let chain: Promise<unknown> = Promise.resolve();

/** Serializes runs so concurrent triggers (alarm + tab message) can't double-complete. */
export function processPomodoro(adapter: StorageAdapter, notify: Notifier, now = Date.now()): Promise<PomodoroState | null> {
  const run = chain.then(() => processOnce(adapter, notify, now));
  chain = run.catch(() => undefined);
  return run;
}

async function processOnce(adapter: StorageAdapter, notify: Notifier, now: number): Promise<PomodoroState | null> {
  const raw = await adapter.get(['pomodoro', 'settings', 'stats']);
  const settings = normalizeKey('settings', raw.settings);
  const state = normalizeKey('pomodoro', raw.pomodoro);
  if (!isDue(state, now)) return null;

  const { next, finished, focusMinutes, deep } = completePhase(state, settings.pomodoro, now);
  const patch: Record<string, unknown> = { pomodoro: next };
  if (finished === 'focus') {
    const stats = normalizeKey('stats', raw.stats);
    const session: FocusSession = { id: uid('f'), completedAt: state.endsAt ?? now, minutes: focusMinutes, deep };
    patch.stats = { ...stats, focusSessions: [...stats.focusSessions, session] };
  }
  await adapter.set(patch);

  // Skip stale notifications (e.g. the browser was closed when the timer ended).
  const late = now - (state.endsAt ?? now);
  if (settings.pomodoro.notifications && late < 2 * 60_000) {
    const { title, message } = completionMessage(finished, next, deep);
    notify(title, message);
  }
  return next;
}
