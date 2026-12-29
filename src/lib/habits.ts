import type { DateKey, Habit } from '../types';
import { addDays, diffDays, toDateKey } from './date';

export function isDone(habit: Habit, date: DateKey): boolean {
  return habit.completions[date] === true;
}

export function toggleHabit(habit: Habit, date: DateKey): Habit {
  const completions = { ...habit.completions };
  if (completions[date]) delete completions[date];
  else completions[date] = true;
  return { ...habit, completions };
}

/** Consecutive completed days ending today (or yesterday if today isn't done yet). */
export function currentStreak(habit: Habit, today: DateKey): number {
  let day = isDone(habit, today) ? today : addDays(today, -1);
  let count = 0;
  while (isDone(habit, day)) {
    count++;
    day = addDays(day, -1);
  }
  return count;
}

export function longestStreak(habit: Habit): number {
  const days = Object.keys(habit.completions).sort();
  let best = 0;
  let run = 0;
  let prev: DateKey | null = null;
  for (const d of days) {
    run = prev && diffDays(prev, d) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/** Days within `dates` on which the habit could be done (exists, not in the future). */
function eligibleDates(habit: Habit, dates: DateKey[], today: DateKey): DateKey[] {
  const created = toDateKey(new Date(habit.createdAt));
  return dates.filter((d) => diffDays(d, today) >= 0 && diffDays(created, d) >= 0);
}

/** Completion rate (0..1) across habits for the given dates; null if nothing was eligible. */
export function completionRate(habits: Habit[], dates: DateKey[], today: DateKey): number | null {
  let possible = 0;
  let done = 0;
  for (const h of habits) {
    for (const d of eligibleDates(h, dates, today)) {
      possible++;
      if (isDone(h, d)) done++;
    }
  }
  return possible === 0 ? null : done / possible;
}

export function totalCompletions(habit: Habit): number {
  return Object.keys(habit.completions).length;
}
