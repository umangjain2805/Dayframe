/** Dayframe V2 modules: Reels/time limits, DSA, internships, activity, streaks, reminders. */
import { describe, expect, it } from 'vitest';
import type { Application, DsaState } from '../src/types';
import {
  changeWellbeing, defaultWellbeing, describePending, effectiveWellbeing, normShortsUsage, reelIdFromUrl, recordShort, timeLimitReached, verdictFor,
  isReelId,
} from '../src/lib/wellbeing';
import { createShortsCoordinator } from '../src/services/shortsCoordinator';
import { addProblem, dueRevisions, markRevised, REVISION_INTERVALS, setProblemStatus, solvedInWeek, solvedOn, topicProgress } from '../src/lib/dsa';
import { appliedInWeek, createApp, emptyApp, filterApps, funnel, moveApp, responseRate, statusCounts, upcomingItems } from '../src/lib/internships';
import { activityByDate, heatmapWeeks, intensity } from '../src/lib/activity';
import { allStreaks, buildContext, personalRecords, reachedAchievements, streakFrom, weeklyGoalStreak } from '../src/lib/streaks';
import { dueReminders, planReminders } from '../src/lib/reminders';
import { upcomingDeadlines, projectProgress, roadmapProgress } from '../src/lib/projects';
import { defaultData } from '../src/lib/defaults';
import { isShortsMessage, isAppMessage } from '../src/lib/messages';
import { memoryAdapter } from './helpers';

const T = '2026-12-30';
const at = (d: string) => () => new Date(`${d}T12:00:00`).getTime();

describe('Instagram Reels and time limits', () => {
  it('detects Reel shortcodes only on Instagram reel URLs', () => {
    expect(reelIdFromUrl('https://www.instagram.com/reel/C9xYz12AbCd/')).toBe('C9xYz12AbCd');
    expect(reelIdFromUrl('https://www.instagram.com/reels/C9xYz12AbCd/?igsh=1')).toBe('C9xYz12AbCd');
    expect(reelIdFromUrl('https://www.instagram.com/reels/')).toBeNull();
    expect(reelIdFromUrl('https://www.instagram.com/reels/audio/123456/')).toBeNull();
    expect(reelIdFromUrl('https://www.instagram.com/p/C9xYz12AbCd/')).toBeNull();
    expect(reelIdFromUrl('https://evil.com/reel/C9xYz12AbCd')).toBeNull();
  });

  it('blocks everything once the daily watch-time limit is used up', () => {
    const eff = { enabled: true, dailyLimit: 10, timeLimitMin: 5, strict: false };
    const usage = { days: { [T]: { ids: ['aaaaaaaaaaa'], ms: 5 * 60_000 } } };
    expect(timeLimitReached(usage, eff, T)).toBe(true);
    expect(verdictFor(usage, eff, T, 'aaaaaaaaaaa')).toEqual({ allowed: false, counted: false, reason: 'time' });
    expect(verdictFor(usage, { ...eff, timeLimitMin: 0 }, T, 'aaaaaaaaaaa').allowed).toBe(true);
    expect(recordShort(usage, { ...eff, timeLimitMin: 0 }, T, 'bbbbbbbbbbb').result.status).toBe('counted');
  });

  it('treats raising or removing a time limit as relaxing under strict mode', () => {
    let w = changeWellbeing(defaultWellbeing(), { strict: true, timeLimitMin: 20 }, T);
    expect(effectiveWellbeing(w, T).timeLimitMin).toBe(20);
    w = changeWellbeing(w, { timeLimitMin: 0 }, T);
    expect(effectiveWellbeing(w, T).timeLimitMin).toBe(20);
    expect(describePending(w, T)).toBe('time limit 20 → off');
    w = changeWellbeing(w, { timeLimitMin: 10 }, T);
    expect(effectiveWellbeing(w, T).timeLimitMin).toBe(10);
    expect(w.pending).toBeNull();
  });

  it('counts Reels in their own usage key with their own limit', async () => {
    const store = memoryAdapter({ settings: { reels: { enabled: true, dailyLimit: 2, strict: false } } });
    const reels = createShortsCoordinator(store, at(T), 'instagram');
    const shorts = createShortsCoordinator(store, at(T), 'youtube');
    await reels.count('ReelAAA1');
    await reels.count('ReelBBB2');
    expect((await reels.count('ReelCCC3')).status).toBe('blocked');
    expect((await shorts.count('abcdefghijk')).status).toBe('counted');
    expect(normShortsUsage(store.data.reels, isReelId).days[T].ids).toEqual(['ReelAAA1', 'ReelBBB2']);
    expect(store.data.shorts).toBeDefined();
  });

  it('refuses counts once the time limit is reached', async () => {
    const store = memoryAdapter({ settings: { wellbeing: { enabled: true, dailyLimit: 50, timeLimitMin: 1 } } });
    const sw = createShortsCoordinator(store, at(T));
    await sw.addTime(T, 60_000);
    expect((await sw.count('abcdefghijk')).status).toBe('blocked');
  });

  it('validates the new message shapes', () => {
    expect(isShortsMessage({ type: 'shorts:count', id: 'x', platform: 'instagram' })).toBe(true);
    expect(isShortsMessage({ type: 'shorts:count', id: 'x', platform: 'tiktok' })).toBe(false);
    expect(isShortsMessage({ type: 'dayframe:open', path: 'app.html#/focus' })).toBe(true);
    expect(isShortsMessage({ type: 'dayframe:open', path: 'javascript:alert(1)' })).toBe(false);
    expect(isAppMessage({ type: 'enforce:sync' })).toBe(true);
    expect(isAppMessage({ type: 'nope' })).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------

const input = (title: string, status: 'todo' | 'solved' = 'todo', topics = ['Arrays']) => ({
  title, url: '', platform: 'LeetCode', difficulty: 'medium' as const, topics, status, notes: '', solutionUrl: '',
});

describe('DSA tracker', () => {
  it('logs first solves, schedules spaced revisions and supports un-solving', () => {
    let s: DsaState = defaultData().dsa;
    const r = addProblem(s, input('Two Sum', 'solved'), T);
    s = r.state;
    expect(r.problem).toMatchObject({ solvedDate: T, reviewOn: '2027-01-02', reviewCount: 0 });
    expect(solvedOn(s, T)).toBe(1);
    s = addProblem(s, input('LRU Cache', 'todo', ['Linked List', 'Hashing']), T).state;
    const lru = s.problems[0];
    s = setProblemStatus(s, lru.id, 'solved', '2026-12-31');
    expect(solvedInWeek(s, T)).toBe(2);
    // Revisions: 3 → 7 → 21 → 60 days, then done; they don't count as new solves.
    s = markRevised(s, r.problem.id, '2027-01-02');
    expect(s.problems.find((p) => p.id === r.problem.id)!.reviewOn).toBe(`2027-01-${String(2 + REVISION_INTERVALS[1]).padStart(2, '0')}`);
    expect(solvedOn(s, '2027-01-02')).toBe(0);
    expect(s.log['2027-01-02']).toEqual([`r:${r.problem.id}`]);
    // Both are due by then, soonest revision first (LRU: solved 31 Dec → due 3 Jan).
    expect(dueRevisions(s.problems, '2027-01-09').map((p) => p.title)).toEqual(['LRU Cache', 'Two Sum']);
    expect(dueRevisions(s.problems, '2027-01-08').map((p) => p.title)).toEqual(['LRU Cache']);
    s = setProblemStatus(s, lru.id, 'todo', '2026-12-31');
    expect(s.problems.find((p) => p.id === lru.id)!.solvedDate).toBeNull();
    expect(solvedOn(s, '2026-12-31')).toBe(0);
    const topics = topicProgress(s.problems);
    expect(topics.find((t) => t.topic === 'Arrays')).toEqual({ topic: 'Arrays', solved: 1, total: 1 });
  });
});

// ---------------------------------------------------------------------------------------

describe('internship tracker', () => {
  const make = () => {
    let s = defaultData().internships;
    s = createApp(s, { ...emptyApp(), company: 'Acme', role: 'SDE Intern', status: 'applied', deadline: '2027-01-10' }, T, 1);
    s = createApp(s, { ...emptyApp(), company: 'Beta', status: 'saved', deadline: '2026-12-31' }, T, 2);
    s = createApp(s, { ...emptyApp(), company: 'Cobalt', location: 'Remote', status: 'saved', interviews: [{ id: 'i', date: '2027-01-02', time: '10:00', round: 'Tech', notes: '' }] }, T, 3);
    return s;
  };

  it('tracks status history and the applied date when moving across the board', () => {
    let s = make();
    const beta = s.apps.find((a) => a.company === 'Beta')!;
    expect(beta.appliedDate).toBeNull();
    s = moveApp(s, beta.id, 'oa', T, 10);
    const moved = s.apps.find((a) => a.id === beta.id)!;
    expect(moved.status).toBe('oa');
    expect(moved.appliedDate).toBe(T);
    expect(moved.history.map((h) => h.status)).toEqual(['saved', 'oa']);
    s = moveApp(s, beta.id, 'rejected', T, 11);
    expect(funnel(s.apps).oa).toBe(1);
    expect(statusCounts(s.apps).rejected).toBe(1);
    expect(responseRate(s.apps)).toBe(0.5);
    expect(appliedInWeek(s.apps, T)).toBe(2);
  });

  it('filters, searches and sorts (empty dates last)', () => {
    const s = make();
    const f = (p: Partial<Parameters<typeof filterApps>[1]>) => filterApps(s.apps, { query: '', statuses: [], sort: 'company', dir: 'asc', ...p }).map((a) => a.company);
    expect(f({})).toEqual(['Acme', 'Beta', 'Cobalt']);
    expect(f({ dir: 'desc' })).toEqual(['Cobalt', 'Beta', 'Acme']);
    expect(f({ query: 'remote' })).toEqual(['Cobalt']);
    expect(f({ statuses: ['saved'] })).toEqual(['Beta', 'Cobalt']);
    expect(f({ sort: 'deadline' })).toEqual(['Beta', 'Acme', 'Cobalt']);
    expect(f({ sort: 'deadline', dir: 'desc' })).toEqual(['Acme', 'Beta', 'Cobalt']);
  });

  it('lists upcoming interviews, deadlines and follow-ups for the agenda', () => {
    const s = make();
    const apps: Application[] = s.apps.map((a) => (a.company === 'Acme' ? { ...a, followUp: T } : a));
    const items = upcomingItems(apps, T, 7);
    expect(items.map((i) => i.kind)).toEqual(['followup', 'deadline', 'interview']);
    expect(upcomingItems(apps, T, 0).map((i) => i.kind)).toEqual(['followup']);
  });

  it('plans reminders once, skipping stale ones', () => {
    const s = make();
    const plan = planReminders({ internships: s, dsa: defaultData().dsa, projects: defaultData().projects }, '2027-01-02');
    const iv = plan.find((r) => r.id.startsWith('iv-'))!;
    expect(iv.at).toBe(new Date(2027, 0, 2, 9, 30).getTime());
    expect(dueReminders(plan, new Set(), iv.at - 1).find((r) => r.id === iv.id)).toBeUndefined();
    expect(dueReminders(plan, new Set(), iv.at + 1000).map((r) => r.id)).toContain(iv.id);
    expect(dueReminders(plan, new Set([iv.id]), iv.at + 1000).map((r) => r.id)).not.toContain(iv.id);
    expect(dueReminders(plan, new Set(), iv.at + 7 * 3_600_000).map((r) => r.id)).not.toContain(iv.id);
    const deadline = planReminders({ internships: s, dsa: defaultData().dsa, projects: defaultData().projects }, T);
    expect(deadline.some((r) => r.title === 'Application deadline tomorrow')).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------

describe('activity, heatmap, streaks and achievements', () => {
  const src = () => {
    const d = defaultData();
    d.stats.taskCompletions = { '2026-12-28': ['a'], '2026-12-29': ['b', 'c'], [T]: ['d'] };
    d.stats.focusSessions = [{ id: 'f', completedAt: new Date(2026, 11, 29, 9).getTime(), minutes: 50, deep: true }];
    d.dsa.log = { [T]: ['p1', 'r:p0'] };
    d.habits = [{ id: 'h', name: 'Run', icon: 'dumbbell', createdAt: 0, order: 0, completions: { '2026-12-27': true } }];
    d.projects.items = [{ id: 'pj', name: 'App', description: '', repoUrl: '', status: 'active', deadline: '2026-12-31', createdAt: 0, milestones: [{ id: 'm', title: 'MVP', due: T, done: false }], tasks: [{ id: 't', title: 'API', done: true, doneDate: '2026-12-29', due: null }] }];
    return d;
  };

  it('aggregates only recorded activity per day', () => {
    const map = activityByDate(src());
    expect(map.get('2026-12-29')).toEqual({ tasks: 2, coding: 1, focus: 1, focusMin: 50, habits: 0 });
    expect(map.get(T)).toMatchObject({ tasks: 1, coding: 2 });
    expect(map.has('2026-12-01')).toBe(false);
  });

  it('colors the heatmap relative to the busiest day and leaves empty days blank', () => {
    const cols = heatmapWeeks(activityByDate(src()), T, 2, ['tasks', 'coding', 'focus', 'habits']);
    expect(cols).toHaveLength(2);
    expect(cols[1][0].date).toBe('2026-12-28'); // Monday column
    const cells = cols.flat();
    expect(cells.find((c) => c.date === '2026-12-29')!.level).toBe(4);
    expect(cells.find((c) => c.date === '2026-12-22')!.level).toBe(0);
    expect(cells.find((c) => c.date === '2027-01-03')!.future).toBe(true);
    expect(intensity(1, 8)).toBe(1);
    expect(intensity(0, 8)).toBe(0);
  });

  it('computes current and longest streaks (today optional)', () => {
    expect(streakFrom(new Set(['2026-12-28', '2026-12-29']), T)).toEqual({ current: 2, longest: 2, activeToday: false });
    expect(streakFrom(new Set(['2026-12-20', '2026-12-21', '2026-12-22', T]), T)).toEqual({ current: 1, longest: 3, activeToday: true });
    const s = allStreaks(activityByDate(src()), T);
    expect(s.tasks.current).toBe(3);
    expect(s.habits.current).toBe(0);
    expect(weeklyGoalStreak((w) => w >= -2)).toBe(3);
    expect(personalRecords(activityByDate(src())).mostTasksDay).toEqual({ value: 2, date: '2026-12-29' });
  });

  it('awards achievements from real data only', () => {
    const empty = reachedAchievements(buildContext(defaultData(), T));
    expect(empty).toEqual([]);
    const got = reachedAchievements(buildContext(src(), T));
    expect(got).toContain('tasks-1');
    expect(got).toContain('focus-first-deep');
    expect(got).not.toContain('tasks-100');
  });

  it('computes project and roadmap progress and deadlines', () => {
    const d = src();
    expect(projectProgress(d.projects.items[0])).toEqual({ done: 1, total: 2, percent: 50 });
    expect(upcomingDeadlines(d.projects, T, 1).map((x) => x.kind)).toEqual(['milestone', 'project']);
    expect(roadmapProgress({ id: 'r', title: 'R', description: '', createdAt: 0, subjects: [] }).percent).toBe(0);
  });
});

import { importSheet, type SheetItem } from '../src/lib/striver';
import sheet from '../src/data/striver-a2z.json';

describe('Striver sheet import', () => {
  const empty = { problems: [], dailyGoal: 2, weeklyGoal: 10, log: {} };
  it('imports selected steps once and skips duplicates', () => {
    const items = sheet as SheetItem[];
    const a = importSheet(empty, items, ['Arrays']);
    expect(a.added).toBeGreaterThan(20);
    expect(a.state.problems.every((p) => p.status === 'todo' && p.topics.length > 0)).toBe(true);
    const b = importSheet(a.state, items, ['Arrays']);
    expect(b.added).toBe(0);
    expect(b.skipped).toBe(a.added + a.skipped);
  });
});
