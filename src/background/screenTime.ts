/// <reference types="chrome" />
/**
 * Browser screen-time tracker (service worker). Time is credited to the active tab's site
 * only while:
 *   - a normal browser window has OS focus,
 *   - the user is active (chrome.idle) — or idle but the tab is playing audio (optional),
 *   - the screen is not locked,
 *   - screen time is enabled and the extension can read the tab's URL (site access).
 *
 * The open segment lives in chrome.storage.session, so a terminated worker resumes it; a
 * browser restart starts fresh. A 1-minute heartbeat closes and reopens the segment, and
 * any single credit is capped (MAX_SEGMENT_MS) so sleep/suspend gaps are never counted.
 * This measures browser activity only, never system-wide screen time.
 */
import { normalizeKey } from '../lib/normalize';
import { addUsage, MAX_SEGMENT_MS, normScreenTimeData, pruneScreenTime, SCREENTIME_KEY, usageForDomain, formatDuration } from '../lib/screentime';
import { domainOfUrl, matchDomainList } from '../lib/domains';
import { effectiveBox } from '../lib/strict';
import { todayKey } from '../lib/wellbeing';
import type { Settings } from '../types';
import { mergeHistory } from '../lib/importExport';

const SEG_KEY = 'st:segment';
const WARN_KEY = 'st:warned';
export const LIMIT_ALARM = 'df-limit';

interface Segment {
  host: string;
  start: number;
  tabId: number;
}

let chain: Promise<unknown> = Promise.resolve();
let onCredit: () => void = () => undefined;

export function onUsageCredited(fn: () => void) {
  onCredit = fn;
}

const session = chrome.storage.session;

async function readSettings(): Promise<Settings> {
  return normalizeKey('settings', (await chrome.storage.local.get('settings')).settings);
}

async function currentTarget(settings: Settings): Promise<{ host: string; tabId: number } | null> {
  if (!settings.screenTime.enabled) return null;
  const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
  if (!win || !win.focused || win.id === undefined) return null;
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  if (!tab || tab.id === undefined) return null;
  const host = domainOfUrl(tab.url);
  if (!host) return null;
  const idle = await chrome.idle.queryState(settings.screenTime.idleSeconds);
  if (idle === 'locked') return null;
  if (idle === 'idle' && !(settings.screenTime.audibleCountsAsActive && tab.audible)) return null;
  return { host, tabId: tab.id };
}

async function credit(host: string, start: number, end: number) {
  const raw = await chrome.storage.local.get(SCREENTIME_KEY);
  const data = addUsage(normScreenTimeData(raw[SCREENTIME_KEY]), host, start, end);
  await chrome.storage.local.set({ [SCREENTIME_KEY]: pruneScreenTime(data, todayKey(end)) });
}

async function update(opts: { idleSince?: number } = {}) {
  const now = Date.now();
  const settings = await readSettings();
  const seg = ((await session.get(SEG_KEY))[SEG_KEY] ?? null) as Segment | null;
  let credited = false;
  if (seg && typeof seg.start === 'number' && seg.start <= now) {
    let end = Math.min(now, seg.start + MAX_SEGMENT_MS);
    // Time before idle was detected wasn't really active.
    if (opts.idleSince !== undefined) end = Math.min(end, Math.max(seg.start, opts.idleSince));
    if (end - seg.start >= 500) {
      await credit(seg.host, seg.start, end);
      credited = true;
    }
  }
  const next = await currentTarget(settings);
  await session.set({ [SEG_KEY]: next ? { host: next.host, start: now, tabId: next.tabId } : null });
  await planLimitAlarm(settings, next, now);
  if (credited) onCredit();
}

/** Serialized entry point for every tracking event. */
export function track(opts: { idleSince?: number } = {}): Promise<void> {
  const run = chain.then(() => update(opts), () => update(opts));
  chain = run.catch((e: unknown) => console.warn('Dayframe: screen time update failed', e));
  return run;
}

/** Warning threshold: 5 minutes before the limit (or 20% for short limits). */
function warnBefore(limitMs: number) {
  return Math.min(5 * 60_000, limitMs * 0.2);
}

/** Schedules a wake-up at the next warning/limit moment for the site being viewed. */
async function planLimitAlarm(settings: Settings, target: { host: string; tabId: number } | null, now: number) {
  await chrome.alarms.clear(LIMIT_ALARM);
  const limits = effectiveBox(settings.limits, todayKey(now)).value;
  if (!target || !limits.enabled) return;
  const entry = matchDomainList(target.host, limits.sites.map((s) => s.domain));
  const site = entry ? limits.sites.find((s) => s.domain === entry) : undefined;
  if (!site) return;
  const today = todayKey(now);
  const raw = await chrome.storage.local.get(SCREENTIME_KEY);
  const used = usageForDomain(normScreenTimeData(raw[SCREENTIME_KEY]).days[today] ?? {}, site.domain);
  const limitMs = site.minutes * 60_000;
  const remaining = limitMs - used;
  if (remaining <= 0) return;
  const warnIn = remaining - warnBefore(limitMs);
  if (warnIn <= 0) await warnOnce(site.domain, remaining, target.tabId, today);
  await chrome.alarms.create(LIMIT_ALARM, { when: now + Math.max(1000, (warnIn > 0 ? warnIn : remaining) + 500) });
}

async function warnOnce(domain: string, remainingMs: number, tabId: number, today: string) {
  const stored = ((await session.get(WARN_KEY))[WARN_KEY] ?? {}) as Record<string, string>;
  if (stored[domain] === today) return;
  await session.set({ [WARN_KEY]: { ...stored, [domain]: today } });
  const text = `${formatDuration(remainingMs)} left on ${domain} today`;
  chrome.notifications.create(`df-limit-${domain}-${Date.now()}`, {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
    title: 'Approaching your daily limit',
    message: `${text}. The site will be blocked when time is up.`,
    priority: 1,
  });
  // A small in-page notice as well (needs site access; silently skipped otherwise).
  await chrome.scripting
    ?.executeScript({ target: { tabId }, func: showLimitBanner, args: [text] })
    .catch(() => undefined);
}

/** Injected into the page: a small, self-dismissing banner. Must be self-contained. */
function showLimitBanner(text: string) {
  const id = 'dayframe-limit-banner';
  document.getElementById(id)?.remove();
  const el = document.createElement('div');
  el.id = id;
  el.setAttribute('role', 'status');
  el.textContent = `⏳ Dayframe: ${text}`;
  Object.assign(el.style, {
    position: 'fixed', top: '16px', left: '50%', transform: 'translateX(-50%)', zIndex: '2147483647',
    background: 'rgb(21 24 26)', color: 'rgb(236 238 239)', border: '1px solid rgb(116 222 176 / 0.5)',
    padding: '10px 16px', borderRadius: '12px', font: '500 14px system-ui, sans-serif',
    boxShadow: '0 10px 30px -10px rgb(0 0 0 / 0.6)',
  });
  document.documentElement.appendChild(el);
  setTimeout(() => el.remove(), 8000);
}

/** Merges imported history (today's usage is kept as recorded on this device). */
export async function importScreenTime(incoming: unknown) {
  const run = chain.then(async () => {
    const raw = await chrome.storage.local.get(SCREENTIME_KEY);
    const today = todayKey();
    const merged = mergeHistory(normScreenTimeData(raw[SCREENTIME_KEY]), normScreenTimeData(incoming), today);
    await chrome.storage.local.set({ [SCREENTIME_KEY]: pruneScreenTime(merged, today) });
  });
  chain = run.catch(() => undefined);
  return run;
}

/** Drops all history except today (Settings → erase / clear screen-time history). */
export function clearScreenTimeHistory(): Promise<void> {
  const run = chain.then(async () => {
    const raw = await chrome.storage.local.get(SCREENTIME_KEY);
    const data = normScreenTimeData(raw[SCREENTIME_KEY]);
    const today = todayKey();
    await chrome.storage.local.set({ [SCREENTIME_KEY]: { days: data.days[today] ? { [today]: data.days[today] } : {} } });
  });
  chain = run.catch(() => undefined);
  return run;
}

export function setIdleInterval(seconds: number) {
  try {
    chrome.idle.setDetectionInterval(Math.max(15, Math.round(seconds)));
  } catch {
    /* unsupported */
  }
}
