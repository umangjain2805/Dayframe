import { useMemo, useState } from 'react';
import { CalendarClock, Lock, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import type { FocusSchedule, FocusSettings } from '../../types';
import { setKey, useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { DomainList, PageHeader, Panel, Progress, Stat } from '../../components/ui/kit';
import { Switch } from '../../components/ui/controls';
import { FOCUS_PRESETS, focusOn, MAX_FOCUS_MIN, MIN_FOCUS_MIN, nextScheduleStart, WEEKDAY_LETTERS, isFocusBlocking } from '../../lib/focus';
import { formatCountdown, isLocked } from '../../lib/pomodoro';
import { formatMinutes } from '../../lib/analytics';
import { addDays, formatShortDate, weekDates } from '../../lib/date';
import { uid } from '../../lib/id';
import { activityByDate } from '../../lib/activity';
import { streakFrom, activeDays } from '../../lib/streaks';
import { endDeep, startDeep } from '../pomodoro/actions';
import { useCountdown } from '../pomodoro/useCountdown';
import { SiteAccessBanner } from '../settings/SiteAccess';

function patchFocus(patch: Partial<FocusSettings>) {
  setKey('settings', (s) => ({ ...s, focus: { ...s.focus, ...patch } }));
}

export function FocusPage() {
  const settings = useStore('settings');
  const focus = settings.focus;
  const stats = useStore('stats');
  const all = useStore('dsa');
  const projects = useStore('projects');
  const learning = useStore('learning');
  const habits = useStore('habits');
  const { today } = useClock();
  const { state, rem } = useCountdown();
  const locked = isLocked(state);
  const blocking = isFocusBlocking(state, focus);
  const [custom, setCustom] = useState(String(focus.customMin));
  const [strict, setStrict] = useState(focus.defaultStrict);

  const todayFocus = focusOn(stats, today);
  const week = weekDates(today).reduce((a, d) => a + focusOn(stats, d).minutes, 0);
  const total = stats.focusSessions.reduce((a, s) => a + s.minutes, 0);
  const deepCount = stats.focusSessions.filter((s) => s.deep).length;
  const streak = useMemo(() => streakFrom(activeDays(activityByDate({ stats, dsa: all, projects, learning, habits }), 'focus'), today), [stats, all, projects, learning, habits, today]);
  const recent = useMemo(() => [...stats.focusSessions].sort((a, b) => b.completedAt - a.completedAt).slice(0, 12), [stats.focusSessions]);
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)).map((d) => ({ d, m: focusOn(stats, d).minutes }));
  const max14 = Math.max(30, ...last14.map((x) => x.m));

  const startCustom = () => {
    const n = Math.round(Number(custom));
    if (!Number.isFinite(n) || n < MIN_FOCUS_MIN || n > MAX_FOCUS_MIN) return;
    patchFocus({ customMin: n });
    startDeep(n, strict);
  };

  return (
    <>
      <PageHeader
        icon={<ShieldCheck size={26} />}
        title="Deep Work"
        subtitle="Focus sessions on the shared Pomodoro timer, with distracting sites blocked across every tab and window."
      />
      <SiteAccessBanner reason="show a personal blocking page and close distracting tabs that are already open" />
      <div className="grid gap-5 xl:grid-cols-[1.1fr_1fr]">
        <Panel title="Session">
          {state.deep && state.status !== 'idle' ? (
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <div className="text-5xl font-semibold tabular-nums tracking-tight">{formatCountdown(rem)}</div>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-accent-ink">
                  {locked ? <Lock size={14} /> : <ShieldCheck size={14} />} {locked ? 'Strict session: sites stay blocked until it ends' : 'Deep work in progress'}
                  {state.scheduleId && <span className="text-faint"> · scheduled</span>}
                </p>
              </div>
              {!locked && (
                <button type="button" className="btn-ghost" onClick={endDeep}>
                  End session early
                </button>
              )}
            </div>
          ) : (
            <>
              <p className="mb-3 text-sm text-muted">Start a session. Only completed sessions count towards your focus time.</p>
              <div className="flex flex-wrap gap-2">
                {FOCUS_PRESETS.map((m) => (
                  <button key={m} type="button" className="btn-primary" onClick={() => startDeep(m, strict)}>
                    {m} min
                  </button>
                ))}
                <span className="flex items-center gap-2">
                  <input className="input h-10 w-20 text-center" inputMode="numeric" aria-label="Custom minutes" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, '').slice(0, 3))} />
                  <button type="button" className="btn-ghost" onClick={startCustom}>
                    Start custom
                  </button>
                </span>
              </div>
              <div className="mt-4 divide-y divide-line rounded-xl border border-line px-4">
                <Switch label="Strict mode for this session" description="No pause, reset or early end, and no temporary unblocking." checked={strict} onChange={setStrict} />
                <Switch label="Strict by default" checked={focus.defaultStrict} onChange={(v) => { patchFocus({ defaultStrict: v }); setStrict(v); }} />
              </div>
            </>
          )}
          <div className="mt-4 rounded-xl border border-line px-4">
            <Switch
              label="Block sites during every Pomodoro focus"
              description="Integrates with the regular Pomodoro timer: plain focus phases block too while running."
              checked={focus.blockDuringPomodoro}
              onChange={(v) => patchFocus({ blockDuringPomodoro: v })}
            />
          </div>
          {blocking && <p className="mt-3 text-xs text-accent-ink" role="status">Blocking is active right now.</p>}
        </Panel>

        <Panel title="Progress">
          <div className="grid grid-cols-2 gap-3 2xl:grid-cols-4">
            <Stat label="Today" value={formatMinutes(todayFocus.minutes)} sub={`${todayFocus.sessions} sessions`} />
            <Stat label="This week" value={formatMinutes(week)} />
            <Stat label="All time" value={formatMinutes(total)} sub={`${deepCount} deep sessions`} />
            <Stat label="Focus streak" value={`${streak.current}d`} sub={`best ${streak.longest}d`} />
          </div>
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-muted">
              <span>Daily goal</span>
              <span className="tabular-nums">
                {todayFocus.minutes} / {focus.dailyGoalMin} min
              </span>
            </div>
            <Progress value={todayFocus.minutes} max={focus.dailyGoalMin || 1} label="Daily focus goal" />
            <label className="mt-2 flex items-center gap-2 text-xs text-muted">
              Goal (min/day)
              <input
                className="input h-8 w-20 text-center text-sm"
                inputMode="numeric"
                value={focus.dailyGoalMin}
                onChange={(e) => patchFocus({ dailyGoalMin: Math.min(960, Number(e.target.value.replace(/\D/g, '')) || 0) })}
                aria-label="Daily focus goal in minutes"
              />
            </label>
          </div>
          <ol className="mt-4 flex h-24 items-stretch gap-1" aria-label="Focus minutes, last 14 days">
            {last14.map(({ d, m }) => (
              <li key={d} className="flex flex-1 flex-col items-center gap-1" title={`${formatShortDate(d)}: ${formatMinutes(m)}`}>
                <span className="flex w-full flex-1 items-end">
                  <span className={`w-full rounded-t ${d === today ? 'bg-accent' : 'bg-accent/50'}`} style={{ height: m ? `${Math.max(6, (m / max14) * 100)}%` : '2px', opacity: m ? 1 : 0.3 }} />
                </span>
                <span className="text-[9px] text-faint">{formatShortDate(d).slice(0, 2)}</span>
              </li>
            ))}
          </ol>
        </Panel>

        <Panel title="Blocked during focus">
          <DomainList
            label="Focus blocklist"
            domains={focus.blocklist}
            onChange={(blocklist) => patchFocus({ blocklist })}
            canRemove={() => !locked}
            removeHint="Can't remove sites during a strict session"
          />
          <h3 className="mb-2 mt-5 text-sm font-medium">Always allowed</h3>
          <p className="mb-2 text-xs text-faint">Allowlisted sites stay reachable during focus even if a parent domain is blocked (e.g. allow music.youtube.com while blocking youtube.com). They never override Task-to-Unlock or time limits.</p>
          {locked ? (
            <p className="text-xs text-faint">The allowlist can't be changed during a strict session. ({focus.allowlist.join(', ') || 'empty'})</p>
          ) : (
            <DomainList label="Focus allowlist" domains={focus.allowlist} onChange={(allowlist) => patchFocus({ allowlist })} placeholder="music.youtube.com" />
          )}
        </Panel>

        <SchedulesPanel schedules={focus.schedules} locked={locked} />

        <Panel title="Recent sessions" className="xl:col-span-2">
          {recent.length === 0 ? (
            <p className="text-sm text-faint">No completed sessions yet.</p>
          ) : (
            <ul className="divide-y divide-line/70 text-sm">
              {recent.map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2">
                  <span>
                    {new Date(s.completedAt).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <span className="flex items-center gap-2 text-muted">
                    {s.deep && <span className="chip bg-accent/15 text-accent-ink">Deep</span>}
                    <span className="tabular-nums">{formatMinutes(s.minutes)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

function SchedulesPanel({ schedules, locked }: { schedules: FocusSchedule[]; locked: boolean }) {
  const [draft, setDraft] = useState<Omit<FocusSchedule, 'id'>>({ label: 'Morning deep work', days: [1, 2, 3, 4, 5], start: '09:00', durationMin: 90, strict: false, enabled: true });
  const next = nextScheduleStart(schedules, Date.now());
  const save = (list: FocusSchedule[]) => setKey('settings', (s) => ({ ...s, focus: { ...s.focus, schedules: list } }));
  const toggleDay = (days: number[], d: number) => (days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());

  return (
    <Panel title="Scheduled sessions" right={next ? <span className="text-xs text-muted">Next: {new Date(next).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span> : undefined}>
      <ul className="space-y-2">
        {schedules.length === 0 && <li className="text-sm text-faint">No schedules. Sessions start automatically at the set time, even with no Dayframe tab open.</li>}
        {schedules.map((s) => (
          <li key={s.id} className="panel flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
            <CalendarClock size={15} className="text-accent-ink" />
            <span className="min-w-0 flex-1 truncate">
              <b className="font-medium">{s.label || 'Focus'}</b> · {s.start} · {s.durationMin} min · {s.days.map((d) => WEEKDAY_LETTERS[d]).join(' ')}
              {s.strict && <span className="text-faint"> · strict</span>}
            </span>
            <label className="flex items-center gap-1 text-xs text-muted">
              <input type="checkbox" checked={s.enabled} onChange={(e) => save(schedules.map((x) => (x.id === s.id ? { ...x, enabled: e.target.checked } : x)))} className="accent-[rgb(var(--accent))]" />
              On
            </label>
            <button type="button" className="icon-btn h-7 w-7 hover:text-high" aria-label={`Delete schedule ${s.label}`} disabled={locked} onClick={() => save(schedules.filter((x) => x.id !== s.id))}>
              <Trash2 size={14} />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.days.length) return;
          save([...schedules, { ...draft, id: uid('s') }]);
        }}
      >
        <input className="input h-9 text-sm" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value.slice(0, 60) })} aria-label="Schedule name" />
        <input type="time" className="input h-9 w-[120px] text-sm" value={draft.start} onChange={(e) => e.target.value && setDraft({ ...draft, start: e.target.value })} aria-label="Start time" required />
        <label className="flex items-center gap-1 text-xs text-muted">
          <input className="input h-9 w-16 text-center text-sm" inputMode="numeric" value={draft.durationMin} onChange={(e) => setDraft({ ...draft, durationMin: Math.min(MAX_FOCUS_MIN, Number(e.target.value.replace(/\D/g, '')) || 0) })} aria-label="Duration in minutes" />
          min
        </label>
        <div className="flex flex-wrap items-center gap-1 sm:col-span-3" role="group" aria-label="Days">
          {WEEKDAY_LETTERS.map((l, d) => (
            <button
              key={d}
              type="button"
              aria-pressed={draft.days.includes(d)}
              className={`h-8 w-8 rounded-lg text-xs font-medium ${draft.days.includes(d) ? 'bg-accent text-accent-fg' : 'border border-line text-muted'}`}
              onClick={() => setDraft({ ...draft, days: toggleDay(draft.days, d) })}
            >
              {l}
            </button>
          ))}
          <label className="ml-3 flex items-center gap-1.5 text-xs text-muted">
            <input type="checkbox" checked={draft.strict} onChange={(e) => setDraft({ ...draft, strict: e.target.checked })} className="accent-[rgb(var(--accent))]" /> Strict
          </label>
          <button type="submit" className="btn-ghost ml-auto h-9 text-sm" disabled={draft.durationMin < MIN_FOCUS_MIN || !draft.days.length}>
            <Plus size={14} /> Add schedule
          </button>
        </div>
      </form>
    </Panel>
  );
}
