/// <reference types="chrome" />
/**
 * Service-worker side of website restrictions. Reads state from storage, evaluates every
 * restriction system (lib/enforcement.ts) and compiles the result into declarativeNetRequest
 * dynamic rules. Tabs already showing a newly blocked site are sent to the blocking page.
 *
 * Rules are recomputed from scratch on every sync (idempotent), so a terminated worker,
 * browser restart, extension update or clock change can never leave stale rules behind
 * for longer than the next sync (startup, storage change, or the 1-minute tick).
 */
import { normalizeKey } from '../lib/normalize';
import { activeAllowances, blocksForHost, buildDnrRules, computeBlocks, type Block } from '../lib/enforcement';
import { domainOfUrl } from '../lib/domains';
import { normScreenTimeData, SCREENTIME_KEY } from '../lib/screentime';
import { todayKey } from '../lib/wellbeing';
import { hostAccess } from './permissions';

export const ALLOW_ALARM = 'df-allowance';

let chain: Promise<unknown> = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | undefined;
let lastRules = '';

export function blockedPageUrl(): string {
  return chrome.runtime.getURL('blocked.html');
}

async function readInput() {
  const raw = await chrome.storage.local.get(['settings', 'pomodoro', 'tasks', 'templates', 'habits', 'stats', 'allowances', SCREENTIME_KEY]);
  const now = Date.now();
  const today = todayKey(now);
  return {
    settings: normalizeKey('settings', raw.settings),
    pomodoro: normalizeKey('pomodoro', raw.pomodoro),
    tasks: normalizeKey('tasks', raw.tasks),
    templates: normalizeKey('templates', raw.templates),
    habits: normalizeKey('habits', raw.habits),
    stats: normalizeKey('stats', raw.stats),
    allowances: normalizeKey('allowances', raw.allowances),
    usageToday: normScreenTimeData(raw[SCREENTIME_KEY]).days[today] ?? {},
    now,
    today,
  };
}

async function apply(): Promise<Block[]> {
  const input = await readInput();
  const blocks = computeBlocks(input);
  const access = await hostAccess(blocks.flatMap((b) => b.domains));
  const rules = buildDnrRules(blocks, { blockedPage: blockedPageUrl(), canRedirect: (d) => access.has(d) });
  const serialized = JSON.stringify(rules);
  if (serialized !== lastRules) {
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: existing.map((r) => r.id), addRules: rules });
    lastRules = serialized;
  }
  if (blocks.length) await redirectOpenTabs(blocks);

  // Wake up exactly when the next temporary exception expires.
  const next = activeAllowances(input.allowances, input.now).reduce((m, a) => Math.min(m, a.until), Infinity);
  if (Number.isFinite(next)) await chrome.alarms.create(ALLOW_ALARM, { when: next + 250 });
  else await chrome.alarms.clear(ALLOW_ALARM);
  return blocks;
}

/** Sends open tabs on blocked sites to the blocking page (only tabs whose URL we may read). */
async function redirectOpenTabs(blocks: Block[]) {
  const page = blockedPageUrl();
  const tabs = await chrome.tabs.query({});
  await Promise.all(
    tabs.map(async (tab) => {
      const host = domainOfUrl(tab.url);
      if (!host || tab.id === undefined || !blocksForHost(host, blocks).length) return;
      await chrome.tabs.update(tab.id, { url: `${page}#${tab.url}` }).catch(() => undefined);
    }),
  );
}

/** Serialized, so overlapping triggers can't interleave rule updates. */
export function syncNow(): Promise<Block[]> {
  const run = chain.then(apply, apply);
  chain = run.catch((e: unknown) => console.warn('Dayframe: enforcement sync failed', e));
  return run;
}

/** Debounced sync for bursts of storage changes. */
export function scheduleSync(delay = 120) {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow().catch(() => undefined), delay);
}

/** Forget cached rules (e.g. after the worker restarted and rules may differ). */
export function invalidateRules() {
  lastRules = '';
}
