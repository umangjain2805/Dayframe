/**
 * Legacy (v1) rows/columns layout. Dayframe V2 uses the grid in lib/grid.ts; this module
 * only normalizes the old shape so it can be migrated (and kept for downgrades).
 */
import type { Layout, WidgetId } from '../types';

export const LEGACY_WIDGETS: WidgetId[] = ['tasks', 'pomodoro', 'habits', 'agenda', 'notes', 'links', 'analytics', 'wellbeing'];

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
export const WIDGET_WEIGHTS: Partial<Record<WidgetId, number>> = {
  tasks: 1,
  pomodoro: 1.55,
  habits: 1,
  agenda: 1.05,
  notes: 1,
  links: 1,
  analytics: 1,
  wellbeing: 1,
};

export function cloneLayout(l: Layout): Layout {
  return l.map((row) => row.map((col) => [...col]));
}

/** Ensures a layout has the expected shape and contains every legacy widget exactly once. */
export function normalizeLayout(input: unknown): Layout {
  if (!Array.isArray(input)) return cloneLayout(DEFAULT_LAYOUT);
  const seen = new Set<WidgetId>();
  const layout: Layout = DEFAULT_LAYOUT.map((defRow, r) =>
    defRow.map((_, c) => {
      const col = Array.isArray(input[r]) && Array.isArray(input[r][c]) ? (input[r][c] as unknown[]) : [];
      return col.filter((w): w is WidgetId => {
        if (!LEGACY_WIDGETS.includes(w as WidgetId) || seen.has(w as WidgetId)) return false;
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

export function isDefaultLayout(l: Layout): boolean {
  return JSON.stringify(l) === JSON.stringify(DEFAULT_LAYOUT);
}
