/**
 * Generic strict-mode guard. A StrictBox holds a value plus a strict flag. With strict mode
 * on, a change that tightens restrictions applies immediately, while anything that relaxes
 * them is deferred to the next local day. Each protected setting supplies `tighten`, which
 * merges the current and desired values into the strictest combination of the two.
 */
import type { DateKey, StrictBox } from '../types';
import { addDays } from './date';

export function boxOf<T>(value: T, strict = false): StrictBox<T> {
  return { value, strict, pending: null };
}

export interface Effective<T> {
  value: T;
  strict: boolean;
}

/** The value in force on `today` (a deferred change applies once its date arrives). */
export function effectiveBox<T>(box: StrictBox<T>, today: DateKey): Effective<T> {
  if (box.pending && box.pending.effectiveDate <= today) return { value: box.pending.value, strict: box.pending.strict };
  return { value: box.value, strict: box.strict };
}

/** Folds a due pending change into the box. */
export function settleBox<T>(box: StrictBox<T>, today: DateKey): StrictBox<T> {
  if (!box.pending || box.pending.effectiveDate > today) return box;
  return { ...effectiveBox(box, today), pending: null };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Applies a change. `desired` is what the user ultimately wants; with strict mode in force
 * only its tightening part applies now and the rest becomes a pending change for tomorrow.
 */
export function changeBox<T>(
  box: StrictBox<T>,
  desired: Partial<Effective<T>>,
  today: DateKey,
  tighten: (current: T, desired: T) => T,
): { box: StrictBox<T>; deferred: boolean } {
  const base = effectiveBox(box, today);
  const pendingDue = !!box.pending && box.pending.effectiveDate > today;
  const prior: Effective<T> = pendingDue && box.pending ? { value: box.pending.value, strict: box.pending.strict } : base;
  const want: Effective<T> = { value: desired.value ?? prior.value, strict: desired.strict ?? prior.strict };

  if (!base.strict) return { box: { ...want, pending: null }, deferred: false };

  const now: Effective<T> = { value: tighten(base.value, want.value), strict: true };
  const settled = same(now.value, want.value) && now.strict === want.strict;
  const next: StrictBox<T> = { ...now, pending: settled ? null : { ...want, effectiveDate: addDays(today, 1) } };
  return { box: next, deferred: !settled && !same(next.pending, box.pending) };
}

/** Wholesale replacement (reset, import) follows the same rules, so it can't bypass strict mode. */
export function protectBox<T>(current: StrictBox<T>, incoming: StrictBox<T>, today: DateKey, tighten: (c: T, d: T) => T): StrictBox<T> {
  if (!effectiveBox(current, today).strict) return incoming;
  return changeBox(current, effectiveBox(incoming, today), today, tighten).box;
}
