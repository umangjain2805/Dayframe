/** Dayframe V2 core: migrations, grid layout, strict mode, enforcement, screen time, focus. */
import { describe, expect, it } from 'vitest';
import type { AppData, GridItem, PomodoroState, Task } from '../src/types';
import { runMigrations, storedVersion } from '../src/storage/migrations';
import { defaultData, defaultSettings, SCHEMA_VERSION } from '../src/lib/defaults';
import { normalizeKey } from '../src/lib/normalize';
import {
  ALL_WIDGETS, clampItem, collides, compact, DEFAULT_HIDDEN, defaultGrid, gridFromLegacy, mergeGrid, moveItem, normalizeGrid, nudgeItem,
  readingOrder, resizeItem, settle, visibleGrid, WIDGET_SPECS,
} from '../src/lib/grid';
import { DEFAULT_LAYOUT } from '../src/lib/layout';
import { boxOf, changeBox, effectiveBox, settleBox } from '../src/lib/strict';
import { defaultLimitRules, defaultUnlockRules, isMandatoryLocked, mandatoryTasksFor, tightenLimits, tightenUnlock, unlockStatus } from '../src/lib/unlock';
import { blocksForHost, buildDnrRules, computeBlocks, type EnforcementInput } from '../src/lib/enforcement';
import { addUsage, byCategory, MAX_SEGMENT_MS, normScreenTimeData, pruneScreenTime, topSites, usageForDomain } from '../src/lib/screentime';
import { categoryOf, domainOfUrl, matchDomainList, normalizeDomain, parseDomainList } from '../src/lib/domains';
import { activeScheduleWindow, isFocusBlocking, nextScheduleStart } from '../src/lib/focus';
import { completePhase, endDeepWork, idleState, isLocked, pause, reset, selectPhase, startDeepWork } from '../src/lib/pomodoro';
import { DEFAULT_POMODORO } from '../src/lib/defaults';
import { protectSettings } from '../src/lib/protect';
import { buildExport, mergeHistory, parseImport } from '../src/lib/importExport';
import { memoryAdapter } from './helpers';

const T = '2026-12-30';
const noOverlap = (items: GridItem[]) => items.every((a) => items.every((b) => a === b || !collides(a, b)));

function task(p: Partial<Task> & { id: string }): Task {
  return {
    title: p.id, priority: 'medium', dueDate: T, dueTime: null, completed: false, completedAt: null, order: 0, createdAt: 0, templateId: null,
    carriedFrom: null, carryDismissed: false, mandatory: false, link: null, ...p,
  };
}

// ---------------------------------------------------------------------------------------

describe('storage migration v1 → v2', () => {
  const v1 = () => ({
    schemaVersion: 1,
    settings: {
      userName: 'Umang', theme: 'light', accent: '#123456', hiddenWidgets: ['links'],
      layout: [[['notes'], ['pomodoro', 'habits'], ['agenda', 'tasks']], [['analytics'], ['links'], ['wellbeing']]],
      wellbeing: { enabled: true, dailyLimit: 7, strict: true, pending: null },
    },
    tasks: [{ id: 't1', title: 'Old task', priority: 'high', dueDate: T, dueTime: null, completed: true, completedAt: 5, order: 0, createdAt: 1 }],
    stats: { taskCompletions: { [T]: ['t1'] }, focusSessions: [{ id: 'f1', completedAt: 1, minutes: 25 }] },
    habits: [{ id: 'h1', name: 'Run', icon: 'dumbbell', createdAt: 1, order: 0, completions: { [T]: true } }],
  });

  it('upgrades without losing data, backs up the old data and keeps the arrangement', async () => {
    const store = memoryAdapter(v1());
    const r = await runMigrations(store);
    expect(r).toEqual({ from: 1, to: SCHEMA_VERSION, migrated: true });
    expect(store.data.schemaVersion).toBe(2);
    expect((store.data['backup:v1'] as { data: { tasks: unknown[] } }).data.tasks).toHaveLength(1);

    const s = normalizeKey('settings', store.data.settings);
    expect(s).toMatchObject({ userName: 'Umang', theme: 'light', accent: '#123456' });
    expect(s.wellbeing).toMatchObject({ dailyLimit: 7, strict: true, timeLimitMin: 0 });
    // The user's hidden widget stays hidden; new V2 widgets start hidden.
    for (const w of ['links', ...DEFAULT_HIDDEN]) expect(s.hiddenWidgets).toContain(w);
    // Their custom arrangement carries over: notes top-left, tasks in the right column.
    const at = (id: string) => s.grid.find((g) => g.i === id)!;
    expect(at('notes').x).toBe(0);
    expect(at('tasks').x).toBeGreaterThan(at('pomodoro').x);
    expect(noOverlap(s.grid)).toBe(true);
    expect(new Set(s.grid.map((g) => g.i)).size).toBe(ALL_WIDGETS.length);

    const tasks = normalizeKey('tasks', store.data.tasks);
    expect(tasks[0]).toMatchObject({ id: 't1', title: 'Old task', mandatory: false, link: null });
    expect(normalizeKey('stats', store.data.stats).focusSessions[0]).toMatchObject({ minutes: 25, deep: false });
    expect(normalizeKey('habits', store.data.habits)[0].completions[T]).toBe(true);
    expect(normalizeKey('dsa', store.data.dsa).problems).toEqual([]);
  });

  it('is idempotent and never touches data from a newer version', async () => {
    const store = memoryAdapter(v1());
    await runMigrations(store);
    const after = JSON.stringify(store.data.settings);
    expect((await runMigrations(store)).migrated).toBe(false);
    expect(JSON.stringify(store.data.settings)).toBe(after);

    const future = memoryAdapter({ schemaVersion: 99, settings: { userName: 'X', mystery: true } });
    expect((await runMigrations(future)).migrated).toBe(false);
    expect(future.data.settings).toEqual({ userName: 'X', mystery: true });
  });

  it('treats unversioned data as v1 and fresh installs as current', () => {
    expect(storedVersion({ settings: {} })).toBe(1);
    expect(storedVersion({})).toBe(SCHEMA_VERSION);
  });

  it('survives corrupted storage', async () => {
    const store = memoryAdapter({ schemaVersion: 1, settings: 'garbage', tasks: { not: 'a list' }, dsa: 42, internships: [null] });
    await runMigrations(store);
    expect(normalizeKey('settings', store.data.settings).userName).toBe('Umang');
    expect(normalizeKey('tasks', store.data.tasks)).toEqual([]);
    expect(normalizeKey('internships', store.data.internships).apps).toEqual([]);
  });

  it('keeps Umang as the default name but preserves a custom one', () => {
    expect(defaultSettings().userName).toBe('Umang');
    expect(normalizeKey('settings', { userName: 'Riya' }).userName).toBe('Riya');
  });
});

// ---------------------------------------------------------------------------------------

describe('dashboard grid', () => {
  it('ships a default layout without overlaps that fits the screen rows', () => {
    const g = defaultGrid();
    expect(noOverlap(g)).toBe(true);
    const visible = visibleGrid(g, DEFAULT_HIDDEN);
    expect(Math.max(...visible.map((i) => i.y + i.h))).toBe(16);
  });

  it('never lets widgets overlap after arbitrary moves and resizes', () => {
    let g = visibleGrid(defaultGrid(), []);
    let seed = 7;
    const rnd = (n: number) => ((seed = (seed * 9301 + 49297) % 233280) / 233280) * n;
    for (let k = 0; k < 300; k++) {
      const id = ALL_WIDGETS[Math.floor(rnd(ALL_WIDGETS.length))];
      g = rnd(1) < 0.5 ? moveItem(g, id, Math.floor(rnd(30)) - 3, Math.floor(rnd(30))) : resizeItem(g, id, Math.floor(rnd(28)), Math.floor(rnd(20)));
      expect(noOverlap(g)).toBe(true);
      for (const it of g) {
        expect(it.x).toBeGreaterThanOrEqual(0);
        expect(it.x + it.w).toBeLessThanOrEqual(24);
        expect(it.w).toBeGreaterThanOrEqual(WIDGET_SPECS[it.i].minW);
        expect(it.h).toBeGreaterThanOrEqual(WIDGET_SPECS[it.i].minH);
      }
    }
  });

  it('pushes the widget it lands on and compacts upwards', () => {
    const g = visibleGrid(defaultGrid(), DEFAULT_HIDDEN);
    const moved = moveItem(g, 'links', 9, 0);
    const links = moved.find((i) => i.i === 'links')!;
    expect(links).toMatchObject({ x: 9, y: 0 });
    expect(noOverlap(moved)).toBe(true);
    // Empty space closes: nothing floats with a gap above it in its columns.
    expect(compact(moved)).toEqual(moved);
  });

  it('enforces practical minimum sizes and keyboard nudges', () => {
    expect(clampItem({ i: 'tasks', x: -5, y: -1, w: 1, h: 1 })).toEqual({ i: 'tasks', x: 0, y: 0, w: WIDGET_SPECS.tasks.minW, h: WIDGET_SPECS.tasks.minH });
    const g = visibleGrid(defaultGrid(), DEFAULT_HIDDEN);
    const wider = nudgeItem(g, 'notes', 1, 0, true);
    // Widening at the right edge shifts the widget left instead of overflowing the grid.
    expect(wider.find((i) => i.i === 'notes')).toMatchObject({ x: 16, w: 8 });
    expect(noOverlap(wider)).toBe(true);
  });

  it('hidden widgets keep their slot and leave no hole', () => {
    const full = defaultGrid();
    const vis = visibleGrid(full, [...DEFAULT_HIDDEN, 'pomodoro']);
    expect(vis.find((i) => i.i === 'habits')!.y).toBe(0);
    const merged = mergeGrid(full, vis);
    expect(merged.find((i) => i.i === 'pomodoro')).toEqual(full.find((i) => i.i === 'pomodoro'));
  });

  it('normalizes corrupted layouts and adds missing widgets below', () => {
    expect(normalizeGrid('nope')).toEqual(defaultGrid());
    const g = normalizeGrid([{ i: 'tasks', x: 0, y: 0, w: 9, h: 11 }, { i: 'tasks', x: 3, y: 3, w: 3, h: 3 }, { i: 'bogus', x: 0, y: 0, w: 1, h: 1 }, { i: 'notes', x: 'a' }]);
    expect(g.map((i) => i.i).sort()).toEqual([...ALL_WIDGETS].sort());
    expect(noOverlap(g)).toBe(true);
    expect(settle(g)).toEqual(g);
  });

  it('converts the default v1 layout faithfully and stacks in reading order', () => {
    const g = gridFromLegacy(DEFAULT_LAYOUT);
    expect(noOverlap(g)).toBe(true);
    expect(readingOrder(visibleGrid(g, DEFAULT_HIDDEN)).slice(0, 3)).toEqual(['tasks', 'pomodoro', 'agenda']);
  });
});

// ---------------------------------------------------------------------------------------

describe('strict mode boxes', () => {
  it('applies tightening now and defers loosening to tomorrow', () => {
    let box = changeBox(boxOf(defaultUnlockRules()), { value: { ...defaultUnlockRules(), enabled: true }, strict: true }, T, tightenUnlock).box;
    expect(effectiveBox(box, T)).toMatchObject({ strict: true, value: { enabled: true } });
    const r = changeBox(box, { value: { ...box.value, sites: ['youtube.com'], minTasks: 0 } }, T, tightenUnlock);
    expect(r.deferred).toBe(true);
    expect(effectiveBox(r.box, T).value.sites).toContain('netflix.com');
    expect(effectiveBox(r.box, '2026-12-31').value.sites).toEqual(['youtube.com']);
    // Adding a site or raising a requirement applies immediately.
    box = changeBox(r.box, { value: { ...r.box.pending!.value, minTasks: 3 } }, T, tightenUnlock).box;
    expect(effectiveBox(box, T).value.minTasks).toBe(3);
    expect(settleBox(box, '2026-12-31').pending).toBeNull();
    // Leaving strict mode is deferred too.
    const off = changeBox(box, { strict: false }, T, tightenUnlock).box;
    expect(effectiveBox(off, T).strict).toBe(true);
    expect(effectiveBox(off, '2026-12-31').strict).toBe(false);
  });

  it('site limits keep the lowest minutes and every domain while strict', () => {
    const cur = { enabled: true, sites: [{ domain: 'reddit.com', minutes: 20 }, { domain: 'x.com', minutes: 10 }] };
    const want = { enabled: true, sites: [{ domain: 'reddit.com', minutes: 60 }] };
    expect(tightenLimits(cur, want).sites).toEqual([{ domain: 'reddit.com', minutes: 20 }, { domain: 'x.com', minutes: 10 }]);
    expect(tightenLimits(defaultLimitRules(), want)).toEqual(want);
  });

  it('import, reset and erase cannot bypass any strict setting', () => {
    const cur = defaultSettings();
    cur.unlock = { value: { ...defaultUnlockRules(), enabled: true }, strict: true, pending: null };
    cur.limits = { value: { enabled: true, sites: [{ domain: 'reddit.com', minutes: 15 }] }, strict: true, pending: null };
    cur.reels = { ...cur.reels, strict: true, dailyLimit: 3 };
    const safe = protectSettings(cur, defaultSettings());
    expect(effectiveBox(safe.unlock, new Date().toISOString().slice(0, 10)).value.enabled).toBe(true);
    expect(safe.limits.value.sites).toEqual([{ domain: 'reddit.com', minutes: 15 }]);
    expect(safe.reels.dailyLimit).toBe(3);
  });
});

// ---------------------------------------------------------------------------------------

describe('Task-to-Unlock', () => {
  const rules = { ...defaultUnlockRules(), enabled: true };
  const stats = { taskCompletions: {}, focusSessions: [] };

  it('unlocks only when every mandatory task for today is done', () => {
    const tasks = [task({ id: 'a', mandatory: true }), task({ id: 'b', mandatory: true, completed: true }), task({ id: 'c' })];
    let st = unlockStatus(rules, tasks, stats, T);
    expect(st.unlocked).toBe(false);
    expect(st.pendingTasks.map((t) => t.id)).toEqual(['a']);
    st = unlockStatus(rules, tasks.map((t) => ({ ...t, completed: true })), stats, T);
    expect(st.unlocked).toBe(true);
  });

  it('supports minimum task count and focus minutes as extra conditions', () => {
    const r = { ...rules, requireMandatory: false, minTasks: 2, minFocusMin: 30 };
    const s1 = { taskCompletions: { [T]: ['x'] }, focusSessions: [{ id: 'f', completedAt: new Date(2026, 11, 30, 9).getTime(), minutes: 25, deep: true }] };
    expect(unlockStatus(r, [], s1, T).unlocked).toBe(false);
    const s2 = { taskCompletions: { [T]: ['x', 'y'] }, focusSessions: [...s1.focusSessions, { ...s1.focusSessions[0], id: 'g' }] };
    expect(unlockStatus(r, [], s2, T).unlocked).toBe(true);
  });

  it('counts mandatory recurring tasks even before today’s occurrence exists', () => {
    const tpl = { id: 'r1', title: 'Gym', priority: 'high' as const, dueTime: null, recurrence: 'daily' as const, weekday: 1, startDate: '2026-12-01', lastGenerated: '2026-12-29', mandatory: true };
    expect(mandatoryTasksFor([], T, [tpl]).map((t) => t.id)).toEqual(['r1@2026-12-30']);
    expect(unlockStatus(rules, [], stats, T, [tpl]).unlocked).toBe(false);
    expect(unlockStatus(rules, [task({ id: 'r1@2026-12-30', mandatory: true, completed: true, templateId: 'r1' })], stats, T, [tpl]).unlocked).toBe(true);
  });

  it('locks today’s open mandatory tasks in strict mode', () => {
    const s = defaultSettings();
    s.unlock = { value: rules, strict: true, pending: null };
    expect(isMandatoryLocked(task({ id: 'a', mandatory: true }), s, T)).toBe(true);
    expect(isMandatoryLocked(task({ id: 'a', mandatory: true, completed: true }), s, T)).toBe(false);
    expect(isMandatoryLocked(task({ id: 'a', mandatory: true, dueDate: '2026-12-31' }), s, T)).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------

describe('website restriction evaluator', () => {
  const NOW = new Date(2026, 11, 30, 10).getTime();
  const base = (patch: Partial<EnforcementInput> = {}): EnforcementInput => {
    const d: AppData = defaultData(NOW);
    return { settings: d.settings, pomodoro: d.pomodoro, tasks: [], templates: [], habits: [], stats: d.stats, allowances: [], usageToday: {}, now: NOW, today: T, ...patch };
  };
  const deep = (strict: boolean): PomodoroState => startDeepWork(idleState('focus', DEFAULT_POMODORO, 0, NOW), { minutes: 50, strict }, NOW);

  it('blocks nothing by default', () => {
    expect(computeBlocks(base())).toEqual([]);
  });

  it('blocks until all mandatory habits are checked today, even when mandatory tasks are disabled', () => {
    const settings = defaultSettings();
    settings.unlock.value = { ...defaultUnlockRules(), enabled: true, requireMandatory: false };
    const habit = { id: 'h1', name: 'Exercise', icon: 'dumbbell' as const, createdAt: NOW - 86_400_000, order: 0, mandatory: true };
    const optional = { ...habit, id: 'h2', mandatory: undefined, completions: {} };
    const second = { ...habit, id: 'h3', completions: { [T]: true as const } };
    const check = (completions: AppData['habits'][number]['completions']) =>
      computeBlocks(base({ settings, habits: [{ ...habit, completions }, optional, second] }));

    expect(check({ '2026-12-29': true }).map((block) => block.kind)).toEqual(['unlock']);
    expect(check({ [T]: true })).toEqual([]);
  });

  it('Deep Work blocks the blocklist, honoring the allowlist for that system only', () => {
    const s = defaultSettings();
    s.focus = { ...s.focus, blocklist: ['youtube.com', 'reddit.com'], allowlist: ['music.youtube.com'] };
    s.unlock = { value: { ...defaultUnlockRules(), enabled: true, sites: ['youtube.com'] }, strict: false, pending: null };
    const tasks = [task({ id: 'a', mandatory: true })];
    const blocks = computeBlocks(base({ settings: s, pomodoro: deep(false), tasks }));
    expect(blocks.map((b) => b.kind)).toEqual(['focus', 'unlock']);
    expect(blocksForHost('www.youtube.com', blocks).map((m) => m.block.kind)).toEqual(['focus', 'unlock']);
    // Allowlisted subdomain escapes focus, but Task-to-Unlock still applies (all restrictions enforced).
    expect(blocksForHost('music.youtube.com', blocks).map((m) => m.block.kind)).toEqual(['unlock']);
    expect(blocksForHost('example.com', blocks)).toEqual([]);
  });

  it('blocks during plain Pomodoro focus only when integrated', () => {
    const s = defaultSettings();
    const running = { ...idleState('focus', DEFAULT_POMODORO, 0, NOW), status: 'running' as const, endsAt: NOW + 60_000 };
    expect(computeBlocks(base({ settings: s, pomodoro: running }))).toEqual([]);
    s.focus = { ...s.focus, blockDuringPomodoro: true };
    expect(computeBlocks(base({ settings: s, pomodoro: running }))[0].kind).toBe('focus');
    expect(isFocusBlocking({ ...running, phase: 'shortBreak' }, s.focus)).toBe(false);
  });

  it('site limits block once today’s usage reaches the limit (subdomains included)', () => {
    const s = defaultSettings();
    s.limits = { value: { enabled: true, sites: [{ domain: 'reddit.com', minutes: 10 }] }, strict: false, pending: null };
    expect(computeBlocks(base({ settings: s, usageToday: { 'reddit.com': 9 * 60_000 } }))).toEqual([]);
    const b = computeBlocks(base({ settings: s, usageToday: { 'reddit.com': 6 * 60_000, 'old.reddit.com': 4 * 60_000 } }));
    expect(b[0]).toMatchObject({ kind: 'limit', domains: ['reddit.com'] });
  });

  it('temporary exceptions lift non-strict blocks but never strict ones', () => {
    const s = defaultSettings();
    s.focus = { ...s.focus, blocklist: ['youtube.com'] };
    const allowances = [{ domain: 'youtube.com', until: NOW + 60_000 }];
    expect(computeBlocks(base({ settings: s, pomodoro: deep(false), allowances }))).toEqual([]);
    expect(computeBlocks(base({ settings: s, pomodoro: deep(true), allowances }))[0].kind).toBe('focus');
    // Expired exceptions are ignored.
    expect(computeBlocks(base({ settings: s, pomodoro: deep(false), allowances: [{ domain: 'youtube.com', until: NOW - 1 }] }))).toHaveLength(1);
  });

  it('compiles redirect rules with host access and plain blocks without it', () => {
    const blocks = [{ kind: 'focus' as const, domains: ['youtube.com', 'reddit.com'], excluded: ['music.youtube.com'], strict: false }];
    const rules = buildDnrRules(blocks, { blockedPage: 'chrome-extension://id/blocked.html', canRedirect: (d) => d === 'youtube.com' });
    expect(rules).toHaveLength(2);
    expect(rules[0]).toMatchObject({ id: 1, condition: { requestDomains: ['youtube.com'], excludedRequestDomains: ['music.youtube.com'], resourceTypes: ['main_frame'] }, action: { type: 'redirect' } });
    expect(rules[0].action.redirect?.regexSubstitution).toBe('chrome-extension://id/blocked.html#\\0');
    expect(rules[1]).toMatchObject({ id: 2, condition: { requestDomains: ['reddit.com'] }, action: { type: 'block' } });
    expect(new Set(rules.map((r) => r.id)).size).toBe(rules.length);
  });
});

// ---------------------------------------------------------------------------------------

describe('screen time', () => {
  it('splits usage at local midnight and accumulates per host', () => {
    const start = new Date(2026, 11, 30, 23, 59, 30).getTime();
    const d = addUsage(addUsage({ days: {} }, 'github.com', start, start + 60_000), 'github.com', start + 60_000, start + 90_000);
    expect(d.days['2026-12-30']['github.com']).toBe(30_000);
    expect(d.days['2026-12-31']['github.com']).toBe(60_000);
    expect(addUsage(d, 'x.com', 5, 5)).toBe(d);
    expect(MAX_SEGMENT_MS).toBeLessThanOrEqual(120_000);
  });

  it('aggregates by category with user overrides and finds top sites', () => {
    const day = { 'github.com': 600_000, 'www.youtube.com': 300_000, 'news.site': 100_000 };
    expect(byCategory(day, {})).toEqual({ productive: 600_000, distracting: 300_000, neutral: 100_000 });
    expect(byCategory(day, { 'youtube.com': 'productive' }).productive).toBe(900_000);
    expect(topSites(day, 2).map((s) => s.host)).toEqual(['github.com', 'www.youtube.com']);
    expect(usageForDomain({ 'reddit.com': 1, 'old.reddit.com': 2, 'notreddit.com': 4 }, 'reddit.com')).toBe(3);
  });

  it('prunes old days and rejects corrupt entries', () => {
    const d = normScreenTimeData({ days: { '2020-01-01': { 'a.com': 5 }, [T]: { 'a.com': 5, 'BAD HOST': 3, 'b.com': -1 }, nope: {} } });
    expect(d.days[T]).toEqual({ 'a.com': 5 });
    expect(Object.keys(pruneScreenTime(d, T).days)).toEqual([T]);
  });
});

describe('domains', () => {
  it('normalizes user input and page URLs', () => {
    expect(normalizeDomain('https://www.YouTube.com/feed')).toBe('youtube.com');
    expect(normalizeDomain('*.reddit.com')).toBe('reddit.com');
    expect(normalizeDomain('localhost')).toBeNull();
    expect(normalizeDomain('javascript:alert(1)')).toBeNull();
    expect(domainOfUrl('chrome://settings')).toBeNull();
    expect(domainOfUrl('https://www.github.com/x')).toBe('github.com');
    expect(parseDomainList('a.com, b.org  not_valid')).toEqual({ domains: ['a.com', 'b.org'], invalid: ['not_valid'] });
    expect(matchDomainList('m.youtube.com', ['youtube.com', 'm.youtube.com'])).toBe('m.youtube.com');
    expect(categoryOf('leetcode.com', {})).toBe('productive');
  });
});

// ---------------------------------------------------------------------------------------

describe('Deep Work timer', () => {
  const S = DEFAULT_POMODORO;
  const NOW = 1_000_000;

  it('starts on the shared Pomodoro and records a deep session on completion', () => {
    const s = startDeepWork(idleState('shortBreak', S, 2, 0), { minutes: 90, strict: false }, NOW);
    expect(s).toMatchObject({ phase: 'focus', status: 'running', deep: true, durationMs: 90 * 60_000, endsAt: NOW + 90 * 60_000, cycleCount: 2 });
    const done = completePhase(s, S, s.endsAt!);
    expect(done).toMatchObject({ finished: 'focus', focusMinutes: 90, deep: true });
    expect(done.next.deep).toBe(false);
  });

  it('strict sessions cannot be paused, reset, switched or ended early', () => {
    const s = startDeepWork(idleState('focus', S, 0, 0), { minutes: 25, strict: true }, NOW);
    expect(isLocked(s)).toBe(true);
    expect(pause(s, NOW + 1)).toBe(s);
    expect(reset(s, S, NOW + 1)).toBe(s);
    expect(selectPhase(s, 'longBreak', S, NOW)).toBe(s);
    expect(endDeepWork(s, S, NOW)).toBe(s);
    expect(startDeepWork(s, { minutes: 5, strict: false }, NOW)).toBe(s);
    const loose = startDeepWork(idleState('focus', S, 0, 0), { minutes: 25, strict: false }, NOW);
    expect(endDeepWork(loose, S, NOW).status).toBe('idle');
  });

  it('finds schedule windows (including ones crossing midnight) and the next start', () => {
    const sch = [{ id: 's', label: 'Night', days: [3], start: '23:30', durationMin: 60, strict: false, enabled: true }];
    const wed = new Date(2026, 11, 30, 23, 45).getTime(); // Wednesday
    expect(activeScheduleWindow(sch, wed)?.key).toBe('s@2026-12-30');
    const after = new Date(2026, 11, 31, 0, 15).getTime();
    expect(activeScheduleWindow(sch, after)?.end).toBe(new Date(2026, 11, 31, 0, 30).getTime());
    expect(activeScheduleWindow(sch, new Date(2026, 11, 31, 0, 31).getTime())).toBeNull();
    expect(nextScheduleStart(sch, new Date(2026, 11, 31, 12).getTime())).toBe(new Date(2027, 0, 6, 23, 30).getTime());
    expect(activeScheduleWindow([{ ...sch[0], enabled: false }], wed)).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------

describe('export / import of all modules', () => {
  it('round-trips the new modules and usage history, never resetting today', () => {
    const d = defaultData();
    d.dsa.problems = [{ id: 'p', title: 'Two Sum', url: '', platform: 'LeetCode', difficulty: 'easy', topics: ['Arrays'], status: 'solved', notes: '', solutionUrl: '', createdAt: 1, solvedDate: T, reviewOn: null, reviewCount: 0 }];
    d.internships.apps = [];
    d.allowances = [{ domain: 'youtube.com', until: Date.now() + 1000 }];
    const history = { shorts: { days: { '2026-12-01': { ids: ['abcdefghijk'], ms: 3 } } }, reels: { days: {} }, screentime: { days: { '2026-12-01': { 'a.com': 5 } } } };
    const file = buildExport(d, new Date(), history);
    expect(file.data).not.toHaveProperty('allowances');
    const res = parseImport(JSON.stringify(file));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.dsa?.problems[0].title).toBe('Two Sum');
    expect(res.history?.screentime.days['2026-12-01']).toEqual({ 'a.com': 5 });
    expect(res.summary).toContain('1 problems');
    // Merging keeps the device's today and fills in the past.
    const current: { days: Record<string, { ids: string[]; ms: number }> } = { days: { [T]: { ids: ['zzzzzzzzzzz'], ms: 9 } } };
    const merged = mergeHistory(current, { days: { [T]: { ids: [], ms: 0 }, '2026-12-01': { ids: [], ms: 1 } } }, T);
    expect(merged.days[T]).toEqual({ ids: ['zzzzzzzzzzz'], ms: 9 });
    expect(merged.days['2026-12-01']).toEqual({ ids: [], ms: 1 });
    expect(mergeHistory({ days: {} }, { days: { [T]: { ids: [], ms: 5 } } }, T).days[T]).toBeUndefined();
  });

  it('accepts v1 exports', () => {
    const res = parseImport(JSON.stringify({ app: 'dayframe', schemaVersion: 1, data: { settings: { userName: 'Umang', layout: [] }, tasks: [] } }));
    expect(res.ok && res.data.settings?.grid.length).toBe(ALL_WIDGETS.length);
  });
});
