/// <reference types="chrome" />
/**
 * Dayframe MV3 service worker.
 * - Schedules a chrome.alarms alarm at the Pomodoro's persisted end time.
 * - Completes phases, records focus sessions and shows desktop notifications.
 * - Coordinates YouTube Shorts counting for every YouTube tab (single writer, serialized).
 * State lives in chrome.storage, so it survives tab closes, browser restarts and worker restarts.
 */
import { chromeAdapter } from '../storage/adapter';
import { processPomodoro } from '../services/pomodoroRunner';
import { normalizeKey } from '../lib/normalize';
import { createShortsCoordinator } from '../services/shortsCoordinator';
import { isShortsMessage } from '../lib/messages';
import type { PomodoroState } from '../types';

const shorts = createShortsCoordinator(chromeAdapter);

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

const isYouTube = (url?: string) => !!url && /^https:\/\/(www|m)\.youtube\.com\//.test(url);

chrome.runtime.onMessage.addListener((msg: unknown, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (isShortsMessage(msg)) {
    const fromYouTube = isYouTube(sender.tab?.url ?? sender.url);
    const fromExtensionPage = !sender.tab || sender.url?.startsWith(chrome.runtime.getURL(''));
    let work: Promise<unknown>;
    switch (msg.type) {
      case 'shorts:count':
        work = fromYouTube ? shorts.count(msg.id) : Promise.reject(new Error('bad sender'));
        break;
      case 'shorts:time':
        work = fromYouTube ? shorts.addTime(msg.date, msg.ms) : Promise.reject(new Error('bad sender'));
        break;
      case 'shorts:clear-history':
        work = fromExtensionPage ? shorts.clearHistory() : Promise.reject(new Error('bad sender'));
        break;
      case 'dayframe:open':
        work = chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
        break;
    }
    work.then(
      (result) => sendResponse({ ok: true, result }),
      () => sendResponse({ ok: false }),
    );
    return true;
  }
  if (typeof msg === 'object' && msg !== null && (msg as { type?: string }).type === 'pomodoro:check') {
    check().then(
      () => sendResponse({ ok: true }),
      () => sendResponse({ ok: false }),
    );
    return true; // async response
  }
  return false;
});

chrome.runtime.onStartup.addListener(() => {
  void check();
  void shorts.prune();
});
chrome.runtime.onInstalled.addListener(() => {
  void check();
  void shorts.prune();
});

chrome.notifications.onClicked.addListener((id) => {
  chrome.notifications.clear(id);
  void chrome.tabs.create({});
});

chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({});
});
