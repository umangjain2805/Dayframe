/**
 * Dayframe content script for YouTube. It only does work on /shorts/ pages:
 * - follows YouTube's SPA navigation (events + a cheap URL check while visible),
 * - measures active Shorts playback and reports a Short after 3 s to the service worker,
 * - blocks new Shorts with a full-screen overlay once the daily limit is reached.
 * Regular videos and the rest of YouTube are never touched.
 *
 * State is read straight from chrome.storage.local and kept current via onChanged, so every
 * YouTube tab reacts within milliseconds when any other tab uses up the allowance.
 */
import type { Settings, ShortsUsage } from '../types';
import type { ShortsMessage } from '../lib/messages';
import { normSettings } from '../lib/normalize';
import { dayOf, effectiveWellbeing, normShortsUsage, SHORTS_KEY, shortIdFromUrl, todayKey, verdictFor } from '../lib/wellbeing';
import { PlaybackTracker } from './tracker';
import { BlockOverlay } from './overlay';

const TICK_MS = 250;
const URL_CHECK_MS = 500;

let settings: Settings | null = null;
let usage: ShortsUsage = { days: {} };
let currentDay = todayKey();
/** Ids the service worker refused today (limit reached between our check and the report). */
const refused = new Set<string>();
let blocked = false;
let lastUrl = '';
let tickTimer: number | undefined;
let alive = true;

function send(msg: ShortsMessage): Promise<{ ok: boolean; result?: unknown } | undefined> {
  if (!alive) return Promise.resolve(undefined);
  try {
    return chrome.runtime.sendMessage(msg).catch(() => undefined);
  } catch {
    // The extension was reloaded or removed: this script is orphaned. Stand down quietly.
    shutdown();
    return Promise.resolve(undefined);
  }
}

const tracker = new PlaybackTracker({
  count(id) {
    void send({ type: 'shorts:count', id }).then((res) => {
      const r = res?.result as { status?: string } | undefined;
      if (r?.status === 'blocked') {
        refused.add(id);
        tracker.forget(id);
        evaluate();
      }
    });
  },
  flushTime(date, ms) {
    void send({ type: 'shorts:time', date, ms });
  },
});

const overlay = new BlockOverlay({
  openDashboard: () => void send({ type: 'dayframe:open' }),
  continueToYouTube: () => {
    window.location.assign(`${window.location.origin}/`);
  },
  onReset: () => evaluate(),
});

function currentId(): string | null {
  return shortIdFromUrl(window.location.href);
}

function shortsVideos(): HTMLVideoElement[] {
  return Array.from(document.querySelectorAll('video'));
}

function isPlaying(v: HTMLVideoElement) {
  return !v.paused && !v.ended && v.readyState >= 2;
}

function pauseAll() {
  for (const v of shortsVideos()) {
    if (!v.paused) v.pause();
  }
}

function rollDay() {
  const today = todayKey();
  if (today !== currentDay) {
    currentDay = today;
    refused.clear();
    tracker.resetDay();
    tracker.markCounted(dayOf(usage, today).ids);
  }
  return today;
}

/** Decides whether the current page must be blocked and applies it. Cheap and idempotent. */
function evaluate() {
  if (!alive) return;
  const today = rollDay();
  const id = currentId();
  if (!id || !settings) {
    setBlocked(false);
    syncTicking(!!id);
    return;
  }
  const eff = effectiveWellbeing(settings.wellbeing, today);
  const verdict = verdictFor(usage, eff, today, id);
  const mustBlock = eff.enabled && (!verdict.allowed || (refused.has(id) && !verdict.counted));
  setBlocked(mustBlock);
  if (mustBlock) {
    overlay.show({
      count: dayOf(usage, today).ids.length,
      limit: eff.dailyLimit,
      userName: settings.userName,
      accent: settings.accent,
    });
  }
  syncTicking(true);
}

function setBlocked(next: boolean) {
  if (next) pauseAll();
  if (next === blocked) return;
  blocked = next;
  if (!next) overlay.hide();
  document.documentElement.style.overflow = next ? 'hidden' : '';
}

/** Runs the playback sampler only while on a Short and the tab is visible. */
function syncTicking(onShort: boolean) {
  const want = onShort && document.visibilityState === 'visible';
  if (want && tickTimer === undefined) {
    tickTimer = window.setInterval(tick, TICK_MS);
  } else if (!want && tickTimer !== undefined) {
    window.clearInterval(tickTimer);
    tickTimer = undefined;
    tracker.pause();
  }
}

function tick() {
  if (window.location.href !== lastUrl) onUrlChange();
  const id = currentId();
  if (blocked) pauseAll();
  const playing = !!id && !blocked && document.visibilityState === 'visible' && shortsVideos().some(isPlaying);
  tracker.sample({ now: Date.now(), id, playing, date: rollDay() });
}

function onUrlChange() {
  lastUrl = window.location.href;
  evaluate();
}

// --- Event wiring -----------------------------------------------------------------------

/** While blocked, stop any video from starting (YouTube autoplays the next Short). */
function onMediaPlay(e: Event) {
  if (window.location.href !== lastUrl) onUrlChange();
  if (blocked && e.target instanceof HTMLMediaElement) e.target.pause();
}

const OVERLAY_KEYS = new Set(['Tab', 'Enter', ' ']);

/**
 * While blocked, keys and scrolls never reach YouTube, so Shorts can't be swiped.
 * Inside the overlay only the keys needed to operate its buttons keep their default action.
 */
function swallow(e: Event) {
  if (!blocked) return;
  if (e instanceof KeyboardEvent && (e.ctrlKey || e.metaKey || e.altKey)) return; // keep browser shortcuts
  e.stopImmediatePropagation();
  const inOverlay = overlay.contains(e.composedPath()[0] ?? e.target);
  if (!(inOverlay && e instanceof KeyboardEvent && OVERLAY_KEYS.has(e.key))) e.preventDefault();
}

const listeners: Array<[EventTarget, string, EventListener, AddEventListenerOptions]> = [
  [document, 'play', onMediaPlay, { capture: true }],
  [document, 'playing', onMediaPlay, { capture: true }],
  [window, 'keydown', swallow, { capture: true }],
  [window, 'keyup', swallow, { capture: true }],
  [window, 'keypress', swallow, { capture: true }],
  [window, 'wheel', swallow, { capture: true, passive: false }],
  [window, 'touchmove', swallow, { capture: true, passive: false }],
  [window, 'popstate', onUrlChange, {}],
  [document, 'yt-navigate-start', onUrlChange, {}],
  [document, 'yt-navigate-finish', onUrlChange, {}],
  [document, 'visibilitychange', () => {
    if (document.visibilityState === 'hidden') tracker.flush();
    evaluate();
  }, {}],
  [window, 'pagehide', () => tracker.flush(), {}],
];

let urlTimer: number | undefined;

function onStorage(changes: Record<string, chrome.storage.StorageChange>, area: string) {
  if (area !== 'local') return;
  let relevant = false;
  if (changes.settings) {
    settings = normSettings(changes.settings.newValue);
    refused.clear(); // the limit may have changed
    relevant = true;
  }
  if (changes[SHORTS_KEY]) {
    usage = normShortsUsage(changes[SHORTS_KEY].newValue);
    tracker.markCounted(dayOf(usage, todayKey()).ids);
    relevant = true;
  }
  if (relevant) evaluate();
}

function shutdown() {
  alive = false;
  for (const [t, type, fn, opts] of listeners) t.removeEventListener(type, fn, opts);
  window.clearInterval(tickTimer);
  window.clearInterval(urlTimer);
  overlay.hide();
  if (blocked) document.documentElement.style.overflow = '';
  try {
    chrome.storage.onChanged.removeListener(onStorage);
  } catch {
    /* already gone */
  }
}

async function start() {
  for (const [t, type, fn, opts] of listeners) t.addEventListener(type, fn, opts);
  chrome.storage.onChanged.addListener(onStorage);
  // Shorts scrolling updates the URL via history.replaceState, which fires no event the
  // isolated world can see, so check it cheaply while the tab is visible.
  urlTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible' && window.location.href !== lastUrl) onUrlChange();
  }, URL_CHECK_MS);

  lastUrl = window.location.href;
  const raw = await chrome.storage.local.get(['settings', SHORTS_KEY]);
  settings = normSettings(raw.settings);
  usage = normShortsUsage(raw[SHORTS_KEY]);
  tracker.markCounted(dayOf(usage, todayKey()).ids);
  evaluate();
}

void start().catch(() => shutdown());
