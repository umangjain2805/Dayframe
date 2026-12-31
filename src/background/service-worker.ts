/// <reference types="chrome" />
/**
 * Dayframe MV3 service worker: the central place for state that must be enforced or
 * finished even when no Dayframe page is open.
 * - Migrates storage on install/update (versioned, with a backup of the old data).
 * - Pomodoro / Deep Work: an alarm at the persisted end time completes the session once.
 * - Scheduled Deep Work sessions.
 * - Website restrictions (Deep Work, Task-to-Unlock, site time limits) via DNR rules.
 * - Screen time tracking (focused window, active tab, idle/locked aware).
 * - Shorts/Reels counting (single writer, serialized).
 * - Reminders for interviews, follow-ups, deadlines and revisions.
 * - Speak & Reflect: deletes recordings 5 days after creation (checked every tick).
 * Everything is re-derived from chrome.storage, so it survives worker termination,
 * browser restarts and extension updates.
 */
import { chromeAdapter } from '../storage/adapter';
import { runMigrations } from '../storage/migrations';
import { processPomodoro } from '../services/pomodoroRunner';
import { normalizeKey } from '../lib/normalize';
import { createShortsCoordinator } from '../services/shortsCoordinator';
import { isAppMessage, isShortsMessage } from '../lib/messages';
import { dueReminders, planReminders } from '../lib/reminders';
import { todayKey } from '../lib/wellbeing';
import type { PomodoroState } from '../types';
import { ALLOW_ALARM, invalidateRules, scheduleSync, syncNow } from './enforcer';
import { clearScreenTimeHistory, importScreenTime, LIMIT_ALARM, onUsageCredited, setIdleInterval, track } from './screenTime';
import { checkSchedules, SCHEDULE_ALARM } from './scheduler';
import { syncContentScripts } from './permissions';
import { cleanupExpiredVideos, idbVideoStore } from '../lib/speakingVideo';

const coordinators = {
  youtube: createShortsCoordinator(chromeAdapter, Date.now, 'youtube'),
  instagram: createShortsCoordinator(chromeAdapter, Date.now, 'instagram'),
};

const POMODORO_ALARM = 'dayframe-pomodoro';
const TICK_ALARM = 'df-tick';
const REMINDER_LOG = 'reminderLog';

function notify(title: string, message: string, path = 'index.html') {
  chrome.notifications.create(`df|${path}|${Date.now()}`, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
    title,
    message,
    priority: 2,
  });
}

// --- Pomodoro / Deep Work -------------------------------------------------------------------

async function schedulePomodoro(state?: PomodoroState) {
  const s = state ?? normalizeKey('pomodoro', (await chrome.storage.local.get('pomodoro')).pomodoro);
  if (s.status === 'running' && s.endsAt !== null) {
    await chrome.alarms.create(POMODORO_ALARM, { when: Math.max(s.endsAt, Date.now() + 500) });
  } else {
    await chrome.alarms.clear(POMODORO_ALARM);
  }
}

async function checkPomodoro() {
  await processPomodoro(chromeAdapter, (t, m) => notify(t, m));
  await schedulePomodoro();
}

// --- Reminders ------------------------------------------------------------------------------

async function checkReminders() {
  const raw = await chrome.storage.local.get(['settings', 'internships', 'dsa', 'projects', REMINDER_LOG]);
  const settings = normalizeKey('settings', raw.settings);
  if (!settings.modules.reminders) return;
  const sent: string[] = Array.isArray(raw[REMINDER_LOG]) ? raw[REMINDER_LOG].filter((x: unknown) => typeof x === 'string') : [];
  const data = {
    internships: normalizeKey('internships', raw.internships),
    dsa: normalizeKey('dsa', raw.dsa),
    projects: normalizeKey('projects', raw.projects),
  };
  const due = dueReminders(planReminders(data, todayKey()), new Set(sent), Date.now());
  if (!due.length) return;
  for (const r of due) notify(r.title, r.message, r.path);
  await chrome.storage.local.set({ [REMINDER_LOG]: [...sent, ...due.map((r) => r.id)].slice(-400) });
}

// --- Speak & Reflect ---------------------------------------------------------------------

/** Deletes expired recordings. Cheap (one IndexedDB key scan), so it runs on every heartbeat. */
async function cleanupRecordings() {
  await cleanupExpiredVideos(idbVideoStore, chromeAdapter).catch((e: unknown) => console.error('Dayframe: recording cleanup failed', e));
}

// --- Lifecycle ------------------------------------------------------------------------------

async function ensureTick() {
  const a = await chrome.alarms.get(TICK_ALARM);
  if (!a) await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 1, delayInMinutes: 1 });
}

let booted: Promise<void> | null = null;

/** Brings every subsystem in line with storage. Runs on each worker start. */
function boot(): Promise<void> {
  booted ??= (async () => {
    await runMigrations(chromeAdapter).catch((e: unknown) => console.error('Dayframe: migration failed', e));
    const settings = normalizeKey('settings', (await chrome.storage.local.get('settings')).settings);
    setIdleInterval(settings.screenTime.idleSeconds);
    invalidateRules();
    await Promise.allSettled([
      ensureTick(),
      syncContentScripts(),
      checkPomodoro(),
      checkSchedules((t, m) => notify(t, m, 'app.html#/focus')),
      cleanupRecordings(),
      coordinators.youtube.prune(),
      coordinators.instagram.prune(),
    ]);
    await syncNow().catch(() => undefined);
    await track().catch(() => undefined);
  })();
  return booted;
}

chrome.runtime.onInstalled.addListener(() => void boot());
chrome.runtime.onStartup.addListener(() => void boot());
void boot();

chrome.alarms.onAlarm.addListener((alarm) => {
  void boot().then(async () => {
    switch (alarm.name) {
      case POMODORO_ALARM:
        await checkPomodoro();
        break;
      case TICK_ALARM:
        // Heartbeat: flush screen time, start due schedules, settle midnight/timezone changes.
        await track();
        await checkSchedules((t, m) => notify(t, m, 'app.html#/focus'));
        await checkPomodoro();
        await checkReminders().catch(() => undefined);
        await cleanupRecordings();
        await syncNow();
        break;
      case SCHEDULE_ALARM:
        await checkSchedules((t, m) => notify(t, m, 'app.html#/focus'));
        break;
      case LIMIT_ALARM:
        await track();
        await syncNow();
        break;
      case ALLOW_ALARM:
        await syncNow();
        break;
    }
  });
});

onUsageCredited(() => scheduleSync(50));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.pomodoro) void schedulePomodoro(normalizeKey('pomodoro', changes.pomodoro.newValue));
  if (changes.settings) {
    const s = normalizeKey('settings', changes.settings.newValue);
    setIdleInterval(s.screenTime.idleSeconds);
    void checkSchedules((t, m) => notify(t, m, 'app.html#/focus'));
  }
  if (changes.settings || changes.pomodoro || changes.tasks || changes.templates || changes.habits || changes.stats || changes.allowances) scheduleSync();
});

// Screen time events.
chrome.tabs.onActivated.addListener(() => void track());
chrome.tabs.onUpdated.addListener((_id, info, tab) => {
  if (tab.active && (info.url !== undefined || info.audible !== undefined || info.status === 'complete')) void track();
});
chrome.tabs.onRemoved.addListener(() => void track());
chrome.windows.onFocusChanged.addListener(() => void track());
chrome.idle.onStateChanged.addListener((state) => {
  void (async () => {
    const s = normalizeKey('settings', (await chrome.storage.local.get('settings')).settings);
    await track(state === 'active' ? {} : { idleSince: state === 'idle' ? Date.now() - s.screenTime.idleSeconds * 1000 : Date.now() });
  })();
});

chrome.permissions.onAdded.addListener(() => {
  void syncContentScripts();
  invalidateRules();
  void syncNow();
  void track();
});
chrome.permissions.onRemoved.addListener(() => {
  void syncContentScripts();
  invalidateRules();
  void syncNow();
  void track();
});

// --- Messages -------------------------------------------------------------------------------

const isYouTube = (url?: string) => !!url && /^https:\/\/(www|m)\.youtube\.com\//.test(url);
const isInstagram = (url?: string) => !!url && /^https:\/\/www\.instagram\.com\//.test(url);

chrome.runtime.onMessage.addListener((msg: unknown, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  const fromExtensionPage = !sender.tab || !!sender.url?.startsWith(chrome.runtime.getURL(''));
  let work: Promise<unknown> | null = null;

  if (isShortsMessage(msg)) {
    const url = sender.tab?.url ?? sender.url;
    switch (msg.type) {
      case 'shorts:count':
      case 'shorts:time': {
        const platform = msg.platform ?? 'youtube';
        const okSender = platform === 'youtube' ? isYouTube(url) : isInstagram(url);
        const c = coordinators[platform];
        work = !okSender ? Promise.reject(new Error('bad sender')) : msg.type === 'shorts:count' ? c.count(msg.id) : c.addTime(msg.date, msg.ms);
        break;
      }
      case 'shorts:clear-history':
        work = fromExtensionPage ? Promise.all([coordinators.youtube.clearHistory(), coordinators.instagram.clearHistory()]) : Promise.reject(new Error('bad sender'));
        break;
      case 'dayframe:open':
        work = chrome.tabs.create({ url: chrome.runtime.getURL(msg.path || 'index.html') });
        break;
    }
  } else if (isAppMessage(msg)) {
    if (!fromExtensionPage) return false;
    switch (msg.type) {
      case 'pomodoro:check':
        work = checkPomodoro();
        break;
      case 'enforce:sync':
        work = syncNow();
        break;
      case 'permissions:changed':
        invalidateRules();
        work = Promise.all([syncContentScripts(), syncNow(), track()]);
        break;
      case 'screentime:clear-history':
        work = clearScreenTimeHistory();
        break;
      case 'history:import':
        work = Promise.all([
          coordinators.youtube.importHistory(msg.shorts as never),
          coordinators.instagram.importHistory(msg.reels as never),
          importScreenTime(msg.screentime),
        ]);
        break;
    }
  }
  if (!work) return false;
  work.then(
    (result) => sendResponse({ ok: true, result: result && typeof result === 'object' && 'status' in result ? result : undefined }),
    () => sendResponse({ ok: false }),
  );
  return true; // async response
});

chrome.notifications.onClicked.addListener((id) => {
  chrome.notifications.clear(id);
  const path = id.startsWith('df|') ? id.split('|')[1] : '';
  void chrome.tabs.create(path && path !== 'index.html' ? { url: chrome.runtime.getURL(path) } : {});
});

chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({});
});
