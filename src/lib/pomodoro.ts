import type { PomodoroPhase, PomodoroSettings, PomodoroState } from '../types';

export const PHASE_LABEL: Record<PomodoroPhase, string> = {
  focus: 'Focus',
  shortBreak: 'Short break',
  longBreak: 'Long break',
};

export function phaseMinutes(phase: PomodoroPhase, s: PomodoroSettings): number {
  return phase === 'focus' ? s.focusMin : phase === 'shortBreak' ? s.shortBreakMin : s.longBreakMin;
}

export function phaseDurationMs(phase: PomodoroPhase, s: PomodoroSettings): number {
  return phaseMinutes(phase, s) * 60_000;
}

export function idleState(phase: PomodoroPhase, s: PomodoroSettings, cycleCount: number, now: number): PomodoroState {
  const durationMs = phaseDurationMs(phase, s);
  return { phase, status: 'idle', endsAt: null, remainingMs: durationMs, durationMs, cycleCount, updatedAt: now, deep: false, strict: false, scheduleId: null };
}

/** A strict Deep Work session can't be paused, reset, switched or ended early. */
export function isLocked(state: PomodoroState): boolean {
  return state.deep && state.strict && state.phase === 'focus' && state.status !== 'idle';
}

export function remainingMs(state: PomodoroState, now: number): number {
  if (state.status === 'running' && state.endsAt !== null) return Math.max(0, state.endsAt - now);
  return Math.max(0, state.remainingMs);
}

export function start(state: PomodoroState, now: number): PomodoroState {
  if (state.status === 'running') return state;
  const rem = state.remainingMs > 0 ? state.remainingMs : state.durationMs;
  return { ...state, status: 'running', endsAt: now + rem, remainingMs: rem, updatedAt: now };
}

export function pause(state: PomodoroState, now: number): PomodoroState {
  if (state.status !== 'running' || isLocked(state)) return state;
  return { ...state, status: 'paused', endsAt: null, remainingMs: remainingMs(state, now), updatedAt: now };
}

export function reset(state: PomodoroState, s: PomodoroSettings, now: number): PomodoroState {
  if (isLocked(state)) return state;
  return idleState(state.phase, s, state.cycleCount, now);
}

export function selectPhase(state: PomodoroState, phase: PomodoroPhase, s: PomodoroSettings, now: number): PomodoroState {
  if (isLocked(state)) return state;
  return idleState(phase, s, state.cycleCount, now);
}

/**
 * Starts a Deep Work focus session on the shared Pomodoro timer. Any break or plain focus
 * phase is replaced; a strict session already in progress is left alone.
 */
export function startDeepWork(
  state: PomodoroState,
  opts: { minutes: number; strict: boolean; scheduleId?: string | null; endsAt?: number },
  now: number,
): PomodoroState {
  if (isLocked(state)) return state;
  const durationMs = Math.max(60_000, Math.round(opts.minutes) * 60_000);
  const endsAt = opts.endsAt ?? now + durationMs;
  return {
    phase: 'focus',
    status: 'running',
    endsAt,
    remainingMs: Math.max(0, endsAt - now),
    durationMs,
    cycleCount: state.cycleCount,
    updatedAt: now,
    deep: true,
    strict: opts.strict,
    scheduleId: opts.scheduleId ?? null,
  };
}

/** Ends a non-strict Deep Work session early. Nothing is recorded. */
export function endDeepWork(state: PomodoroState, s: PomodoroSettings, now: number): PomodoroState {
  if (!state.deep || isLocked(state)) return state;
  return idleState('focus', s, state.cycleCount, now);
}

export function isDue(state: PomodoroState, now: number): boolean {
  return state.status === 'running' && state.endsAt !== null && state.endsAt <= now;
}

/** When settings change, idle timers pick up the new duration immediately. */
export function applySettings(state: PomodoroState, s: PomodoroSettings, now: number): PomodoroState {
  if (state.status !== 'idle') return state;
  const durationMs = phaseDurationMs(state.phase, s);
  if (durationMs === state.durationMs && state.remainingMs === durationMs) return state;
  return { ...state, durationMs, remainingMs: durationMs, updatedAt: now };
}

export interface PhaseCompletion {
  next: PomodoroState;
  finished: PomodoroPhase;
  focusMinutes: number;
  deep: boolean;
}

/** Finishes the current phase and prepares the next one. */
export function completePhase(state: PomodoroState, s: PomodoroSettings, now: number): PhaseCompletion {
  const finished = state.phase;
  let nextPhase: PomodoroPhase;
  let cycle = state.cycleCount;
  let autoStart: boolean;
  if (finished === 'focus') {
    cycle += 1;
    nextPhase = cycle >= Math.max(1, s.longBreakInterval) ? 'longBreak' : 'shortBreak';
    autoStart = s.autoStartBreaks;
  } else {
    if (finished === 'longBreak') cycle = 0;
    nextPhase = 'focus';
    autoStart = s.autoStartFocus;
  }
  let next = idleState(nextPhase, s, cycle, now);
  if (autoStart) next = start(next, now);
  return {
    next,
    finished,
    focusMinutes: finished === 'focus' ? Math.round(state.durationMs / 60_000) : 0,
    deep: finished === 'focus' && state.deep,
  };
}

export function formatCountdown(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(Math.floor(total / 60)).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${String(sec).padStart(2, '0')}` : `${mm}:${String(sec).padStart(2, '0')}`;
}

export function completionMessage(finished: PomodoroPhase, next: PomodoroState, deep = false): { title: string; message: string } {
  if (finished === 'focus') {
    return {
      title: deep ? 'Deep work session complete' : 'Focus session complete',
      message: next.phase === 'longBreak' ? 'Great work! Time for a long break.' : 'Nice job. Take a short break.',
    };
  }
  return { title: 'Break is over', message: 'Ready to focus again?' };
}
