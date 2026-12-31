import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Habit, HabitIcon } from '../../types';
import { Modal, ConfirmDialog } from '../../components/ui/Modal';
import { Field, Switch } from '../../components/ui/controls';
import { getState, setKey, useStore } from '../../storage/store';
import { setUI, useUI } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { addDays, diffDays, formatShortDate, startOfWeek, toDateKey } from '../../lib/date';
import { completionRate, currentStreak, isDone, longestStreak, totalCompletions } from '../../lib/habits';
import { uid } from '../../lib/id';
import { isMandatoryHabitLocked } from '../../lib/unlock';
import { HABIT_ICONS } from './icons';

const WEEKS = 16;

/** Create / edit a habit and browse its history. */
export function HabitDialog() {
  const habitId = useUI((s) => s.habitId);
  const habits = useStore('habits');
  const settings = useStore('settings');
  const { today } = useClock();
  const habit = habitId && habitId !== 'new' ? habits.find((h) => h.id === habitId) : undefined;
  const isNew = habitId === 'new';
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<HabitIcon>('code');
  const [mandatory, setMandatory] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    setName(habit?.name ?? '');
    setIcon(habit?.icon ?? 'code');
    setMandatory(habit?.mandatory === true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [habitId]);

  const close = () => setUI({ habitId: null });
  const open = isNew || !!habit;
  const locked = !!habit && isMandatoryHabitLocked(habit, settings, today);
  const isLockedNow = (h: Habit) => isMandatoryHabitLocked(h, getState().settings, toDateKey(new Date()));

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (habit) {
      setKey('habits', (hs) => hs.map((h) => (
        h.id === habit.id ? { ...h, name: trimmed, icon, mandatory: mandatory || isLockedNow(h) } : h
      )));
    } else {
      setKey('habits', (hs) => [
        ...hs,
        { id: uid('h'), name: trimmed, icon, mandatory, createdAt: Date.now(), order: hs.reduce((m, h) => Math.max(m, h.order), -1) + 1, completions: {} },
      ]);
    }
    close();
  };

  return (
    <>
      <Modal
        open={open}
        onClose={close}
        title={isNew ? 'New habit' : 'Edit habit'}
        width="max-w-xl"
        footer={
          <>
            {habit && (
              <button type="button" className="btn-danger mr-auto" disabled={locked} onClick={() => setConfirm(true)}>
                <Trash2 size={16} /> Delete
              </button>
            )}
            <button type="button" className="btn-ghost" onClick={close}>
              Cancel
            </button>
            <button type="submit" form="habit-form" className="btn-primary" disabled={!name.trim()}>
              Save
            </button>
          </>
        }
      >
        <form id="habit-form" onSubmit={save} className="space-y-4">
          <Field label="Name">
            <input className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Meditate" />
          </Field>
          <Switch
            label="Mandatory to unlock"
            description={locked ? 'Complete this habit today to change this setting in strict mode.' : 'Require a daily check-in when Task-to-Unlock is on.'}
            checked={mandatory || locked}
            disabled={locked}
            onChange={setMandatory}
          />
          <div>
            <span className="label">Icon</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Habit icon">
              {(Object.keys(HABIT_ICONS) as HabitIcon[]).map((k) => {
                const Icon = HABIT_ICONS[k];
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={icon === k}
                    aria-label={k}
                    onClick={() => setIcon(k)}
                    className={`flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${
                      icon === k ? 'border-accent bg-accent/15 text-accent-ink' : 'border-line text-muted hover:text-ink'
                    }`}
                  >
                    <Icon size={18} />
                  </button>
                );
              })}
            </div>
          </div>
        </form>
        {habit && <HabitHistory habit={habit} today={today} />}
      </Modal>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete habit?"
        message={`"${habit?.name}" and its entire history will be removed. This can't be undone.`}
        confirmLabel="Delete habit"
        danger
        onConfirm={() => {
          if (habit) setKey('habits', (hs) => hs.filter((h) => h.id !== habit.id || isLockedNow(h)));
          close();
        }}
      />
    </>
  );
}

function HabitHistory({ habit, today }: { habit: Habit; today: string }) {
  const grid = useMemo(() => {
    const first = addDays(startOfWeek(today), -(WEEKS - 1) * 7);
    return Array.from({ length: WEEKS }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(first, w * 7 + d)));
  }, [today]);
  const last30 = useMemo(() => Array.from({ length: 30 }, (_, i) => addDays(today, -i)), [today]);
  const rate = completionRate([habit], last30, today);
  const created = toDateKey(new Date(habit.createdAt));

  const stats = [
    { label: 'Current streak', value: `${currentStreak(habit, today)}d` },
    { label: 'Longest streak', value: `${longestStreak(habit)}d` },
    { label: 'Last 30 days', value: rate === null ? '—' : `${Math.round(rate * 100)}%` },
    { label: 'Total check-ins', value: String(totalCompletions(habit)) },
  ];

  return (
    <div className="mt-6 border-t border-line pt-5">
      <div className="grid grid-cols-4 gap-2">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-elev/60 px-3 py-2.5">
            <div className="text-lg font-semibold tabular-nums">{s.value}</div>
            <div className="text-[11px] text-muted">{s.label}</div>
          </div>
        ))}
      </div>
      <p className="mb-2 mt-5 text-xs font-medium uppercase tracking-wide text-muted">Last {WEEKS} weeks</p>
      <div className="flex gap-[3px]" role="img" aria-label={`Check-in history for ${habit.name}`}>
        {grid.map((week, wi) => (
          <div key={wi} className="flex flex-col gap-[3px]">
            {week.map((d) => {
              const future = diffDays(today, d) > 0;
              const done = isDone(habit, d);
              return (
                <span
                  key={d}
                  title={`${formatShortDate(d)}${done ? ' ✓' : ''}`}
                  className={`h-[18px] w-[18px] rounded-[4px] ${
                    future ? 'bg-transparent' : done ? 'bg-accent' : diffDays(created, d) < 0 ? 'bg-elev/40' : 'bg-elev'
                  } ${d === today ? 'ring-1 ring-ink/40' : ''}`}
                />
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-faint">Tip: click a past day in the weekly grid (choose “Last week” etc.) to fix missed check-ins.</p>
    </div>
  );
}
