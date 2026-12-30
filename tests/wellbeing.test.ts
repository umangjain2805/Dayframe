import { describe, expect, it } from 'vitest';
import {
  changeWellbeing, clearHistory, COUNT_AFTER_MS, defaultWellbeing, describePending, effectiveWellbeing, formatResetCountdown,
  formatWatchTime, nextMidnight, normShortsUsage, normWellbeing, protectWellbeing, pruneUsage, recordShort, settleWellbeing,
  shortIdFromUrl, verdictFor,
} from '../src/lib/wellbeing';
import { createShortsCoordinator } from '../src/services/shortsCoordinator';
import { PlaybackTracker } from '../src/content/tracker';
import { isShortsMessage } from '../src/lib/messages';
import { normalizeKey } from '../src/lib/normalize';
import { normalizeLayout } from '../src/lib/layout';
import { memoryAdapter } from './helpers';
import type { ShortsUsage } from '../src/types';

const ids = Array.from({ length: 30 }, (_, i) => `short${String(i).padStart(6, '0')}`);
const on = { enabled: true, dailyLimit: 10, strict: false };
const T = '2026-12-30';

describe('Shorts URL detection', () => {
  it('extracts ids only from Shorts URLs', () => {
    expect(shortIdFromUrl('https://www.youtube.com/shorts/abcDEF12_-x')).toBe('abcDEF12_-x');
    expect(shortIdFromUrl('https://m.youtube.com/shorts/abcDEF12_-x?feature=share')).toBe('abcDEF12_-x');
    expect(shortIdFromUrl('https://www.youtube.com/shorts/abcDEF12_-x/')).toBe('abcDEF12_-x');
    expect(shortIdFromUrl('https://www.youtube.com/watch?v=abcDEF12_-x')).toBeNull();
    expect(shortIdFromUrl('https://www.youtube.com/')).toBeNull();
    expect(shortIdFromUrl('https://www.youtube.com/@channel/shorts')).toBeNull();
    expect(shortIdFromUrl('https://www.youtube.com/shorts/tooShort')).toBeNull();
    expect(shortIdFromUrl('https://evil.com/shorts/abcDEF12_-x')).toBeNull();
    expect(shortIdFromUrl('https://notyoutube.com/shorts/abcDEF12_-x')).toBeNull();
    expect(shortIdFromUrl('not a url')).toBeNull();
  });
});

describe('limit and counting', () => {
  it('allows the first 10 Shorts and blocks the 11th', () => {
    let usage: ShortsUsage = { days: {} };
    for (let i = 0; i < 10; i++) {
      expect(verdictFor(usage, on, T, ids[i]).allowed).toBe(true);
      const r = recordShort(usage, on, T, ids[i]);
      expect(r.result).toEqual({ status: 'counted', count: i + 1 });
      usage = r.usage;
    }
    expect(verdictFor(usage, on, T, ids[10])).toEqual({ allowed: false, counted: false });
    expect(recordShort(usage, on, T, ids[10]).result.status).toBe('blocked');
    // Already-watched Shorts (refresh / replay of #10) stay allowed and don't count again.
    expect(verdictFor(usage, on, T, ids[9])).toEqual({ allowed: true, counted: true });
    const dup = recordShort(usage, on, T, ids[3]);
    expect(dup.result).toEqual({ status: 'duplicate', count: 10 });
    expect(dup.usage).toBe(usage);
  });

  it('keeps tracking but never blocks when disabled', () => {
    const off = { ...on, enabled: false };
    let usage: ShortsUsage = { days: {} };
    for (let i = 0; i < 15; i++) usage = recordShort(usage, off, T, ids[i]).usage;
    expect(usage.days[T].ids).toHaveLength(15);
    expect(verdictFor(usage, off, T, ids[20]).allowed).toBe(true);
  });

  it('resets at local midnight because usage is keyed by date', () => {
    let usage: ShortsUsage = { days: {} };
    for (let i = 0; i < 10; i++) usage = recordShort(usage, on, T, ids[i]).usage;
    expect(verdictFor(usage, on, T, ids[10]).allowed).toBe(false);
    expect(verdictFor(usage, on, '2026-12-31', ids[10]).allowed).toBe(true);
    // The same Short counts again on a new day.
    expect(recordShort(usage, on, '2026-12-31', ids[0]).result).toEqual({ status: 'counted', count: 1 });
  });

  it('computes the next local midnight and countdown', () => {
    const now = new Date(2026, 11, 30, 23, 59, 30).getTime();
    expect(nextMidnight(now)).toBe(new Date(2026, 11, 31).getTime());
    expect(formatResetCountdown(nextMidnight(now) - now)).toBe('00:00:30');
    expect(formatResetCountdown(3_723_000)).toBe('01:02:03');
    expect(formatWatchTime(42_000)).toBe('42s');
    expect(formatWatchTime(5 * 60_000)).toBe('5m');
    expect(formatWatchTime(95 * 60_000)).toBe('1h 35m');
  });

  it('prunes old history and clears history except today', () => {
    const usage: ShortsUsage = { days: { '2026-01-01': { ids: [ids[0]], ms: 5 }, [T]: { ids: [ids[1]], ms: 9 } } };
    expect(Object.keys(pruneUsage(usage, T).days)).toEqual([T]);
    expect(clearHistory(usage, T)).toEqual({ days: { [T]: { ids: [ids[1]], ms: 9 } } });
  });

  it('normalizes corrupt usage data', () => {
    const u = normShortsUsage({ days: { [T]: { ids: [ids[0], ids[0], 'bad', 5], ms: -3 }, nope: { ids: [] } } });
    expect(u).toEqual({ days: { [T]: { ids: [ids[0]], ms: 0 } } });
    expect(normShortsUsage('garbage')).toEqual({ days: {} });
  });
});

describe('settings and strict mode', () => {
  it('defaults to enabled with 10 Shorts and migrates existing settings', () => {
    expect(defaultWellbeing()).toEqual({ enabled: true, dailyLimit: 10, timeLimitMin: 0, strict: false, pending: null });
    const old = normalizeKey('settings', { userName: 'Umang', theme: 'light', accent: '#123456' });
    expect(old.theme).toBe('light');
    expect(old.wellbeing).toEqual(defaultWellbeing());
    expect(normWellbeing({ dailyLimit: 9999, enabled: 'x' })).toMatchObject({ dailyLimit: 200, enabled: true });
  });

  it('applies everything immediately without strict mode', () => {
    const w = changeWellbeing(defaultWellbeing(), { dailyLimit: 25, enabled: false }, T);
    expect(w).toEqual({ enabled: false, dailyLimit: 25, timeLimitMin: 0, strict: false, pending: null });
  });

  it('defers relaxing changes to tomorrow in strict mode, but applies tightening now', () => {
    let w = changeWellbeing(defaultWellbeing(), { strict: true }, T);
    expect(w).toMatchObject({ strict: true, pending: null });

    w = changeWellbeing(w, { dailyLimit: 20 }, T);
    expect(effectiveWellbeing(w, T).dailyLimit).toBe(10);
    expect(w.pending).toMatchObject({ dailyLimit: 20, effectiveDate: '2026-12-31' });
    expect(describePending(w, T)).toBe('daily limit 10 → 20');
    expect(effectiveWellbeing(w, '2026-12-31').dailyLimit).toBe(20);

    w = changeWellbeing(w, { enabled: false }, T);
    expect(effectiveWellbeing(w, T).enabled).toBe(true);
    expect(w.pending).toMatchObject({ enabled: false, dailyLimit: 20 });

    // Lowering applies immediately and cancels nothing else that was scheduled.
    w = changeWellbeing(w, { dailyLimit: 5 }, T);
    expect(effectiveWellbeing(w, T).dailyLimit).toBe(5);
    expect(w.pending).toMatchObject({ dailyLimit: 5, enabled: false });

    // Re-enabling and leaving the limit alone cancels the pending change.
    w = changeWellbeing(w, { enabled: true }, T);
    expect(w.pending).toBeNull();

    // Turning strict mode off is itself deferred.
    w = changeWellbeing(w, { strict: false }, T);
    expect(effectiveWellbeing(w, T).strict).toBe(true);
    expect(effectiveWellbeing(w, '2026-12-31').strict).toBe(false);
    expect(settleWellbeing(w, '2026-12-31')).toEqual({ enabled: true, dailyLimit: 5, timeLimitMin: 0, strict: false, pending: null });
  });

  it('stops reset/import from bypassing strict mode', () => {
    const strict = changeWellbeing(defaultWellbeing(), { strict: true, dailyLimit: 3 }, T);
    const safe = protectWellbeing(strict, defaultWellbeing(), T);
    expect(effectiveWellbeing(safe, T)).toEqual({ enabled: true, dailyLimit: 3, timeLimitMin: 0, strict: true });
    expect(safe.pending).toMatchObject({ dailyLimit: 10, strict: false, effectiveDate: '2026-12-31' });
    const relaxed = defaultWellbeing();
    expect(protectWellbeing(relaxed, { ...relaxed, dailyLimit: 50 }, T).dailyLimit).toBe(50);
  });
});

describe('service-worker coordinator', () => {
  const at = (d: string) => () => new Date(`${d}T12:00:00`).getTime();

  it('never double-counts or overshoots under concurrent reports from many tabs', async () => {
    const store = memoryAdapter({});
    const sw = createShortsCoordinator(store, at(T));
    // 3 tabs report 30 distinct Shorts plus duplicates of each, all at once.
    const reports = [...ids, ...ids, ...ids.slice(0, 10)].map((id) => sw.count(id));
    const results = await Promise.all(reports);
    const usage = normShortsUsage(store.data.shorts);
    expect(usage.days[T].ids).toEqual(ids.slice(0, 10));
    expect(results.filter((r) => r.status === 'counted')).toHaveLength(10);
    expect(results.find((r) => r.status === 'counted' && r.count > 10)).toBeUndefined();
    expect((await sw.count(ids[25])).status).toBe('blocked');
  });

  it('survives a worker/browser restart (state lives in storage only)', async () => {
    const store = memoryAdapter({});
    const first = createShortsCoordinator(store, at(T));
    for (const id of ids.slice(0, 4)) await first.count(id);
    const restarted = createShortsCoordinator(store, at(T));
    expect((await restarted.count(ids[2])).status).toBe('duplicate');
    expect(await restarted.count(ids[4])).toMatchObject({ status: 'counted', count: 5 });
    // Next day, a fresh allowance.
    const tomorrow = createShortsCoordinator(store, at('2026-12-31'));
    expect(await tomorrow.count(ids[0])).toMatchObject({ status: 'counted', count: 1 });
  });

  it('respects the limit from settings, disabling, and strict-mode pending changes', async () => {
    const wellbeing = changeWellbeing(changeWellbeing(defaultWellbeing(), { strict: true, dailyLimit: 2 }, T), { enabled: false }, T);
    const store = memoryAdapter({ settings: { wellbeing } });
    const sw = createShortsCoordinator(store, at(T));
    await sw.count(ids[0]);
    await sw.count(ids[1]);
    expect(await sw.count(ids[2])).toMatchObject({ status: 'blocked', limit: 2, enabled: true });
    const tomorrow = createShortsCoordinator(store, at('2026-12-31'));
    for (const id of ids.slice(0, 5)) await tomorrow.count(id);
    expect(normShortsUsage(store.data.shorts).days['2026-12-31'].ids).toHaveLength(5);
  });

  it('accumulates watch time for today only and rejects junk', async () => {
    const store = memoryAdapter({});
    const sw = createShortsCoordinator(store, at(T));
    await sw.addTime(T, 4000);
    await sw.addTime(T, 2500);
    await sw.addTime('2026-12-29', 1000); // yesterday: allowed (flush across midnight)
    await sw.addTime('2026-12-01', 1000); // stale
    await sw.addTime('2027-01-01', 1000); // future
    await sw.addTime(T, 10 ** 9); // capped
    const u = normShortsUsage(store.data.shorts);
    expect(u.days[T].ms).toBe(6500 + 120_000);
    expect(u.days['2026-12-29'].ms).toBe(1000);
    expect(u.days['2026-12-01']).toBeUndefined();
    expect((await sw.count('bad id')).status).toBe('blocked');
  });
});

describe('content-script playback tracker', () => {
  function setup() {
    const counted: string[] = [];
    const flushed: number[] = [];
    const tr = new PlaybackTracker({ count: (id) => counted.push(id), flushTime: (_d, ms) => flushed.push(ms) });
    let now = 1_000_000;
    const run = (id: string | null, playing: boolean, ms: number, step = 250) => {
      for (let t = 0; t < ms; t += step) {
        now += step;
        tr.sample({ now, id, playing, date: T });
      }
    };
    return { tr, counted, flushed, run };
  }

  it('counts a Short only after 3 seconds of active playback', () => {
    const { counted, run } = setup();
    run(ids[0], true, COUNT_AFTER_MS - 500);
    expect(counted).toEqual([]);
    run(ids[0], false, 10_000); // paused: no progress
    expect(counted).toEqual([]);
    run(ids[0], true, 750);
    expect(counted).toEqual([ids[0]]);
  });

  it('does not count quick swipes and counts each Short once despite replays', () => {
    const { counted, run } = setup();
    run(ids[0], true, 1000);
    run(ids[1], true, 1000);
    run(ids[2], true, 4000);
    run(ids[2], true, 60_000); // looping replay
    run(ids[3], true, 4000);
    run(ids[2], true, 4000); // navigating back
    expect(counted).toEqual([ids[2], ids[3]]);
  });

  it('skips ids already counted (page refresh) and ignores long gaps', () => {
    const { tr, counted, run } = setup();
    tr.markCounted([ids[5]]);
    run(ids[5], true, 10_000);
    expect(counted).toEqual([]);
    // One sample after a 1-minute gap (sleep/throttling) counts at most 1.5 s.
    run(ids[6], true, 250);
    run(ids[6], true, 60_000, 60_000);
    expect(counted).toEqual([]);
  });

  it('flushes watch time periodically and on pause', () => {
    const { tr, flushed, run } = setup();
    run(ids[0], true, 16_000);
    expect(flushed.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(15_000);
    tr.pause();
    expect(flushed.reduce((a, b) => a + b, 0)).toBe(16_000 - 250);
  });
});

describe('integration with existing data', () => {
  it('adds the wellbeing widget to saved legacy layouts without moving existing widgets', () => {
    const saved = [[['notes'], ['pomodoro', 'habits'], ['agenda', 'tasks']], [['analytics'], ['links']]];
    const l = normalizeLayout(saved);
    expect(l[0]).toEqual(saved[0]);
    expect(l[1]).toEqual([['analytics'], ['links'], ['wellbeing']]);
  });

  it('validates messages', () => {
    expect(isShortsMessage({ type: 'shorts:count', id: 'x' })).toBe(true);
    expect(isShortsMessage({ type: 'shorts:time', date: T, ms: Infinity })).toBe(false);
    expect(isShortsMessage({ type: 'pomodoro:check' })).toBe(false);
    expect(isShortsMessage(null)).toBe(false);
  });
});
