/**
 * Short-video usage coordinator (YouTube Shorts, Instagram Reels). Runs in the service
 * worker, which is the single writer of each platform's usage key. Every mutation is
 * serialized through one promise queue, so two tabs reporting at the same moment can never
 * double-count or overshoot the limit. Each operation re-reads storage, so a
 * service-worker restart loses nothing.
 */
import type { StorageAdapter } from '../storage/adapter';
import type { ShortsUsage } from '../types';
import { normSettings } from '../lib/normalize';
import {
  addWatchTime, clearHistory, type CountResult, effectiveWellbeing, limiterSettings, normShortsUsage, type Platform, PLATFORMS,
  pruneUsage, recordShort, timeLimitReached, todayKey,
} from '../lib/wellbeing';
import { isDateKey } from '../lib/date';
import { mergeHistory } from '../lib/importExport';

export interface ShortsCoordinator {
  count(id: string): Promise<CountResult & { limit: number; enabled: boolean }>;
  addTime(date: string, ms: number): Promise<void>;
  clearHistory(): Promise<void>;
  prune(): Promise<void>;
  /** Merges imported history (today's entry is never replaced). */
  importHistory(usage: ShortsUsage): Promise<void>;
}

/** One queue shared by every platform keeps writes to settings-derived state ordered. */
let queue: Promise<unknown> = Promise.resolve();

export function createShortsCoordinator(adapter: StorageAdapter, now: () => number = Date.now, platform: Platform = 'youtube'): ShortsCoordinator {
  const info = PLATFORMS[platform];
  const key = info.usageKey;

  /** Runs `fn` after every previously queued operation (errors don't break the chain). */
  function serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  }

  async function load() {
    const raw = await adapter.get([key, 'settings']);
    return { usage: normShortsUsage(raw[key], info.isId), settings: normSettings(raw.settings) };
  }

  const save = (usage: ShortsUsage) => adapter.set({ [key]: usage });

  return {
    count(id) {
      return serial(async () => {
        const { usage, settings } = await load();
        const today = todayKey(now());
        const eff = effectiveWellbeing(limiterSettings(settings, platform), today);
        if (!info.isId(id) || timeLimitReached(usage, eff, today)) {
          return { status: 'blocked' as const, count: usage.days[today]?.ids.length ?? 0, limit: eff.dailyLimit, enabled: eff.enabled };
        }
        const res = recordShort(pruneUsage(usage, today), eff, today, id);
        if (res.usage !== usage) await save(res.usage);
        return { ...res.result, limit: eff.dailyLimit, enabled: eff.enabled };
      });
    },
    addTime(date, ms) {
      return serial(async () => {
        const today = todayKey(now());
        // Only accept today (or yesterday, for a flush that straddles midnight).
        if (!isDateKey(date) || date > today || date < todayKey(now() - 86_400_000)) return;
        const { usage } = await load();
        const next = addWatchTime(usage, date, ms);
        if (next !== usage) await save(next);
      });
    },
    clearHistory() {
      return serial(async () => {
        const { usage } = await load();
        await save(clearHistory(usage, todayKey(now())));
      });
    },
    prune() {
      return serial(async () => {
        const { usage } = await load();
        const next = pruneUsage(usage, todayKey(now()));
        if (next !== usage) await save(next);
      });
    },
    importHistory(incoming) {
      return serial(async () => {
        const { usage } = await load();
        const today = todayKey(now());
        await save(pruneUsage(mergeHistory(usage, normShortsUsage(incoming, info.isId), today), today));
      });
    },
  };
}
