import type { ProblemStatus } from '../../types';
import { setKey } from '../../storage/store';
import { addProblem, deleteProblem, markRevised, type ProblemInput, setProblemStatus, updateProblem } from '../../lib/dsa';
import { toDateKey } from '../../lib/date';
import { importSheet, type SheetItem } from '../../lib/striver';

const today = () => toDateKey(new Date());

export const createProblem = (input: ProblemInput) => setKey('dsa', (s) => addProblem(s, input, today()).state);
export const editProblem = (id: string, input: ProblemInput) => setKey('dsa', (s) => updateProblem(s, id, input, today()));
export const setStatus = (id: string, status: ProblemStatus) => setKey('dsa', (s) => setProblemStatus(s, id, status, today()));
export const revised = (id: string) => setKey('dsa', (s) => markRevised(s, id, today()));
export const removeProblem = (id: string) => setKey('dsa', (s) => deleteProblem(s, id));
export const setGoals = (dailyGoal: number, weeklyGoal: number) => setKey('dsa', (s) => ({ ...s, dailyGoal, weeklyGoal }));

export function importStriverSheet(items: SheetItem[], steps: string[]): { added: number; skipped: number } {
  let result = { added: 0, skipped: 0 };
  setKey('dsa', (s) => {
    const r = importSheet(s, items, steps);
    result = { added: r.added, skipped: r.skipped };
    return r.state;
  });
  return result;
}
