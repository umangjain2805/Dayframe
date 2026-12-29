import type { PomodoroPhase, PomodoroSettings } from '../../types';
import { getState, setKey, setMany } from '../../storage/store';
import { applySettings, completePhase, completionMessage, isDue, pause, reset, selectPhase, start } from '../../lib/pomodoro';
import { isExtension } from '../../lib/env';
import { uid } from '../../lib/id';

export function startTimer() {
  ensureNotificationPermission();
  setKey('pomodoro', (s) => start(s, Date.now()));
}

export function pauseTimer() {
  setKey('pomodoro', (s) => pause(s, Date.now()));
}

export function resetTimer() {
  const settings = getState().settings.pomodoro;
  setKey('pomodoro', (s) => reset(s, settings, Date.now()));
}

export function choosePhase(phase: PomodoroPhase) {
  const settings = getState().settings.pomodoro;
  setKey('pomodoro', (s) => selectPhase(s, phase, settings, Date.now()));
}

export function savePomodoroSettings(p: PomodoroSettings) {
  const s = getState();
  setMany({
    settings: { ...s.settings, pomodoro: p },
    pomodoro: applySettings(s.pomodoro, p, Date.now()),
  });
}

let checking = false;

/** Called by the page when its countdown reaches zero. */
export async function requestCompletion() {
  if (checking) return;
  checking = true;
  try {
    if (isExtension) {
      // The service worker owns completion so it happens exactly once across tabs.
      await chrome.runtime.sendMessage({ type: 'pomodoro:check' }).catch(() => undefined);
    } else {
      completeLocally();
    }
  } finally {
    checking = false;
  }
}

/** Dev-server fallback (no service worker): complete in the page. */
function completeLocally() {
  const s = getState();
  const now = Date.now();
  if (!isDue(s.pomodoro, now)) return;
  const { next, finished, focusMinutes } = completePhase(s.pomodoro, s.settings.pomodoro, now);
  const stats =
    finished === 'focus'
      ? { ...s.stats, focusSessions: [...s.stats.focusSessions, { id: uid('f'), completedAt: s.pomodoro.endsAt ?? now, minutes: focusMinutes }] }
      : s.stats;
  setMany({ pomodoro: next, stats });
  if (s.settings.pomodoro.notifications && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    const { title, message } = completionMessage(finished, next);
    new Notification(title, { body: message, icon: './icons/icon-128.png' });
  }
}

function ensureNotificationPermission() {
  if (isExtension || typeof Notification === 'undefined') return;
  if (Notification.permission === 'default') void Notification.requestPermission();
}
