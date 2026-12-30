import type { Layout, WidgetId } from '../types';

export const ALL_WIDGETS: WidgetId[] = ['tasks', 'pomodoro', 'habits', 'agenda', 'notes', 'links', 'analytics', 'wellbeing'];

export const WIDGET_LABELS: Record<WidgetId, string> = {
  tasks: "Today's tasks",
  pomodoro: 'Pomodoro',
  habits: 'Weekly habit tracker',
  agenda: "Today's agenda",
  notes: 'Quick notes',
  links: 'Quick links',
  analytics: 'Weekly productivity',
  wellbeing: 'Digital wellbeing',
};

/** 3 columns on top, 3 on the bottom (the wellbeing column is compact). */
export const DEFAULT_LAYOUT: Layout = [
  [['tasks'], ['pomodoro', 'habits'], ['agenda', 'notes']],
  [['links'], ['analytics'], ['wellbeing']],
];

/** Relative column widths per row, by column index. */
export const COLUMN_WEIGHTS: number[][] = [
  [1.22, 1, 0.89],
  [1.2, 1, 0.66],
];

/** Relative heights of widgets sharing a column. */
export const WIDGET_WEIGHTS: Record<WidgetId, number> = {
  tasks: 1,
  pomodoro: 1.55,
  habits: 1,
  agenda: 1.05,
  notes: 1,
  links: 1,
  analytics: 1,
  wellbeing: 1,
};

export const ROW_WEIGHTS = [2.55, 1];

export function cloneLayout(l: Layout): Layout {
  return l.map((row) => row.map((col) => [...col]));
}

/** Ensures a layout has the expected shape and contains every widget exactly once. */
export function normalizeLayout(input: unknown): Layout {
  if (!Array.isArray(input)) return cloneLayout(DEFAULT_LAYOUT);
  const seen = new Set<WidgetId>();
  const layout: Layout = DEFAULT_LAYOUT.map((defRow, r) =>
    defRow.map((_, c) => {
      const col = Array.isArray(input[r]) && Array.isArray(input[r][c]) ? (input[r][c] as unknown[]) : [];
      return col.filter((w): w is WidgetId => {
        if (!ALL_WIDGETS.includes(w as WidgetId) || seen.has(w as WidgetId)) return false;
        seen.add(w as WidgetId);
        return true;
      });
    }),
  );
  // Put any missing widget back in its default column.
  DEFAULT_LAYOUT.forEach((row, r) =>
    row.forEach((col, c) =>
      col.forEach((w) => {
        if (!seen.has(w)) {
          layout[r][c].push(w);
          seen.add(w);
        }
      }),
    ),
  );
  return layout;
}

export function findWidget(layout: Layout, id: WidgetId): { row: number; col: number; index: number } | null {
  for (let r = 0; r < layout.length; r++)
    for (let c = 0; c < layout[r].length; c++) {
      const i = layout[r][c].indexOf(id);
      if (i !== -1) return { row: r, col: c, index: i };
    }
  return null;
}

/** Moves a widget into (row, col) at `index` (appends when index is omitted). */
export function moveWidget(layout: Layout, id: WidgetId, row: number, col: number, index?: number): Layout {
  const from = findWidget(layout, id);
  if (!from || !layout[row]?.[col]) return layout;
  const next = cloneLayout(layout);
  next[from.row][from.col].splice(from.index, 1);
  const target = next[row][col];
  let at = index ?? target.length;
  if (from.row === row && from.col === col && index !== undefined && from.index < index) at -= 1;
  target.splice(Math.max(0, Math.min(at, target.length)), 0, id);
  return next;
}

/** Places `id` at the position of `targetId` (drag-and-drop onto another widget). */
export function moveWidgetTo(layout: Layout, id: WidgetId, targetId: WidgetId): Layout {
  if (id === targetId) return layout;
  const from = findWidget(layout, id);
  const to = findWidget(layout, targetId);
  if (!from || !to) return layout;
  const sameCol = from.row === to.row && from.col === to.col;
  // Dropping onto a later sibling in the same column places it after that sibling.
  const index = sameCol && from.index < to.index ? to.index + 1 : to.index;
  return moveWidget(layout, id, to.row, to.col, index);
}

/** Keyboard movement: up/down within a column, left/right across the column sequence. */
export function nudgeWidget(layout: Layout, id: WidgetId, dir: 'up' | 'down' | 'left' | 'right'): Layout {
  const pos = findWidget(layout, id);
  if (!pos) return layout;
  if (dir === 'up' || dir === 'down') {
    const col = layout[pos.row][pos.col];
    const to = pos.index + (dir === 'up' ? -1 : 1);
    if (to < 0 || to >= col.length) return layout;
    const next = cloneLayout(layout);
    const c = next[pos.row][pos.col];
    [c[pos.index], c[to]] = [c[to], c[pos.index]];
    return next;
  }
  const flat: Array<[number, number]> = [];
  layout.forEach((row, r) => row.forEach((_, c) => flat.push([r, c])));
  const i = flat.findIndex(([r, c]) => r === pos.row && c === pos.col);
  const target = flat[i + (dir === 'left' ? -1 : 1)];
  if (!target) return layout;
  return moveWidget(layout, id, target[0], target[1]);
}
