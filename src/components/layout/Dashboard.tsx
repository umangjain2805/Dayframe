import { useState, type ComponentType } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, EyeOff, GripVertical } from 'lucide-react';
import type { Layout, WidgetId } from '../../types';
import { getState, setKey, useStore } from '../../storage/store';
import { setUI, useUI } from '../../storage/ui';
import { COLUMN_WEIGHTS, DEFAULT_LAYOUT, cloneLayout, moveWidget, moveWidgetTo, nudgeWidget, ROW_WEIGHTS, WIDGET_LABELS, WIDGET_WEIGHTS } from '../../lib/layout';
import { TasksWidget } from '../../features/tasks/TasksWidget';
import { PomodoroWidget } from '../../features/pomodoro/PomodoroWidget';
import { HabitsWidget } from '../../features/habits/HabitsWidget';
import { AgendaWidget } from '../../features/agenda/AgendaWidget';
import { NotesWidget } from '../../features/notes/NotesWidget';
import { LinksWidget } from '../../features/links/LinksWidget';
import { ProductivityWidget } from '../../features/analytics/ProductivityWidget';
import { WellbeingWidget } from '../../features/wellbeing/WellbeingWidget';

const WIDGETS: Record<WidgetId, ComponentType> = {
  tasks: TasksWidget,
  pomodoro: PomodoroWidget,
  habits: HabitsWidget,
  agenda: AgendaWidget,
  notes: NotesWidget,
  links: LinksWidget,
  analytics: ProductivityWidget,
  wellbeing: WellbeingWidget,
};

/** Minimum heights keep widgets usable; the page scrolls on very short screens. */
const MIN_HEIGHT: Record<WidgetId, number> = {
  tasks: 300,
  pomodoro: 262,
  habits: 178,
  agenda: 190,
  notes: 170,
  links: 150,
  analytics: 186,
  wellbeing: 186,
};

const DRAG_TYPE = 'application/x-dayframe-widget';

function setLayout(fn: (l: Layout) => Layout) {
  setKey('settings', (s) => ({ ...s, layout: fn(s.layout) }));
}

export function Dashboard() {
  const settings = useStore('settings');
  const arrange = useUI((s) => s.arrangeMode);
  const hidden = new Set(settings.hiddenWidgets);

  const rows = settings.layout
    .map((row, r) => ({
      r,
      cols: row
        .map((col, c) => ({ c, widgets: col.filter((w) => !hidden.has(w)), all: col }))
        // In arrange mode keep empty columns visible as drop targets.
        .filter((col) => col.widgets.length > 0 || arrange),
    }))
    .filter((row) => row.cols.some((c) => c.widgets.length > 0) || arrange);

  if (rows.every((r) => r.cols.every((c) => c.widgets.length === 0))) {
    return (
      <div className="flex flex-1 items-center justify-center p-10 text-center text-muted">
        <div>
          <p>All widgets are hidden.</p>
          <button type="button" className="btn-ghost mt-3" onClick={() => setUI({ settingsOpen: true, settingsSection: 'widgets' })}>
            Choose widgets
          </button>
        </div>
      </div>
    );
  }

  return (
    <main className="flex flex-1 flex-col gap-[18px] px-4 pb-5 sm:px-5 lg:min-h-0">
      {arrange && <ArrangeBar />}
      {rows.map(({ r, cols }) => (
        <div
          key={r}
          className="flex flex-col gap-[18px] lg:grid"
          style={{
            flex: `${ROW_WEIGHTS[r] ?? 1} 1 0`,
            gridTemplateColumns: cols.map((c) => `minmax(0, ${COLUMN_WEIGHTS[r]?.[c.c] ?? 1}fr)`).join(' '),
          }}
        >
          {cols.map(({ c, widgets }) => (
            <Column key={c} row={r} col={c} widgets={widgets} arrange={arrange} />
          ))}
        </div>
      ))}
    </main>
  );
}

function Column({ row, col, widgets, arrange }: { row: number; col: number; widgets: WidgetId[]; arrange: boolean }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={`flex min-w-0 flex-col gap-[18px] ${arrange && widgets.length === 0 ? 'min-h-[120px] rounded-card border-2 border-dashed border-line' : ''} ${
        over ? 'border-accent/60' : ''
      }`}
      onDragOver={(e) => {
        if (!arrange || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const id = e.dataTransfer.getData(DRAG_TYPE) as WidgetId;
        // Drops on a widget are handled by the widget; this handles empty space in the column.
        if (id && !e.defaultPrevented) setLayout((l) => moveWidget(l, id, row, col));
      }}
    >
      {widgets.map((w) => (
        <WidgetSlot key={w} id={w} arrange={arrange} />
      ))}
      {arrange && widgets.length === 0 && <p className="m-auto text-xs text-faint">Drop a widget here</p>}
    </div>
  );
}

function WidgetSlot({ id, arrange }: { id: WidgetId; arrange: boolean }) {
  const Widget = WIDGETS[id];
  const [over, setOver] = useState(false);
  return (
    <div
      className={`relative min-h-0 ${over ? 'rounded-card ring-2 ring-accent' : ''}`}
      style={{ flex: `${WIDGET_WEIGHTS[id]} 1 0`, minHeight: MIN_HEIGHT[id] }}
      draggable={arrange}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(e) => {
        if (!arrange || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const dragged = e.dataTransfer.getData(DRAG_TYPE) as WidgetId;
        if (dragged) setLayout((l) => moveWidgetTo(l, dragged, id));
      }}
    >
      <Widget />
      {arrange && <ArrangeOverlay id={id} />}
    </div>
  );
}

function ArrangeOverlay({ id }: { id: WidgetId }) {
  const nudge = (dir: 'up' | 'down' | 'left' | 'right') => setLayout((l) => nudgeWidget(l, id, dir));
  const btn = 'flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-ink hover:bg-elev';
  return (
    <div className="absolute inset-0 z-20 flex cursor-grab flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed border-accent/60 bg-app/80 backdrop-blur-[2px] active:cursor-grabbing">
      <div className="flex items-center gap-2 text-sm font-medium">
        <GripVertical size={16} className="text-accent-ink" /> {WIDGET_LABELS[id]}
      </div>
      <div className="flex items-center gap-1.5" aria-label={`Move ${WIDGET_LABELS[id]}`}>
        <button type="button" className={btn} onClick={() => nudge('left')} aria-label="Move to previous column">
          <ArrowLeft size={15} />
        </button>
        <button type="button" className={btn} onClick={() => nudge('up')} aria-label="Move up">
          <ArrowUp size={15} />
        </button>
        <button type="button" className={btn} onClick={() => nudge('down')} aria-label="Move down">
          <ArrowDown size={15} />
        </button>
        <button type="button" className={btn} onClick={() => nudge('right')} aria-label="Move to next column">
          <ArrowRight size={15} />
        </button>
        <button
          type="button"
          className={btn}
          aria-label={`Hide ${WIDGET_LABELS[id]}`}
          title="Hide widget"
          onClick={() => setKey('settings', (s) => ({ ...s, hiddenWidgets: [...s.hiddenWidgets, id] }))}
        >
          <EyeOff size={15} />
        </button>
      </div>
    </div>
  );
}

function ArrangeBar() {
  const hiddenCount = useStore('settings').hiddenWidgets.length;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-accent/40 bg-accent/10 px-4 py-2.5 text-sm" role="status">
      <GripVertical size={16} className="text-accent-ink" />
      <span className="flex-1">Drag widgets onto each other (or use the arrow buttons) to rearrange. Changes save automatically.</span>
      {hiddenCount > 0 && (
        <button type="button" className="text-muted underline-offset-2 hover:text-ink hover:underline" onClick={() => setUI({ settingsOpen: true, settingsSection: 'widgets' })}>
          {hiddenCount} hidden
        </button>
      )}
      <button type="button" className="btn-ghost h-8 text-xs" onClick={() => setKey('settings', { ...getState().settings, layout: cloneLayout(DEFAULT_LAYOUT) })}>
        Reset layout
      </button>
      <button type="button" className="btn-primary h-8 text-xs" onClick={() => setUI({ arrangeMode: false })}>
        Done
      </button>
    </div>
  );
}
