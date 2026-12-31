import { useMemo, useState } from 'react';
import { ChevronDown, Flame, KeyRound, Plus, Sprout } from 'lucide-react';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { Checkbox } from '../../components/ui/controls';
import { Menu } from '../../components/ui/Menu';
import { setKey, useStore } from '../../storage/store';
import { setUI } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { diffDays, formatShortDate, parseDateKey, toDateKey, weekDates } from '../../lib/date';
import { currentStreak, isDone, toggleHabit } from '../../lib/habits';
import { HABIT_ICONS } from './icons';

const WEEK_LABELS = ['This week', 'Last week', '2 weeks ago', '3 weeks ago'];
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function HabitsWidget() {
  const habits = useStore('habits');
  const { today } = useClock();
  const [offset, setOffset] = useState(0);
  const dates = useMemo(() => weekDates(today, -offset), [today, offset]);
  const sorted = useMemo(() => [...habits].sort((a, b) => a.order - b.order), [habits]);

  const toggle = (id: string, date: string) => setKey('habits', (hs) => hs.map((h) => (h.id === id ? toggleHabit(h, date) : h)));

  return (
    <WidgetCard
      title="Weekly habit tracker"
      titleId="w-habits"
      headerClassName="pt-3.5"
      right={
        <>
          <Menu
            label="Choose week"
            items={WEEK_LABELS.map((label, i) => ({ key: label, label, active: i === offset, onSelect: () => setOffset(i) }))}
            trigger={({ open, toggle: t, id }) => (
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={id}
                onClick={t}
                className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[0.85rem] text-ink/90 hover:bg-elev"
              >
                {WEEK_LABELS[offset]}
                <ChevronDown size={15} className="text-muted" />
              </button>
            )}
          />
          <button type="button" className="icon-btn h-7 w-7" aria-label="Add habit" title="Add habit" onClick={() => setUI({ habitId: 'new' })}>
            <Plus size={16} />
          </button>
        </>
      }
    >
      {sorted.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 pb-5 text-center">
          <Sprout size={26} className="text-faint" />
          <p className="text-sm text-muted">Build a routine, one day at a time.</p>
          <button type="button" className="btn-ghost h-8 text-xs" onClick={() => setUI({ habitId: 'new' })}>
            <Plus size={14} /> Add your first habit
          </button>
        </div>
      ) : (
        <div className="scroll-area flex-1 px-6 pb-3 pt-1">
          <table className="w-full border-separate border-spacing-y-[6px] text-[0.95rem]">
            <caption className="sr-only">Habit completions for {WEEK_LABELS[offset].toLowerCase()}</caption>
            <thead>
              <tr>
                <th scope="col" className="sr-only">
                  Habit
                </th>
                {dates.map((d, i) => (
                  <th
                    key={d}
                    scope="col"
                    className={`w-[11%] text-center text-[0.8rem] font-normal ${d === today ? 'text-accent-ink font-medium' : 'text-ink/85'}`}
                    title={formatShortDate(d)}
                  >
                    {DAY_LABELS[i]}
                  </th>
                ))}
                <th scope="col" className="w-9 text-center" title="Current streak">
                  <Flame size={13} className="mx-auto text-faint" aria-label="Current streak" />
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((h) => {
                const Icon = HABIT_ICONS[h.icon];
                const created = toDateKey(new Date(h.createdAt));
                const streak = currentStreak(h, today);
                return (
                  <tr key={h.id}>
                    <th scope="row" className="pr-2 text-left font-normal">
                      <button
                        type="button"
                        onClick={() => setUI({ habitId: h.id })}
                        className="flex max-w-[130px] items-center gap-3 rounded-md text-ink hover:text-accent-ink"
                        title="View history & edit"
                      >
                        <Icon size={17} strokeWidth={1.8} className="shrink-0" />
                        <span className="truncate">{h.name}</span>
                        {h.mandatory && <KeyRound size={12} className="shrink-0 text-accent-ink" aria-label="Mandatory to unlock" />}
                      </button>
                    </th>
                    {dates.map((d) => {
                      const future = diffDays(today, d) > 0;
                      const beforeCreated = diffDays(created, d) < 0 && !isDone(h, d);
                      return (
                        <td key={d} className="text-center">
                          <Checkbox
                            size="sm"
                            checked={isDone(h, d)}
                            disabled={future}
                            className={beforeCreated ? 'opacity-50' : ''}
                            onChange={() => toggle(h.id, d)}
                            label={`${h.name} on ${parseDateKey(d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}`}
                          />
                        </td>
                      );
                    })}
                    <td className={`text-center text-xs tabular-nums ${streak > 0 ? 'text-accent-ink' : 'text-faint'}`} title={`${streak}-day streak`}>
                      {streak}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </WidgetCard>
  );
}
