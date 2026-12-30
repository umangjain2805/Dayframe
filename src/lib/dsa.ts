/** DSA tracker: pure helpers for problems, revisions (spaced repetition), goals and topics. */
import type { DateKey, Difficulty, DsaState, Problem, ProblemStatus } from '../types';
import { addDays, weekDates } from './date';
import { uid } from './id';

export const PLATFORMS = ['LeetCode', 'Codeforces', 'GeeksforGeeks', 'HackerRank', 'CodeChef', 'AtCoder', 'InterviewBit', 'Other'];

export const TOPICS = [
  'Arrays', 'Strings', 'Hashing', 'Two Pointers', 'Sliding Window', 'Binary Search', 'Sorting', 'Stack', 'Queue', 'Linked List',
  'Recursion', 'Backtracking', 'Trees', 'BST', 'Heap', 'Graphs', 'BFS/DFS', 'Shortest Path', 'Union Find', 'Tries',
  'Dynamic Programming', 'Greedy', 'Bit Manipulation', 'Math', 'Segment Tree', 'Intervals', 'Matrix',
];

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
export const STATUS_LABEL: Record<ProblemStatus, string> = { todo: 'To do', attempted: 'Attempted', solved: 'Solved', revisit: 'Revisit' };

/** Days until the next revision after the n-th review (0 = first solve). */
export const REVISION_INTERVALS = [3, 7, 21, 60];

/** Log entries for revisions carry this prefix; plain ids are first solves. */
export const REVISION_PREFIX = 'r:';

export interface ProblemInput {
  title: string;
  url: string;
  platform: string;
  difficulty: Difficulty;
  topics: string[];
  status: ProblemStatus;
  notes: string;
  solutionUrl: string;
}

function log(state: DsaState, date: DateKey, entry: string): DsaState['log'] {
  const day = state.log[date] ?? [];
  if (day.includes(entry)) return state.log;
  return { ...state.log, [date]: [...day, entry] };
}

function unlog(state: DsaState, entry: string): DsaState['log'] {
  const next: DsaState['log'] = {};
  for (const [d, ids] of Object.entries(state.log)) {
    const rest = ids.filter((x) => x !== entry);
    if (rest.length) next[d] = rest;
  }
  return next;
}

/** Applies a status change, recording first solves in the activity log. */
function withStatus(state: DsaState, p: Problem, status: ProblemStatus, today: DateKey): { problem: Problem; log: DsaState['log'] } {
  const wasSolved = p.solvedDate !== null;
  if ((status === 'solved' || status === 'revisit') && !wasSolved) {
    return {
      problem: { ...p, status, solvedDate: today, reviewOn: status === 'revisit' ? today : addDays(today, REVISION_INTERVALS[0]), reviewCount: 0 },
      log: log(state, today, p.id),
    };
  }
  if ((status === 'todo' || status === 'attempted') && wasSolved) {
    // Un-solving removes the first-solve entry (it was probably a mistake).
    return { problem: { ...p, status, solvedDate: null, reviewOn: null, reviewCount: 0 }, log: unlog(state, p.id) };
  }
  return { problem: { ...p, status, reviewOn: status === 'revisit' ? today : p.reviewOn }, log: state.log };
}

export function addProblem(state: DsaState, input: ProblemInput, today: DateKey, now = Date.now()): { state: DsaState; problem: Problem } {
  const base: Problem = {
    id: uid('p'),
    title: input.title.trim(),
    url: input.url,
    platform: input.platform,
    difficulty: input.difficulty,
    topics: input.topics,
    status: 'todo',
    notes: input.notes,
    solutionUrl: input.solutionUrl,
    createdAt: now,
    solvedDate: null,
    reviewOn: null,
    reviewCount: 0,
  };
  const r = withStatus(state, base, input.status, today);
  return { state: { ...state, problems: [r.problem, ...state.problems], log: r.log }, problem: r.problem };
}

export function updateProblem(state: DsaState, id: string, input: ProblemInput, today: DateKey): DsaState {
  const p = state.problems.find((x) => x.id === id);
  if (!p) return state;
  const edited: Problem = { ...p, ...input, title: input.title.trim() };
  const r = input.status !== p.status ? withStatus(state, { ...edited, status: p.status }, input.status, today) : { problem: edited, log: state.log };
  return { ...state, problems: state.problems.map((x) => (x.id === id ? r.problem : x)), log: r.log };
}

export function setProblemStatus(state: DsaState, id: string, status: ProblemStatus, today: DateKey): DsaState {
  const p = state.problems.find((x) => x.id === id);
  if (!p || p.status === status) return state;
  const r = withStatus(state, p, status, today);
  return { ...state, problems: state.problems.map((x) => (x.id === id ? r.problem : x)), log: r.log };
}

/** Marks a revision done and schedules the next one (none after the last interval). */
export function markRevised(state: DsaState, id: string, today: DateKey): DsaState {
  const p = state.problems.find((x) => x.id === id);
  if (!p || p.solvedDate === null) return state;
  const count = p.reviewCount + 1;
  const interval = REVISION_INTERVALS[count];
  const problem: Problem = { ...p, status: 'solved', reviewCount: count, reviewOn: interval ? addDays(today, interval) : null };
  return { ...state, problems: state.problems.map((x) => (x.id === id ? problem : x)), log: log(state, today, `${REVISION_PREFIX}${id}`) };
}

export function deleteProblem(state: DsaState, id: string): DsaState {
  return { ...state, problems: state.problems.filter((p) => p.id !== id) };
}

export function dueRevisions(problems: Problem[], today: DateKey): Problem[] {
  return problems.filter((p) => p.reviewOn !== null && p.reviewOn <= today).sort((a, b) => (a.reviewOn ?? '').localeCompare(b.reviewOn ?? ''));
}

export function solvedOn(state: DsaState, date: DateKey): number {
  return (state.log[date] ?? []).filter((x) => !x.startsWith(REVISION_PREFIX)).length;
}

export function activityOn(state: DsaState, date: DateKey): number {
  return state.log[date]?.length ?? 0;
}

export function solvedInWeek(state: DsaState, today: DateKey, weekOffset = 0): number {
  return weekDates(today, weekOffset).reduce((a, d) => a + solvedOn(state, d), 0);
}

export interface TopicProgress {
  topic: string;
  solved: number;
  total: number;
}

export function topicProgress(problems: Problem[]): TopicProgress[] {
  const map = new Map<string, TopicProgress>();
  for (const p of problems)
    for (const t of p.topics.length ? p.topics : ['Untagged']) {
      const e = map.get(t) ?? { topic: t, solved: 0, total: 0 };
      e.total++;
      if (p.solvedDate) e.solved++;
      map.set(t, e);
    }
  return [...map.values()].sort((a, b) => b.total - a.total || a.topic.localeCompare(b.topic));
}

export function difficultyCounts(problems: Problem[]): Record<Difficulty, { solved: number; total: number }> {
  const out: Record<Difficulty, { solved: number; total: number }> = { easy: { solved: 0, total: 0 }, medium: { solved: 0, total: 0 }, hard: { solved: 0, total: 0 } };
  for (const p of problems) {
    out[p.difficulty].total++;
    if (p.solvedDate) out[p.difficulty].solved++;
  }
  return out;
}

export function totalSolved(problems: Problem[]): number {
  return problems.filter((p) => p.solvedDate).length;
}
