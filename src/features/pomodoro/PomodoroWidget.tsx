import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Lock, Pause, Play, RotateCw, Settings2, ShieldCheck, Square } from 'lucide-react';
import type { PomodoroPhase } from '../../types';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { Menu } from '../../components/ui/Menu';
import { setKey, useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { toDateKey } from '../../lib/date';
import { formatCountdown, isLocked, PHASE_LABEL, phaseMinutes } from '../../lib/pomodoro';
import { useCountdown } from './useCountdown';
import { FOCUS_PRESETS, isFocusBlocking, MAX_FOCUS_MIN, MIN_FOCUS_MIN } from '../../lib/focus';
import { choosePhase, endDeep, pauseTimer, resetTimer, startDeep, startTimer } from './actions';
import { PomodoroSettingsDialog } from './PomodoroSettingsDialog';

const PHASES: PomodoroPhase[] = ['focus', 'shortBreak', 'longBreak'];
const R = 101;
const C = 2 * Math.PI * R;


export function DeepWorkMenu({ compact = false }: { compact?: boolean }) {
  const settings = useStore('settings');
  const state = useStore('pomodoro');
  const [custom, setCustom] = useState(String(settings.focus.customMin));
  const [strict, setStrict] = useState(settings.focus.defaultStrict);
  const locked = isLocked(state);
  const startCustom = () => {
    const n = Math.round(Number(custom));
    if (!Number.isFinite(n) || n < MIN_FOCUS_MIN || n > MAX_FOCUS_MIN) return;
    setKey('settings', (s) => ({ ...s, focus: { ...s.focus, customMin: n } }));
    startDeep(n, strict);
  };
  return (
    <Menu
      label="Deep work"
      items={[
        ...FOCUS_PRESETS.map((m) => ({ key: String(m), label: `Deep work · ${m} min`, onSelect: () => startDeep(m, strict), icon: <ShieldCheck size={14} /> })),
        {
          key: 'pomo',
          label: settings.focus.blockDuringPomodoro ? 'Blocking during every focus ✓' : 'Block sites during every focus',
          active: settings.focus.blockDuringPomodoro,
          onSelect: () => setKey('settings', (s) => ({ ...s, focus: { ...s.focus, blockDuringPomodoro: !s.focus.blockDuringPomodoro } })),
        },
        { key: 'cfg', label: 'Blocklist, schedules & history…', onSelect: () => window.location.assign('app.html#/focus') },
      ]}
      footer={
        <div className="mt-1 space-y-2 border-t border-line px-3 py-2.5" onKeyDown={(e) => e.stopPropagation()}>
          <label className="flex items-center justify-between gap-2 text-xs text-muted">
            Custom (min)
            <input
              className="input h-8 w-16 px-2 text-center text-sm tabular-nums"
              inputMode="numeric"
              aria-label="Custom deep work minutes"
              value={custom}
              onChange={(e) => setCustom(e.target.value.replace(/\D/g, '').slice(0, 3))}
              onKeyDown={(e) => e.key === 'Enter' && startCustom()}
            />
            <button type="button" className="btn-primary h-8 px-2.5 text-xs" onClick={startCustom}>
              Start
            </button>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
            <input type="checkbox" checked={strict} onChange={(e) => setStrict(e.target.checked)} className="accent-[rgb(var(--accent))]" />
            Strict: can't pause or end early
          </label>
        </div>
      }
      trigger={({ open, toggle, id }) => (
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={id}
          onClick={toggle}
          disabled={locked}
          title={locked ? 'Strict session in progress' : 'Start a Deep Work session'}
          className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[0.85rem] transition-colors disabled:opacity-50 ${
            state.deep ? 'bg-accent/15 text-accent-ink' : 'text-ink/90 hover:bg-elev'
          }`}
        >
          <ShieldCheck size={15} />
          {!compact && 'Deep work'}
        </button>
      )}
    />
  );
}

export function PomodoroWidget() {
  const settings = useStore('settings');
  const stats = useStore('stats');
  const { today } = useClock();
  const { state, rem, fraction } = useCountdown();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const locked = isLocked(state);
  const blocking = isFocusBlocking(state, settings.focus);

  // Reflect the countdown in the tab title while running.
  useEffect(() => {
    document.title = state.status === 'running' ? `${formatCountdown(rem)} · ${state.deep ? 'Deep work' : PHASE_LABEL[state.phase]}` : 'New Tab';
  }, [rem, state.status, state.phase, state.deep]);

  const sessionsToday = useMemo(() => stats.focusSessions.filter((s) => toDateKey(new Date(s.completedAt)) === today).length, [stats.focusSessions, today]);

  const label = state.deep ? 'Deep work' : PHASE_LABEL[state.phase];
  const primary =
    state.status === 'running'
      ? { label: locked ? 'Strict session' : 'Pause', icon: locked ? <Lock size={15} /> : <Pause size={16} fill="currentColor" />, onClick: pauseTimer }
      : state.status === 'paused'
        ? { label: 'Resume', icon: <Play size={16} fill="currentColor" />, onClick: startTimer }
        : { label: state.phase === 'focus' ? 'Start focus' : 'Start break', icon: <Play size={16} fill="currentColor" />, onClick: startTimer };

  const pillW = state.deep || state.phase !== 'focus' ? 120 : 72;

  return (
    <WidgetCard
      title={
        <span className="flex items-baseline gap-2">
          {state.deep ? 'Deep work' : 'Pomodoro'}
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
        <>
          <DeepWorkMenu compact />
          <Menu
            label="Timer mode"
            items={PHASES.map((p) => ({
              key: p,
              label: `${PHASE_LABEL[p]} · ${phaseMinutes(p, settings.pomodoro)} min`,
              active: p === state.phase && !state.deep,
              onSelect: () => choosePhase(p),
            }))}
            trigger={({ open, toggle, id }) => (
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={id}
                onClick={toggle}
                disabled={locked}
                className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[0.9rem] text-ink/90 hover:bg-elev disabled:opacity-50"
              >
                {label} • {Math.round(state.durationMs / 60000)} min
                <ChevronDown size={16} className="text-muted" />
              </button>
            )}
          />
        </>
      }
    >
      <div className="relative mx-6 mb-2 mt-1 min-h-[110px] flex-1">
        <svg viewBox="12 12 216 216" className="absolute inset-0 h-full w-full" role="timer" aria-label={`${label}: ${formatCountdown(rem)} remaining`}>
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
          <text x="120" y="130" textAnchor="middle" style={{ fill: 'rgb(var(--text))', fontSize: rem >= 3_600_000 ? 40 : 48, fontWeight: 650, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }}>
            {formatCountdown(rem)}
          </text>
          <rect x={120 - pillW / 2} y="144" width={pillW} height="28" rx="14" style={{ fill: state.deep ? 'rgb(var(--accent) / 0.16)' : 'rgb(var(--surface-2))' }} />
          <text x="120" y="163" textAnchor="middle" style={{ fill: state.deep ? 'rgb(var(--accent-ink))' : 'rgb(var(--text) / 0.9)', fontSize: 14.5, fontWeight: 500 }}>
            {state.status === 'paused' ? 'Paused' : label}
          </text>
        </svg>
      </div>
      {blocking && (
        <p className="-mt-1 mb-2 flex items-center justify-center gap-1.5 px-6 text-[11px] text-accent-ink" role="status">
          {locked ? <Lock size={11} /> : <ShieldCheck size={11} />} {settings.focus.blocklist.length} distracting sites blocked{locked ? ' · strict' : ''}
        </p>
      )}

      <div className="flex shrink-0 items-center justify-center gap-3 px-6 pb-[18px]">
        <button type="button" onClick={primary.onClick} disabled={locked} className="btn-primary h-[38px] w-full max-w-[252px] text-[0.98rem]">
          {primary.icon}
          {primary.label}
        </button>
        {state.deep && !locked ? (
          <button type="button" onClick={endDeep} className="btn-ghost h-[38px] w-10 px-0" aria-label="End deep work session" title="End session (not recorded)">
            <Square size={15} />
          </button>
        ) : (
          <button type="button" onClick={resetTimer} disabled={locked} className="btn-ghost h-[38px] w-10 px-0" aria-label="Reset timer" title="Reset">
            <RotateCw size={17} />
          </button>
        )}
        <button type="button" onClick={() => setSettingsOpen(true)} className="btn-ghost h-[38px] w-10 px-0" aria-label="Timer settings" title="Timer settings">
          <Settings2 size={17} />
        </button>
      </div>
      <PomodoroSettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </WidgetCard>
  );
}
