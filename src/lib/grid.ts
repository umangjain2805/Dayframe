/**
 * Dashboard grid engine. Widgets occupy rectangles on a 24-column grid measured in row
 * units. Every operation returns a layout without overlaps, compacted upwards, so widgets
 * can never collide or cover each other. Pure and DOM-free for unit testing.
 */
import type { GridItem, Layout, WidgetId } from '../types';
import { COLUMN_WEIGHTS, WIDGET_WEIGHTS } from './layout';

export const GRID_COLS = 24;
/** Rows the default layout is designed to fill on one screen. */
export const GRID_FIT_ROWS = 16;

export interface WidgetSpec {
  label: string;
  minW: number;
  minH: number;
  maxH: number;
  /** Default position. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export const WIDGET_SPECS: Record<WidgetId, WidgetSpec> = {
  tasks: { label: "Today's tasks", minW: 7, minH: 6, maxH: 30, x: 0, y: 0, w: 9, h: 11 },
  pomodoro: { label: 'Pomodoro & Deep Work', minW: 6, minH: 5, maxH: 16, x: 9, y: 0, w: 8, h: 6 },
  habits: { label: 'Weekly habit tracker', minW: 7, minH: 4, maxH: 16, x: 9, y: 6, w: 8, h: 5 },
  agenda: { label: "Today's agenda", minW: 5, minH: 4, maxH: 24, x: 17, y: 0, w: 7, h: 6 },
  notes: { label: 'Quick notes', minW: 5, minH: 3, maxH: 24, x: 17, y: 6, w: 7, h: 5 },
  links: { label: 'Quick links', minW: 5, minH: 3, maxH: 12, x: 0, y: 11, w: 10, h: 5 },
  analytics: { label: 'Weekly productivity', minW: 7, minH: 4, maxH: 14, x: 10, y: 11, w: 8, h: 5 },
  wellbeing: { label: 'Digital wellbeing', minW: 5, minH: 4, maxH: 12, x: 18, y: 11, w: 6, h: 5 },
  heatmap: { label: 'Activity heatmap', minW: 12, minH: 4, maxH: 10, x: 0, y: 16, w: 14, h: 5 },
  streaks: { label: 'Streaks', minW: 6, minH: 4, maxH: 12, x: 14, y: 16, w: 10, h: 5 },
  unlock: { label: 'Task-to-Unlock', minW: 6, minH: 4, maxH: 12, x: 0, y: 21, w: 8, h: 5 },
  screentime: { label: 'Screen time today', minW: 6, minH: 4, maxH: 14, x: 8, y: 21, w: 8, h: 5 },
  dsa: { label: 'DSA today', minW: 6, minH: 4, maxH: 14, x: 16, y: 21, w: 8, h: 5 },
  internships: { label: 'Internship pipeline', minW: 6, minH: 4, maxH: 14, x: 0, y: 26, w: 8, h: 5 },
  speaking: { label: 'Speak & Reflect', minW: 5, minH: 4, maxH: 10, x: 8, y: 26, w: 7, h: 5 },
};

export const ALL_WIDGETS = Object.keys(WIDGET_SPECS) as WidgetId[];

/** New V2 widgets start hidden so the New Tab stays focused; users add them in edit mode. */
export const DEFAULT_HIDDEN: WidgetId[] = ['heatmap', 'streaks', 'unlock', 'screentime', 'dsa', 'internships', 'speaking'];

export function widgetLabel(id: WidgetId): string {
  return WIDGET_SPECS[id].label;
}

export function defaultGrid(): GridItem[] {
  return ALL_WIDGETS.map((i) => {
    const s = WIDGET_SPECS[i];
    return { i, x: s.x, y: s.y, w: s.w, h: s.h };
  });
}

export function collides(a: GridItem, b: GridItem): boolean {
  return a.i !== b.i && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

const byPosition = (a: GridItem, b: GridItem) => a.y - b.y || a.x - b.x;

/** Keeps an item inside the grid and within its size limits. */
export function clampItem(item: GridItem): GridItem {
  const s = WIDGET_SPECS[item.i];
  const w = Math.round(Math.min(GRID_COLS, Math.max(s.minW, item.w)));
  const h = Math.round(Math.min(s.maxH, Math.max(s.minH, item.h)));
  const x = Math.round(Math.min(GRID_COLS - w, Math.max(0, item.x)));
  const y = Math.round(Math.max(0, Math.min(500, item.y)));
  return { i: item.i, x, y, w, h };
}

/** Moves every item as far up as it can go without overlapping anything above it. */
export function compact(items: GridItem[], pinned?: WidgetId): GridItem[] {
  const placed: GridItem[] = [];
  const pin = items.find((it) => it.i === pinned);
  if (pin) placed.push(pin);
  for (const item of [...items].sort(byPosition)) {
    if (item.i === pinned) continue;
    const next = { ...item };
    while (next.y > 0 && !placed.some((p) => collides({ ...next, y: next.y - 1 }, p))) next.y--;
    while (placed.some((p) => collides(next, p))) next.y++;
    placed.push(next);
  }
  return order(items, placed);
}

/** Restores the input order (stable output for storage and rendering). */
function order(original: GridItem[], items: GridItem[]): GridItem[] {
  const map = new Map(items.map((it) => [it.i, it]));
  return original.map((it) => map.get(it.i)!).filter(Boolean);
}

/**
 * Settles a layout: items keep their requested position when possible; overlapping items
 * are pushed down below the item that claims the space, then everything is compacted.
 * `priority` (the item being dragged or resized) always keeps its position.
 */
export function settle(items: GridItem[], priority?: WidgetId): GridItem[] {
  const clamped = items.map(clampItem);
  const placed: GridItem[] = [];
  const first = clamped.find((it) => it.i === priority);
  if (first) placed.push(first);
  for (const item of [...clamped].sort(byPosition)) {
    if (item.i === priority) continue;
    const next = { ...item };
    while (placed.some((p) => collides(next, p))) next.y++;
    placed.push(next);
  }
  return compact(order(clamped, placed), priority);
}

export function moveItem(items: GridItem[], id: WidgetId, x: number, y: number): GridItem[] {
  return settle(items.map((it) => (it.i === id ? { ...it, x, y } : it)), id);
}

export function resizeItem(items: GridItem[], id: WidgetId, w: number, h: number): GridItem[] {
  return settle(items.map((it) => (it.i === id ? { ...it, w, h } : it)), id);
}

export function nudgeItem(items: GridItem[], id: WidgetId, dx: number, dy: number, resize = false): GridItem[] {
  const it = items.find((i) => i.i === id);
  if (!it) return items;
  return resize ? resizeItem(items, id, it.w + dx, it.h + dy) : moveItem(items, id, it.x + dx, Math.max(0, it.y + dy));
}

/** Total rows a layout occupies. */
export function gridHeight(items: GridItem[]): number {
  return items.reduce((m, it) => Math.max(m, it.y + it.h), 0);
}

/** Visible items, settled so hidden widgets leave no holes. */
export function visibleGrid(grid: GridItem[], hidden: readonly WidgetId[]): GridItem[] {
  return settle(grid.filter((it) => !hidden.includes(it.i)));
}

/** Writes edited positions of visible items back into the full grid (hidden ones keep theirs). */
export function mergeGrid(full: GridItem[], visible: GridItem[]): GridItem[] {
  const map = new Map(visible.map((it) => [it.i, it]));
  return full.map((it) => map.get(it.i) ?? it);
}

/** Reading order for the stacked (narrow screen) layout. */
export function readingOrder(items: GridItem[]): WidgetId[] {
  return [...items].sort(byPosition).map((it) => it.i);
}

export function normalizeGrid(input: unknown): GridItem[] {
  const seen = new Set<WidgetId>();
  const items: GridItem[] = [];
  if (Array.isArray(input)) {
    for (const raw of input) {
      if (typeof raw !== 'object' || raw === null) continue;
      const r = raw as Record<string, unknown>;
      const i = r.i as WidgetId;
      if (!(i in WIDGET_SPECS) || seen.has(i)) continue;
      const nums = ['x', 'y', 'w', 'h'].map((k) => r[k]);
      if (!nums.every((n) => typeof n === 'number' && Number.isFinite(n))) continue;
      seen.add(i);
      items.push(clampItem({ i, x: r.x as number, y: r.y as number, w: r.w as number, h: r.h as number }));
    }
  }
  if (!items.length) return defaultGrid();
  const bottom = gridHeight(items);
  for (const id of ALL_WIDGETS) {
    if (seen.has(id)) continue;
    const s = WIDGET_SPECS[id];
    // New widgets go below the user's arrangement, at their default column.
    items.push({ i: id, x: s.x, y: bottom + Math.max(0, s.y - 16), w: s.w, h: s.h });
  }
  return settle(items);
}

/** Converts a v1 rows/columns layout into grid items, preserving the user's arrangement. */
export function gridFromLegacy(layout: Layout): GridItem[] {
  const rowHeights = [11, 5];
  const items: GridItem[] = [];
  let y = 0;
  layout.forEach((row, r) => {
    const weights = row.map((_, c) => COLUMN_WEIGHTS[r]?.[c] ?? 1);
    const total = weights.reduce((a, b) => a + b, 0);
    const rowH = rowHeights[r] ?? 6;
    let x = 0;
    let tallest = rowH;
    row.forEach((col, c) => {
      const w = c === row.length - 1 ? GRID_COLS - x : Math.round((weights[c] / total) * GRID_COLS);
      const colWeight = col.reduce((a, id) => a + (WIDGET_WEIGHTS[id] ?? 1), 0) || 1;
      let cy = y;
      for (const id of col) {
        const h = Math.max(WIDGET_SPECS[id].minH, Math.round(((WIDGET_WEIGHTS[id] ?? 1) / colWeight) * rowH));
        items.push({ i: id, x, y: cy, w: Math.max(w, WIDGET_SPECS[id].minW), h });
        cy += h;
      }
      tallest = Math.max(tallest, cy - y);
      x += w;
    });
    y += tallest;
  });
  return normalizeGrid(items);
}
