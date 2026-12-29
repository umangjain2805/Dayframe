import { describe, expect, it } from 'vitest';
import type { PomodoroSettings } from '../src/types';
import { DEFAULT_POMODORO } from '../src/lib/defaults';
import { applySettings, completePhase, formatCountdown, idleState, isDue, pause, remainingMs, reset, start } from '../src/lib/pomodoro';
import { processPomodoro } from '../src/services/pomodoroRunner';
import { memoryAdapter } from './helpers';

const S: PomodoroSettings = { ...DEFAULT_POMODORO };
const MIN = 60_000;

describe('pomodoro state machine', () => {
  it('starts, pauses and resumes using timestamps (no drift)', () => {
    let s = idleState('focus', S, 0, 0);
    expect(remainingMs(s, 0)).toBe(25 * MIN);
    s = start(s, 1000);
    expect(s.endsAt).toBe(1000 + 25 * MIN);
    expect(remainingMs(s, 1000 + 10 * MIN)).toBe(15 * MIN);
    s = pause(s, 1000 + 10 * MIN);
    expect(s).toMatchObject({ status: 'paused', endsAt: null, remainingMs: 15 * MIN });
    // Time passing while paused doesn't count.
    s = start(s, 5_000_000);
    expect(s.endsAt).toBe(5_000_000 + 15 * MIN);
  });

  it('reset restores the full duration', () => {
    const s = reset(pause(start(idleState('focus', S, 2, 0), 0), MIN), S, MIN);
    expect(s).toMatchObject({ status: 'idle', remainingMs: 25 * MIN, cycleCount: 2 });
  });

  it('is due only when running past the end time', () => {
    const s = start(idleState('shortBreak', S, 0, 0), 0);
    expect(isDue(s, 5 * MIN - 1)).toBe(false);
    expect(isDue(s, 5 * MIN)).toBe(true);
    expect(isDue(pause(s, 1), 10 * MIN)).toBe(false);
  });

  it('cycles focus → short break, and long break after the interval', () => {
    let s = start(idleState('focus', S, 0, 0), 0);
    const c1 = completePhase(s, S, 25 * MIN);
    expect(c1).toMatchObject({ finished: 'focus', focusMinutes: 25 });
    expect(c1.next).toMatchObject({ phase: 'shortBreak', status: 'idle', cycleCount: 1 });

    s = start(idleState('focus', S, 3, 0), 0);
    const c4 = completePhase(s, S, 25 * MIN);
    expect(c4.next.phase).toBe('longBreak');

    const afterLong = completePhase(start(c4.next, 0), S, 15 * MIN);
    expect(afterLong.next).toMatchObject({ phase: 'focus', cycleCount: 0 });
    expect(afterLong.focusMinutes).toBe(0);
  });

  it('auto-starts the next phase when enabled', () => {
    const auto = { ...S, autoStartBreaks: true };
    const c = completePhase(start(idleState('focus', auto, 0, 0), 0), auto, 25 * MIN);
    expect(c.next).toMatchObject({ status: 'running', endsAt: 25 * MIN + 5 * MIN });
  });

  it('applies new settings to idle timers only', () => {
    const custom = { ...S, focusMin: 50 };
    expect(applySettings(idleState('focus', S, 0, 0), custom, 0).remainingMs).toBe(50 * MIN);
    const running = start(idleState('focus', S, 0, 0), 0);
    expect(applySettings(running, custom, 0)).toBe(running);
  });

  it('formats countdowns', () => {
    expect(formatCountdown(25 * MIN)).toBe('25:00');
    expect(formatCountdown(61_001)).toBe('01:02');
    expect(formatCountdown(0)).toBe('00:00');
  });
});

describe('pomodoro runner (service worker logic)', () => {
  it('completes a due focus session exactly once even with concurrent triggers', async () => {
    const endsAt = Date.now() - 1000;
    const running = { ...start(idleState('focus', S, 0, 0), endsAt - 25 * MIN) };
    const adapter = memoryAdapter({ pomodoro: running, settings: undefined, stats: { taskCompletions: {}, focusSessions: [] } });
    const notes: string[] = [];
    const notify = (title: string) => notes.push(title);
    await Promise.all([processPomodoro(adapter, notify), processPomodoro(adapter, notify), processPomodoro(adapter, notify)]);
    const stats = adapter.data.stats as { focusSessions: { minutes: number; completedAt: number }[] };
    expect(stats.focusSessions).toHaveLength(1);
    expect(stats.focusSessions[0]).toMatchObject({ minutes: 25, completedAt: endsAt });
    expect((adapter.data.pomodoro as { phase: string }).phase).toBe('shortBreak');
    expect(notes).toEqual(['Focus session complete']);
  });

  it('does nothing when the timer is not due', async () => {
    const adapter = memoryAdapter({ pomodoro: start(idleState('focus', S, 0, 0), Date.now()) });
    expect(await processPomodoro(adapter, () => undefined)).toBeNull();
    expect(adapter.writes).toBe(0);
  });

  it('skips notifications for sessions that ended long ago (browser was closed)', async () => {
    const endsAt = Date.now() - 60 * MIN;
    const adapter = memoryAdapter({ pomodoro: start(idleState('focus', S, 0, 0), endsAt - 25 * MIN) });
    const notes: string[] = [];
    await processPomodoro(adapter, (t) => notes.push(t));
    expect(notes).toHaveLength(0);
    expect((adapter.data.stats as { focusSessions: unknown[] }).focusSessions).toHaveLength(1);
  });
});

