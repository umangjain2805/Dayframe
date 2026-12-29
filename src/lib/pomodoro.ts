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
  return { phase, status: 'idle', endsAt: null, remainingMs: durationMs, durationMs, cycleCount, updatedAt: now };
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
  if (state.status !== 'running') return state;
  return { ...state, status: 'paused', endsAt: null, remainingMs: remainingMs(state, now), updatedAt: now };
}

export function reset(state: PomodoroState, s: PomodoroSettings, now: number): PomodoroState {
  return idleState(state.phase, s, state.cycleCount, now);
}

export function selectPhase(state: PomodoroState, phase: PomodoroPhase, s: PomodoroSettings, now: number): PomodoroState {
  return idleState(phase, s, state.cycleCount, now);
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
  };
}

export function formatCountdown(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function completionMessage(finished: PomodoroPhase, next: PomodoroState): { title: string; message: string } {
  if (finished === 'focus') {
    return {
      title: 'Focus session complete',
      message: next.phase === 'longBreak' ? 'Great work! Time for a long break.' : 'Nice job. Take a short break.',
    };
  }
  return { title: 'Break is over', message: 'Ready to focus again?' };
}
