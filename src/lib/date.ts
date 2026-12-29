import type { DateKey } from '../types';

const pad = (n: number) => String(n).padStart(2, '0');

export function toDateKey(d: Date): DateKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDateKey(key: DateKey): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function isDateKey(v: unknown): v is DateKey {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(parseDateKey(v).getTime());
}

export function isTimeString(v: unknown): v is string {
  return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

export function addDays(key: DateKey, n: number): DateKey {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + n);
  return toDateKey(d);
}

/** Whole days from a to b (b - a). */
export function diffDays(a: DateKey, b: DateKey): number {
  const ms = parseDateKey(b).getTime() - parseDateKey(a).getTime();
  return Math.round(ms / 86_400_000);
}

/** Monday of the week containing `key`. */
export function startOfWeek(key: DateKey): DateKey {
  const d = parseDateKey(key);
  const offset = (d.getDay() + 6) % 7;
  return addDays(key, -offset);
}

/** Seven date keys (Mon..Sun) for the week containing `key`, shifted by `weekOffset` weeks. */
export function weekDates(key: DateKey, weekOffset = 0): DateKey[] {
  const monday = addDays(startOfWeek(key), weekOffset * 7);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function weekdayShort(key: DateKey): string {
  return parseDateKey(key).toLocaleDateString('en-GB', { weekday: 'short' });
}

/** "Tue 29 Dec" */
export function formatHeaderDate(d: Date): string {
  const wd = d.toLocaleDateString('en-GB', { weekday: 'short' });
  const mo = d.toLocaleDateString('en-GB', { month: 'short' });
  return `${wd} ${d.getDate()} ${mo}`;
}

/** "Tue, 29 Dec" */
export function formatShortDate(key: DateKey): string {
  const d = parseDateKey(key);
  return `${d.toLocaleDateString('en-GB', { weekday: 'short' })}, ${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'short' })}`;
}

/** "10:00 PM" (or "22:00" in 24h mode) from "HH:mm". */
export function formatTime(hhmm: string, h24 = false): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (h24) return `${pad(h)}:${pad(m)}`;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(m)} ${suffix}`;
}

export function formatClock(d: Date, h24 = false): string {
  return formatTime(`${pad(d.getHours())}:${pad(d.getMinutes())}`, h24);
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function nowMinutes(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

export function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17) return 'Good evening';
  return 'Good night';
}

export function subtitleFor(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Set your intentions and make today count.';
  if (hour >= 12 && hour < 17) return 'Keep the momentum going, one task at a time.';
  if (hour >= 17) return 'Stay focused, make progress, and end the day stronger.';
  return 'Wrap up, reflect, and rest well for tomorrow.';
}
