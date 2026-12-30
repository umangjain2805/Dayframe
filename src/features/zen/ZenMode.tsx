import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Maximize, Minimize, Pause, Play, ShieldCheck, X } from 'lucide-react';
import { useStore } from '../../storage/store';
import { setUI } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { useNow } from '../../hooks/useNow';
import { formatClock } from '../../lib/date';
import { formatCountdown, isLocked, PHASE_LABEL } from '../../lib/pomodoro';
import { PRIORITY_RANK, tasksForDate } from '../../lib/tasks';
import { useCountdown } from '../pomodoro/useCountdown';
import { pauseTimer, startDeep, startTimer } from '../pomodoro/actions';
import { toggleTaskDone } from '../tasks/actions';

/** Minimal full-window focus view: timer, current priority, clock. Esc or Z exits. */
export default function ZenMode() {
  const settings = useStore('settings');
  const tasks = useStore('tasks');
  const { today } = useClock();
  const now = useNow(1000);
  const { state, rem, fraction } = useCountdown();
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const root = useRef<HTMLDivElement>(null);

  // The current priority: first unfinished task by priority, then by order.
  const priority = useMemo(
    () => tasksForDate(tasks, today).filter((t) => !t.completed).sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.order - b.order)[0],
    [tasks, today],
  );

  const exit = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    setUI({ zenMode: false });
  };

  useEffect(() => {
    root.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) exit();
      if (e.key === ' ' && e.target === root.current) {
        e.preventDefault();
        if (state.status === 'running') pauseTimer();
        else startTimer();
      }
    };
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFs);
    };
  });

  const locked = isLocked(state);
  const label = state.deep ? 'Deep work' : PHASE_LABEL[state.phase];

  return (
    <div
      ref={root}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Zen mode"
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-app/95 px-6 outline-none backdrop-blur-xl animate-fade"
    >
      <div className="absolute right-5 top-5 flex gap-2">
        <button
          type="button"
          className="icon-btn h-10 w-10"
          aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}
          title={fullscreen ? 'Exit full screen' : 'Full screen'}
          onClick={() => (fullscreen ? void document.exitFullscreen() : void document.documentElement.requestFullscreen().catch(() => undefined))}
        >
          {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
        </button>
        <button type="button" className="icon-btn h-10 w-10" aria-label="Exit Zen mode (Esc)" title="Exit (Esc or Z)" onClick={exit}>
          <X size={18} />
        </button>
      </div>

      <time className="mb-10 text-lg tabular-nums text-muted" dateTime={now.toISOString()}>
        {formatClock(now, settings.clock24h)}
      </time>

      <p className="mb-3 flex items-center gap-2 text-sm uppercase tracking-[0.2em] text-accent-ink">
        {state.deep && <ShieldCheck size={15} />} {state.status === 'paused' ? 'Paused' : label}
      </p>
      <div className="text-[clamp(5rem,16vw,12rem)] font-semibold leading-none tracking-[-0.04em] tabular-nums" role="timer" aria-label={`${label}: ${formatCountdown(rem)} remaining`}>
        {formatCountdown(rem)}
      </div>
      <div className="mt-6 h-1 w-[min(520px,80vw)] overflow-hidden rounded-full bg-line/60" aria-hidden>
        <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${(1 - fraction) * 100}%` }} />
      </div>

      <div className="mt-8 flex items-center gap-3">
        {state.status === 'running' ? (
          <button type="button" className="btn-ghost h-11 px-6" onClick={pauseTimer} disabled={locked}>
            <Pause size={16} /> {locked ? 'Strict session' : 'Pause'}
          </button>
        ) : (
          <button type="button" className="btn-primary h-11 px-6" onClick={startTimer}>
            <Play size={16} /> {state.status === 'paused' ? 'Resume' : 'Start'}
          </button>
        )}
        {!state.deep && state.status !== 'running' && (
          <button type="button" className="btn-ghost h-11 px-5" onClick={() => startDeep(settings.focus.customMin, settings.focus.defaultStrict)}>
            <ShieldCheck size={16} /> Deep work {settings.focus.customMin}m
          </button>
        )}
      </div>

      <div className="mt-14 max-w-xl text-center">
        {priority ? (
          <>
            <p className="mb-2 text-xs uppercase tracking-[0.2em] text-faint">Current priority</p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-faint/70 hover:border-accent"
                aria-label={`Mark "${priority.title}" as done`}
                onClick={() => toggleTaskDone(priority.id, today)}
              >
                <Check size={15} className="text-accent-ink opacity-0 hover:opacity-100" />
              </button>
              <p className="text-2xl font-medium">{priority.title}</p>
            </div>
          </>
        ) : (
          <p className="text-muted">Nothing left for today. Enjoy the calm.</p>
        )}
      </div>
      <p className="absolute bottom-5 text-xs text-faint">Space: start/pause · Esc or Z: exit</p>
    </div>
  );
}
