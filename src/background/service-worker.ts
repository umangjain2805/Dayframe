/// <reference types="chrome" />
/**
 * Dayframe MV3 service worker.
 * - Schedules a chrome.alarms alarm at the Pomodoro's persisted end time.
 * - Completes phases, records focus sessions and shows desktop notifications.
 * Timer state lives in chrome.storage, so it survives tab closes and worker restarts.
 */
import { chromeAdapter } from '../storage/adapter';
import { processPomodoro } from '../services/pomodoroRunner';
import { normalizeKey } from '../lib/normalize';
import type { PomodoroState } from '../types';

const ALARM = 'dayframe-pomodoro';

function notify(title: string, message: string) {
  chrome.notifications.create(`dayframe-${Date.now()}`, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
    title,
    message,
    priority: 2,
  });
}

async function schedule(state?: PomodoroState) {
  const s = state ?? normalizeKey('pomodoro', (await chrome.storage.local.get('pomodoro')).pomodoro);
  if (s.status === 'running' && s.endsAt !== null) {
    await chrome.alarms.create(ALARM, { when: Math.max(s.endsAt, Date.now() + 500) });
  } else {
    await chrome.alarms.clear(ALARM);
  }
}

async function check() {
  await processPomodoro(chromeAdapter, notify);
  await schedule();
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) void check();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.pomodoro) {
    void schedule(normalizeKey('pomodoro', changes.pomodoro.newValue));
  }
});

chrome.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
  if (typeof msg === 'object' && msg !== null && (msg as { type?: string }).type === 'pomodoro:check') {
    check().then(
      () => sendResponse({ ok: true }),
      () => sendResponse({ ok: false }),
    );
    return true; // async response
  }
  return false;
});

chrome.runtime.onStartup.addListener(() => void check());
chrome.runtime.onInstalled.addListener(() => void check());

chrome.notifications.onClicked.addListener((id) => {
  chrome.notifications.clear(id);
  void chrome.tabs.create({});
});

chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({});
});
