import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { EyeOff, GripVertical, LayoutGrid, Maximize2, Plus, RotateCcw } from 'lucide-react';
import type { GridItem, Settings, WidgetId } from '../../types';
import { getState, setKey, useStore } from '../../storage/store';
import { setUI, useUI } from '../../storage/ui';
import {
  DEFAULT_HIDDEN, defaultGrid, GRID_COLS, GRID_FIT_ROWS, gridHeight, mergeGrid, moveItem, nudgeItem, readingOrder, resizeItem,
  visibleGrid, WIDGET_SPECS, widgetLabel,
} from '../../lib/grid';
import { Menu } from '../ui/Menu';
import { TasksWidget } from '../../features/tasks/TasksWidget';
import { PomodoroWidget } from '../../features/pomodoro/PomodoroWidget';
import { HabitsWidget } from '../../features/habits/HabitsWidget';
import { AgendaWidget } from '../../features/agenda/AgendaWidget';
import { NotesWidget } from '../../features/notes/NotesWidget';
import { LinksWidget } from '../../features/links/LinksWidget';
import { ProductivityWidget } from '../../features/analytics/ProductivityWidget';
import { WellbeingWidget } from '../../features/wellbeing/WellbeingWidget';

// Optional V2 widgets are code-split: they only load when shown, keeping New Tab fast.
const HeatmapWidget = lazy(() => import('../../features/heatmap/HeatmapWidget'));
const StreaksWidget = lazy(() => import('../../features/achievements/StreaksWidget'));
const UnlockWidget = lazy(() => import('../../features/unlock/UnlockWidget'));
const ScreenTimeWidget = lazy(() => import('../../features/screentime/ScreenTimeWidget'));
const DsaWidget = lazy(() => import('../../features/dev/DsaWidget'));
const InternshipsWidget = lazy(() => import('../../features/internships/InternshipsWidget'));
const SpeakingWidget = lazy(() => import('../../features/speaking/SpeakingWidget'));

const WIDGETS: Record<WidgetId, ComponentType> = {
  tasks: TasksWidget,
  pomodoro: PomodoroWidget,
  habits: HabitsWidget,
  agenda: AgendaWidget,
  notes: NotesWidget,
  links: LinksWidget,
  analytics: ProductivityWidget,
  wellbeing: WellbeingWidget,
  heatmap: HeatmapWidget,
  streaks: StreaksWidget,
  unlock: UnlockWidget,
  screentime: ScreenTimeWidget,
  dsa: DsaWidget,
  internships: InternshipsWidget,
  speaking: SpeakingWidget,
};

const GAP = 16;
const MIN_ROW = 24;
const MAX_ROW = 60;
/** Below this container width the grid stacks into one column. */
const STACK_BELOW = 980;

/** Widgets of disabled modules are hidden regardless of the user's choice. */
function effectiveHidden(s: Settings): WidgetId[] {
  const out = new Set(s.hiddenWidgets);
  if (!s.modules.developer) out.add('dsa');
  if (!s.modules.internships) out.add('internships');
  if (!s.modules.speaking) out.add('speaking');
  if (!s.modules.achievements) out.add('streaks');
  return [...out];
}

function saveGrid(visible: GridItem[]) {
  setKey('settings', (s) => ({ ...s, grid: mergeGrid(s.grid, visible) }));
}

function useMetrics(ref: React.RefObject<HTMLDivElement>) {
  const [m, setM] = useState({ width: 0, rowH: 34 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      const avail = window.innerHeight - top - 20;
      const rowH = Math.round(Math.min(MAX_ROW, Math.max(MIN_ROW, (avail - (GRID_FIT_ROWS - 1) * GAP) / GRID_FIT_ROWS)));
      setM({ width: el.clientWidth, rowH });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [ref]);
  return m;
}

interface DragState {
  id: WidgetId;
  mode: 'move' | 'resize';
  startX: number;
  startY: number;
  orig: GridItem;
  preview: GridItem[];
  dx: number;
  dy: number;
}

export function Dashboard() {
  const settings = useStore('settings');
  const edit = useUI((s) => s.arrangeMode);
  const hidden = useMemo(() => effectiveHidden(settings), [settings]);
  const base = useMemo(() => visibleGrid(settings.grid, hidden), [settings.grid, hidden]);
  const ref = useRef<HTMLDivElement>(null);
  const { width, rowH } = useMetrics(ref);
  const [drag, setDrag] = useState<DragState | null>(null);
  const items = drag?.preview ?? base;
  const stacked = width > 0 && width < STACK_BELOW;

  const colW = (width - (GRID_COLS - 1) * GAP) / GRID_COLS;
  const px = (it: GridItem) => ({ left: it.x * (colW + GAP), top: it.y * (rowH + GAP), width: it.w * colW + (it.w - 1) * GAP, height: it.h * rowH + (it.h - 1) * GAP });

  // Leave edit mode with Escape.
  useEffect(() => {
    if (!edit) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !drag && setUI({ arrangeMode: false });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [edit, drag]);

  // The live drag is mirrored in a ref: pointer events can arrive faster than React
  // re-renders, and the release must commit the position under the pointer, not a stale one.
  const dragRef = useRef<DragState | null>(null);
  const update = (next: DragState | null) => {
    dragRef.current = next;
    setDrag(next);
  };

  const begin = (e: React.PointerEvent, id: WidgetId, mode: DragState['mode']) => {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const orig = base.find((i) => i.i === id)!;
    update({ id, mode, startX: e.clientX, startY: e.clientY, orig, preview: base, dx: 0, dy: 0 });
  };

  const at = (d: DragState, e: React.PointerEvent): DragState => {
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const cu = colW + GAP;
    const ru = rowH + GAP;
    const o = d.orig;
    const preview =
      d.mode === 'move'
        ? moveItem(base, d.id, Math.round(o.x + dx / cu), Math.max(0, Math.round(o.y + dy / ru)))
        : resizeItem(base, d.id, Math.round(o.w + dx / cu), Math.round(o.h + dy / ru));
    return { ...d, dx, dy, preview };
  };

  const move = (e: React.PointerEvent) => {
    if (dragRef.current) update(at(dragRef.current, e));
  };

  const end = (e?: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const final = e && e.type === 'pointerup' ? at(d, e) : d;
    if (e?.type !== 'pointercancel' && (final.dx !== 0 || final.dy !== 0)) saveGrid(final.preview);
    update(null);
  };

  const visibleIds = stacked ? readingOrder(base) : items.map((i) => i.i);

  if (!visibleIds.length) {
    return (
      <div className="flex flex-1 items-center justify-center p-10 text-center text-muted">
        <div>
          <p>All widgets are hidden.</p>
          <button type="button" className="btn-ghost mt-3" onClick={() => setUI({ arrangeMode: true })}>
            Choose widgets
          </button>
        </div>
      </div>
    );
  }

  return (
    <main className="flex flex-1 flex-col gap-3 px-4 pb-5 sm:px-5">
      {edit && <EditBar hidden={hidden} />}
      <div ref={ref} className="relative w-full" style={stacked || !width ? undefined : { height: gridHeight(items) * (rowH + GAP) - GAP }}>
        {stacked || !width ? (
          <div className="flex flex-col gap-4">
            {visibleIds.map((id) => (
              <div key={id} className="relative" style={{ minHeight: Math.max(WIDGET_SPECS[id].minH, base.find((b) => b.i === id)?.h ?? 0) * 38 }}>
                <WidgetHost id={id} />
                {edit && <EditOverlay id={id} onKey={(dx, dy, r) => saveGrid(nudgeItem(base, id, dx, dy, r))} />}
              </div>
            ))}
          </div>
        ) : (
          items.map((it) => {
            const active = drag?.id === it.i;
            const p = px(it);
            // The dragged widget follows the pointer; everything else animates to its slot.
            const o = active && drag ? px(drag.orig) : p;
            const style: React.CSSProperties = active && drag
              ? drag.mode === 'move'
                ? { left: o.left + drag.dx, top: o.top + drag.dy, width: o.width, height: o.height, zIndex: 30 }
                : { left: o.left, top: o.top, width: Math.max(p.width, 120), height: Math.max(p.height, 80), zIndex: 30 }
              : { ...p, transition: drag ? 'left .18s ease, top .18s ease, width .18s ease, height .18s ease' : undefined };
            return (
              <div key={it.i}>
                {active && drag?.mode === 'move' && (
                  <div aria-hidden className="absolute rounded-card border-2 border-dashed border-accent/60 bg-accent/5" style={p} />
                )}
                <div className={`absolute min-h-0 ${active ? 'shadow-2xl' : ''}`} style={style} data-widget={it.i}>
                  <WidgetHost id={it.i} />
                  {edit && (
                    <EditOverlay
                      id={it.i}
                      size={`${it.w}×${it.h}`}
                      onPointerDown={(e) => begin(e, it.i, 'move')}
                      onResizeDown={(e) => begin(e, it.i, 'resize')}
                      onPointerMove={move}
                      onPointerUp={end}
                      onKey={(dx, dy, r) => saveGrid(nudgeItem(base, it.i, dx, dy, r))}
                    />
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </main>
  );
}

function WidgetHost({ id }: { id: WidgetId }) {
  const Widget = WIDGETS[id];
  return (
    <div className="animate-fade h-full min-h-0">
      <Suspense fallback={<div className="card h-full animate-pulse" aria-busy="true" aria-label={`Loading ${widgetLabel(id)}`} />}>
        <Widget />
      </Suspense>
    </div>
  );
}

interface OverlayProps {
  id: WidgetId;
  size?: string;
  onPointerDown?: (e: React.PointerEvent) => void;
  onResizeDown?: (e: React.PointerEvent) => void;
  onPointerMove?: (e: React.PointerEvent) => void;
  onPointerUp?: (e: React.PointerEvent) => void;
  onKey: (dx: number, dy: number, resize: boolean) => void;
}

function EditOverlay({ id, size, onPointerDown, onResizeDown, onPointerMove, onPointerUp, onKey }: OverlayProps) {
  const label = widgetLabel(id);
  const hide = () => setKey('settings', (s) => ({ ...s, hiddenWidgets: Array.from(new Set([...s.hiddenWidgets, id])) }));
  return (
    <div
      role="group"
      tabIndex={0}
      aria-label={`${label}. Arrow keys move, Shift + arrow keys resize.`}
      className="absolute inset-0 z-20 flex cursor-grab touch-none select-none flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed border-accent/60 bg-app/75 backdrop-blur-[2px] active:cursor-grabbing"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={(e) => {
        const dirs: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const d = dirs[e.key];
        if (!d) return;
        e.preventDefault();
        onKey(d[0], d[1], e.shiftKey);
      }}
    >
      <div className="flex items-center gap-2 text-sm font-medium">
        <GripVertical size={16} className="text-accent-ink" aria-hidden /> {label}
      </div>
      {size && <span className="text-[11px] tabular-nums text-faint">{size}</span>}
      <button
        type="button"
        className="btn-ghost h-8 px-3 text-xs"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={hide}
        aria-label={`Hide ${label}`}
      >
        <EyeOff size={14} /> Hide
      </button>
      {onResizeDown && (
        <span
          role="presentation"
          title="Drag to resize"
          className="absolute bottom-1 right-1 flex h-6 w-6 cursor-nwse-resize items-end justify-end rounded-md p-1 text-accent-ink hover:bg-accent/15"
          onPointerDown={(e) => {
            e.stopPropagation();
            onResizeDown(e);
          }}
        >
          <Maximize2 size={13} className="rotate-90" aria-hidden />
        </span>
      )}
    </div>
  );
}

function EditBar({ hidden }: { hidden: WidgetId[] }) {
  const modules = useStore('settings').modules;
  const addable = hidden.filter((w) => (w !== 'dsa' || modules.developer) && (w !== 'internships' || modules.internships) && (w !== 'speaking' || modules.speaking) && (w !== 'streaks' || modules.achievements));
  const show = (id: WidgetId) => setKey('settings', (s) => ({ ...s, hiddenWidgets: s.hiddenWidgets.filter((w) => w !== id) }));
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-accent/40 bg-accent/10 px-4 py-2.5 text-sm animate-rise" role="status">
      <LayoutGrid size={16} className="text-accent-ink" aria-hidden />
      <span className="min-w-[200px] flex-1">Drag widgets to move them and the corner handle to resize. Changes save automatically.</span>
      <Menu
        label="Add widget"
        items={
          addable.length
            ? addable.map((w) => ({ key: w, label: widgetLabel(w), onSelect: () => show(w), icon: <Plus size={14} /> }))
            : [{ key: 'none', label: 'All widgets are shown', onSelect: () => undefined }]
        }
        trigger={({ open, toggle, id }) => (
          <button type="button" className="btn-ghost h-8 text-xs" aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={toggle}>
            <Plus size={14} /> Add widget{addable.length ? ` (${addable.length})` : ''}
          </button>
        )}
      />
      <button
        type="button"
        className="btn-ghost h-8 text-xs"
        onClick={() => setKey('settings', { ...getState().settings, grid: defaultGrid(), hiddenWidgets: [...DEFAULT_HIDDEN] })}
      >
        <RotateCcw size={14} /> Restore default
      </button>
      <button type="button" className="btn-primary h-8 text-xs" onClick={() => setUI({ arrangeMode: false })}>
        Done
      </button>
    </div>
  );
}
