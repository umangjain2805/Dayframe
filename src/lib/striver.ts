/** Striver's A2Z DSA sheet: maps the bundled sheet data to tracker problems. */
import type { Difficulty, DsaState, Problem } from '../types';
import { uid } from './id';

export interface SheetItem {
  step: string;
  group: string;
  title: string;
  slug: string;
  leetcode: string | null;
  level: string | null;
  tags: (string | null)[];
}

export const SHEET_URL = 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet';

/** Sheet step -> tracker topic (see TOPICS in lib/dsa). */
const STEP_TOPIC: Record<string, string> = {
  'Beginner Problems': 'Math',
  Sorting: 'Sorting',
  Arrays: 'Arrays',
  Hashing: 'Hashing',
  'Binary Search': 'Binary Search',
  'Strings (Basic and Medium)': 'Strings',
  Recursion: 'Recursion',
  'Linked-List': 'Linked List',
  'Bit Manipulation': 'Bit Manipulation',
  'Greedy Algorithms': 'Greedy',
  'Sliding Window / 2 Pointer': 'Sliding Window',
  'Stack / Queues': 'Stack',
  'Binary Trees': 'Trees',
  'Binary Search Trees': 'BST',
  Heaps: 'Heap',
  Graphs: 'Graphs',
  'Dynamic Programming': 'Dynamic Programming',
  Tries: 'Tries',
  'Strings (Advanced Algo)': 'Strings',
  Maths: 'Math',
};

export function sheetDifficulty(item: SheetItem): Difficulty {
  const g = item.group.toLowerCase();
  if (g.includes('(hard)')) return 'hard';
  if (g.includes('(medium)')) return 'medium';
  if (g.includes('(easy)')) return 'easy';
  return item.level === 'pro' ? 'hard' : item.level === 'core' ? 'medium' : 'easy';
}

export function sheetSteps(items: SheetItem[]): { step: string; count: number }[] {
  const out: { step: string; count: number }[] = [];
  for (const i of items) {
    const last = out[out.length - 1];
    if (last && last.step === i.step) last.count++;
    else out.push({ step: i.step, count: 1 });
  }
  return out;
}

/** Adds the selected steps as "To do" problems, skipping ones already tracked (same link or title). */
export function importSheet(state: DsaState, items: SheetItem[], steps: string[], now = Date.now()): { state: DsaState; added: number; skipped: number } {
  const known = new Set(state.problems.flatMap((p) => [p.url, p.title.trim().toLowerCase()].filter(Boolean)));
  const created: Problem[] = [];
  let skipped = 0;
  items.forEach((item, i) => {
    if (!steps.includes(item.step)) return;
    const url = item.leetcode ?? SHEET_URL;
    const titleKey = item.title.trim().toLowerCase();
    if ((item.leetcode && known.has(item.leetcode)) || known.has(titleKey)) {
      skipped++;
      return;
    }
    known.add(titleKey);
    if (item.leetcode) known.add(item.leetcode);
    const topics = [...new Set([STEP_TOPIC[item.step], ...item.tags.filter((t): t is string => !!t)].filter((t): t is string => !!t))].slice(0, 3);
    created.push({
      id: uid('p'),
      title: item.title,
      url,
      platform: item.leetcode ? 'LeetCode' : 'Other',
      difficulty: sheetDifficulty(item),
      topics,
      status: 'todo',
      notes: `Striver A2Z · ${item.step}${item.group ? ` › ${item.group}` : ''}`,
      solutionUrl: '',
      // Keep the sheet order when the list is sorted by newest first.
      createdAt: now - i,
      solvedDate: null,
      reviewOn: null,
      reviewCount: 0,
    });
  });
  return { state: { ...state, problems: [...created, ...state.problems] }, added: created.length, skipped };
}
