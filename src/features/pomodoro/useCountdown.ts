import { useEffect, useState } from 'react';
import { useStore } from '../../storage/store';
import { remainingMs } from '../../lib/pomodoro';
import { requestCompletion } from './actions';

/** Ticking remaining time derived from the persisted end time, so it never drifts. */
export function useCountdown() {
  const state = useStore('pomodoro');
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (state.status !== 'running') return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [state.status, state.endsAt]);
  const rem = remainingMs(state, state.status === 'running' ? now : Date.now());
  useEffect(() => {
    if (state.status === 'running' && rem <= 0) void requestCompletion();
  }, [rem, state.status]);
  return { state, rem, fraction: state.durationMs > 0 ? rem / state.durationMs : 0 };
}
