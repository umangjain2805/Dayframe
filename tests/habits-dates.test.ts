import { describe, expect, it } from 'vitest';
import type { Habit } from '../src/types';
import { addDays, diffDays, formatHeaderDate, formatTime, greetingFor, startOfWeek, weekDates } from '../src/lib/date';
import { completionRate, currentStreak, longestStreak, toggleHabit } from '../src/lib/habits';

const TODAY = '2026-12-29';

function habit(days: string[], createdAt = new Date(2026, 0, 1).getTime()): Habit {
  return { id: 'h', name: 'Coding', icon: 'code', createdAt, order: 0, completions: Object.fromEntries(days.map((d) => [d, true as const])) };
}

describe('dates', () => {
  it('handles month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
    expect(diffDays('2026-12-25', '2027-01-01')).toBe(7);
  });

  it('weeks start on Monday', () => {
    expect(startOfWeek(TODAY)).toBe('2026-12-28');
    expect(startOfWeek('2027-01-03')).toBe('2026-12-28'); // Sunday
    expect(weekDates(TODAY)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
    expect(weekDates(TODAY, -1)[0]).toBe('2026-12-21');
  });

  it('formats times and the header date like the design', () => {
    expect(formatTime('21:41')).toBe('9:41 PM');
    expect(formatTime('00:05')).toBe('12:05 AM');
    expect(formatTime('12:00')).toBe('12:00 PM');
    expect(formatTime('07:30', true)).toBe('07:30');
    expect(formatHeaderDate(new Date(2026, 11, 29))).toBe('Tue 29 Dec');
  });

  it('greets by time of day', () => {
    expect(greetingFor(8)).toBe('Good morning');
    expect(greetingFor(13)).toBe('Good afternoon');
    expect(greetingFor(21)).toBe('Good evening');
    expect(greetingFor(23)).toBe('Good evening');
    expect(greetingFor(2)).toBe('Good night');
  });
});

describe('habits', () => {
  it('toggles completions', () => {
    const h = toggleHabit(habit([]), TODAY);
    expect(h.completions[TODAY]).toBe(true);
    expect(toggleHabit(h, TODAY).completions[TODAY]).toBeUndefined();
  });

  it('current streak counts back from today, or yesterday if today is not done yet', () => {
    expect(currentStreak(habit(['2026-12-27', '2026-12-28', TODAY]), TODAY)).toBe(3);
    expect(currentStreak(habit(['2026-12-27', '2026-12-28']), TODAY)).toBe(2);
    expect(currentStreak(habit(['2026-12-26']), TODAY)).toBe(0);
  });

  it('longest streak spans gaps and year boundaries', () => {
    expect(longestStreak(habit(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-05']))).toBe(3);
    expect(longestStreak(habit([]))).toBe(0);
  });

  it('completion rate ignores future days and days before the habit existed', () => {
    const created = new Date(2026, 11, 29).getTime(); // created today (Tuesday)
    const h = habit([TODAY], created);
    // Week Mon..Sun: only Tuesday is eligible (Mon before creation, Wed+ future).
    expect(completionRate([h], weekDates(TODAY), TODAY)).toBe(1);
    expect(completionRate([], weekDates(TODAY), TODAY)).toBeNull();
  });
});
