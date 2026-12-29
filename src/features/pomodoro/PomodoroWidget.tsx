import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Pause, Play, RotateCw, Settings2 } from 'lucide-react';
import type { PomodoroPhase } from '../../types';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { Menu } from '../../components/ui/Menu';
import { useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { toDateKey } from '../../lib/date';
import { formatCountdown, PHASE_LABEL, phaseMinutes, remainingMs } from '../../lib/pomodoro';
import { choosePhase, pauseTimer, requestCompletion, resetTimer, startTimer } from './actions';
import { PomodoroSettingsDialog } from './PomodoroSettingsDialog';

const PHASES: PomodoroPhase[] = ['focus', 'shortBreak', 'longBreak'];
const R = 101;
const C = 2 * Math.PI * R;

export function PomodoroWidget() {
  const state = useStore('pomodoro');
  const settings = useStore('settings').pomodoro;
  const stats = useStore('stats');
  const { today } = useClock();
  const [now, setNow] = useState(Date.now());
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Fast local tick while running; derived from the persisted end time so it never drifts.
  useEffect(() => {
    if (state.status !== 'running') return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [state.status, state.endsAt]);

  const rem = remainingMs(state, state.status === 'running' ? now : Date.now());
  const fraction = state.durationMs > 0 ? rem / state.durationMs : 0;

  useEffect(() => {
    if (state.status === 'running' && rem <= 0) void requestCompletion();
  }, [rem, state.status]);

  // Reflect the countdown in the tab title while running.
  useEffect(() => {
    document.title = state.status === 'running' ? `${formatCountdown(rem)} · ${PHASE_LABEL[state.phase]}` : 'New Tab';
  }, [rem, state.status, state.phase]);

  const sessionsToday = useMemo(
    () => stats.focusSessions.filter((s) => toDateKey(new Date(s.completedAt)) === today).length,
    [stats.focusSessions, today],
  );

  const primary =
    state.status === 'running'
      ? { label: 'Pause', icon: <Pause size={16} fill="currentColor" />, onClick: pauseTimer }
      : state.status === 'paused'
        ? { label: 'Resume', icon: <Play size={16} fill="currentColor" />, onClick: startTimer }
        : {
            label: state.phase === 'focus' ? 'Start focus' : 'Start break',
            icon: <Play size={16} fill="currentColor" />,
            onClick: startTimer,
          };

  const isBreak = state.phase !== 'focus';

  return (
    <WidgetCard
      title={
        <span className="flex items-baseline gap-2">
          Pomodoro
          {sessionsToday > 0 && (
            <span className="text-xs font-normal text-faint" title="Focus sessions completed today">
              {sessionsToday} today
            </span>
          )}
        </span>
      }
      titleId="w-pomodoro"
      headerClassName="pt-4"
      right={
        <Menu
          label="Timer mode"
          items={PHASES.map((p) => ({
            key: p,
            label: `${PHASE_LABEL[p]} · ${phaseMinutes(p, settings)} min`,
            active: p === state.phase,
            onSelect: () => choosePhase(p),
          }))}
          trigger={({ open, toggle, id }) => (
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={open}
              aria-controls={id}
              onClick={toggle}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[0.9rem] text-ink/90 hover:bg-elev"
            >
              {PHASE_LABEL[state.phase]} • {Math.round(state.durationMs / 60000)} min
              <ChevronDown size={16} className="text-muted" />
            </button>
          )}
        />
      }
    >
      <div className="relative mx-6 mb-3 mt-1 min-h-[120px] flex-1">
        <svg viewBox="12 12 216 216" className="absolute inset-0 h-full w-full" role="timer" aria-label={`${PHASE_LABEL[state.phase]}: ${formatCountdown(rem)} remaining`}>
          <defs>
            <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" style={{ stopColor: 'rgb(var(--accent))' }} />
              <stop offset="100%" style={{ stopColor: 'rgb(var(--accent))', stopOpacity: 0.55 }} />
            </linearGradient>
          </defs>
          <circle cx="120" cy="120" r={R} fill="none" strokeWidth="7" style={{ stroke: 'rgb(var(--accent) / 0.16)' }} />
          <circle
            cx="120"
            cy="120"
            r={R}
            fill="none"
            stroke="url(#ring-grad)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - fraction)}
            transform="rotate(-90 120 120)"
            style={{ transition: state.status === 'running' ? 'stroke-dashoffset 0.25s linear' : 'stroke-dashoffset 0.4s ease' }}
          />
          <text
            x="120"
            y="130"
            textAnchor="middle"
            style={{ fill: 'rgb(var(--text))', fontSize: 48, fontWeight: 650, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}
          >
            {formatCountdown(rem)}
          </text>
          <rect x={isBreak ? 60 : 84} y="144" width={isBreak ? 120 : 72} height="28" rx="14" style={{ fill: 'rgb(var(--surface-2))' }} />
          <text x="120" y="163" textAnchor="middle" style={{ fill: 'rgb(var(--text) / 0.9)', fontSize: 14.5, fontWeight: 500 }}>
            {state.status === 'paused' ? 'Paused' : PHASE_LABEL[state.phase]}
          </text>
        </svg>
      </div>

      <div className="flex shrink-0 items-center justify-center gap-3 px-6 pb-[18px]">
        <button type="button" onClick={primary.onClick} className="btn-primary h-[38px] w-full max-w-[252px] text-[0.98rem]">
          {primary.icon}
          {primary.label}
        </button>
        <button type="button" onClick={resetTimer} className="btn-ghost h-[38px] w-10 px-0" aria-label="Reset timer" title="Reset">
          <RotateCw size={17} />
        </button>
        <button type="button" onClick={() => setSettingsOpen(true)} className="btn-ghost h-[38px] w-10 px-0" aria-label="Timer settings" title="Timer settings">
          <Settings2 size={17} />
        </button>
      </div>
      <PomodoroSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </WidgetCard>
  );
}
