import type { ProblemStatus } from '../../types';
import { setKey } from '../../storage/store';
import { addProblem, deleteProblem, markRevised, type ProblemInput, setProblemStatus, updateProblem } from '../../lib/dsa';
import { toDateKey } from '../../lib/date';

const today = () => toDateKey(new Date());

export const createProblem = (input: ProblemInput) => setKey('dsa', (s) => addProblem(s, input, today()).state);
export const editProblem = (id: string, input: ProblemInput) => setKey('dsa', (s) => updateProblem(s, id, input, today()));
export const setStatus = (id: string, status: ProblemStatus) => setKey('dsa', (s) => setProblemStatus(s, id, status, today()));
export const revised = (id: string) => setKey('dsa', (s) => markRevised(s, id, today()));
export const removeProblem = (id: string) => setKey('dsa', (s) => deleteProblem(s, id));
export const setGoals = (dailyGoal: number, weeklyGoal: number) => setKey('dsa', (s) => ({ ...s, dailyGoal, weeklyGoal }));
