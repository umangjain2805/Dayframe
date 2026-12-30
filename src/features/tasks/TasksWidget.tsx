import { useMemo, useRef, useState } from 'react';
import { CalendarClock, Clock, CornerDownLeft, GripVertical, KeyRound, Link2, ListTodo, Pencil, Plus, Repeat, SlidersHorizontal, Trash2 } from 'lucide-react';
import type { Priority, Recurrence, Task } from '../../types';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { Checkbox, Segmented } from '../../components/ui/controls';
import { useStore } from '../../storage/store';
import { setUI } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { formatShortDate, formatTime, isDateKey, nowMinutes, timeToMinutes } from '../../lib/date';
import { pendingCarryOver, progress, tasksForDate } from '../../lib/tasks';
import { PriorityBadge } from './PriorityBadge';
import { PRIORITY_OPTIONS } from './priority';
import { carry, createTask, dismissCarry, nudge, removeTask, reorder, setMandatory, toggleTaskDone } from './actions';

const DRAG_TYPE = 'application/x-dayframe-task';

export function TasksWidget() {
  const tasks = useStore('tasks');
  const clock24h = useStore('settings').clock24h;
  const { today, now } = useClock();
  const list = useMemo(() => tasksForDate(tasks, today), [tasks, today]);
  const carryOver = useMemo(() => pendingCarryOver(tasks, today), [tasks, today]);
  const { done, total, percent } = progress(list);

  return (
    <WidgetCard
      title="Today’s tasks"
      titleId="w-tasks"
      right={
        <span className="text-[0.95rem] text-ink/90" aria-live="polite">
          {done} of {total} completed
        </span>
      }
      headerClassName="pt-6 px-7"
    >
      <div className="flex items-center gap-5 px-7 pt-4">
        <div
          className="h-2.5 flex-1 overflow-hidden rounded-full bg-elev"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Today's task progress"
        >
          <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${percent}%` }} />
        </div>
        <span className="w-10 text-right text-[0.95rem] tabular-nums text-ink/90">{percent}%</span>
      </div>

      {carryOver.length > 0 && <CarryOverBanner count={carryOver.length} ids={carryOver.map((t) => t.id)} today={today} />}

      <ul className="scroll-area mx-7 mt-4 flex-1 border-t border-line/80" aria-label="Today's tasks">
        {list.length === 0 && (
          <li className="flex h-full min-h-[120px] flex-col items-center justify-center gap-2 text-center text-muted">
            <ListTodo size={28} className="text-faint" />
            <p className="text-sm">No tasks for today yet.</p>
            <p className="text-xs text-faint">Add one below to start building momentum.</p>
          </li>
        )}
        {list.map((t) => (
          <TaskRow key={t.id} task={t} today={today} nowMin={nowMinutes(now)} clock24h={clock24h} />
        ))}
      </ul>

      <AddTaskBar today={today} />
    </WidgetCard>
  );
}

function CarryOverBanner({ count, ids, today }: { count: number; ids: string[]; today: string }) {
  return (
    <div className="mx-7 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-med/30 bg-med/10 px-4 py-2.5 text-sm">
      <CalendarClock size={16} className="text-med" />
      <span className="flex-1 text-ink/90">
        {count} unfinished task{count > 1 ? 's' : ''} from earlier. Carry forward to today?
      </span>
      <button type="button" className="rounded-md px-2 py-1 text-muted hover:text-ink" onClick={() => dismissCarry(ids)}>
        Dismiss
      </button>
      <button type="button" className="rounded-md bg-accent px-3 py-1 font-medium text-accent-fg" onClick={() => carry(ids, today)}>
        Carry forward
      </button>
    </div>
  );
}

function TaskRow({ task, today, nowMin, clock24h }: { task: Task; today: string; nowMin: number; clock24h: boolean }) {
  const [dragOver, setDragOver] = useState(false);
  const overdue = !task.completed && task.dueTime !== null && timeToMinutes(task.dueTime) < nowMin;
  const edit = () => setUI({ editTaskId: task.id });

  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, task.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const id = e.dataTransfer.getData(DRAG_TYPE);
        if (id) reorder(id, task.id);
      }}
      onKeyDown={(e) => {
        if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault();
          nudge(task.id, e.key === 'ArrowUp' ? -1 : 1);
        }
      }}
      className={`group relative flex items-center gap-3 xl:gap-4 border-b border-line/80 py-[0.85rem] pl-2 pr-0.5 transition-colors ${
        dragOver ? 'bg-accent/5 shadow-[inset_0_2px_0_rgb(var(--accent))]' : ''
      }`}
    >
      <GripVertical
        size={14}
        aria-hidden
        className="absolute -left-4 cursor-grab text-faint opacity-0 transition-opacity group-hover:opacity-100"
      />
      <Checkbox checked={task.completed} onChange={() => toggleTaskDone(task.id, today)} label={`Mark "${task.title}" as ${task.completed ? 'not done' : 'done'}`} />
      <button
        type="button"
        onClick={edit}
        title="Edit task (Alt+↑/↓ to reorder)"
        className={`flex min-w-0 flex-1 items-center gap-2 text-left text-[1.05rem] ${
          task.completed ? 'text-muted line-through decoration-muted/80' : 'text-ink'
        }`}
      >
        <span className="truncate">{task.title}</span>
        {task.templateId && <Repeat size={13} className="shrink-0 text-faint" aria-label="Repeats" />}
        {task.link && <Link2 size={13} className="shrink-0 text-faint" aria-label="Linked to a tracker item" />}
        {task.mandatory && <KeyRound size={13} className="shrink-0 text-accent-ink" aria-label="Mandatory (Task-to-Unlock)" />}
      </button>
      <div className="hidden shrink-0 items-center focus-within:flex group-focus-within:flex group-hover:flex">
        <button
          type="button"
          className={`icon-btn h-7 w-7 ${task.mandatory ? 'text-accent-ink' : ''}`}
          onClick={() => setMandatory(task.id, !task.mandatory)}
          aria-pressed={task.mandatory}
          aria-label={task.mandatory ? `Make "${task.title}" optional` : `Make "${task.title}" mandatory`}
          title={task.mandatory ? 'Mandatory for Task-to-Unlock (click to make optional)' : 'Make mandatory for Task-to-Unlock'}
        >
          <KeyRound size={14} />
        </button>
        <button type="button" className="icon-btn h-7 w-7" onClick={edit} aria-label={`Edit "${task.title}"`}>
          <Pencil size={14} />
        </button>
        <button
          type="button"
          className="icon-btn h-7 w-7 hover:text-high"
          onClick={() => (task.templateId ? edit() : removeTask(task.id))}
          aria-label={`Delete "${task.title}"`}
        >
          <Trash2 size={14} />
        </button>
      </div>
      <PriorityBadge priority={task.priority} />
      <span
        className={`flex w-[104px] shrink-0 items-center justify-end gap-2 whitespace-nowrap text-[0.92rem] tabular-nums ${
          overdue ? 'text-high' : 'text-ink/85'
        }`}
        title={overdue ? 'Past due time' : undefined}
      >
        {task.dueTime && (
          <>
            <Clock size={16} className={overdue ? 'text-high' : 'text-muted'} />
            {formatTime(task.dueTime, clock24h)}
          </>
        )}
      </span>
    </li>
  );
}

function AddTaskBar({ today }: { today: string }) {
  const [title, setTitle] = useState('');
  const [showOptions, setShowOptions] = useState(false);
  const [priority, setPriority] = useState<Priority>('medium');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [repeat, setRepeat] = useState<Recurrence>('none');
  const [note, setNote] = useState('');
  const [mandatory, setMandatoryFlag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return inputRef.current?.focus();
    const dueDate = isDateKey(date) ? date : today;
    createTask({ title, priority, dueDate, dueTime: time || null, recurrence: repeat, mandatory });
    setNote(dueDate !== today ? `Added for ${formatShortDate(dueDate)}` : '');
    setTitle('');
    setTime('');
    setRepeat('none');
    setDate('');
    setPriority('medium');
    setMandatoryFlag(false);
    inputRef.current?.focus();
  };

  return (
    <form onSubmit={submit} className="shrink-0 px-6 pb-6 pt-4">
      {showOptions && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-elev/40 p-2.5">
          <Segmented size="sm" label="Priority" value={priority} options={PRIORITY_OPTIONS} onChange={setPriority} />
          <input
            type="date"
            aria-label="Due date"
            className="input h-8 w-[140px] text-sm"
            value={date || today}
            onChange={(e) => setDate(e.target.value)}
          />
          <input type="time" aria-label="Due time" className="input h-8 w-[110px] text-sm" value={time} onChange={(e) => setTime(e.target.value)} />
          <select aria-label="Repeat" className="input h-8 w-[120px] text-sm" value={repeat} onChange={(e) => setRepeat(e.target.value as Recurrence)}>
            <option value="none">No repeat</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted" title="Must be done before entertainment sites unlock (Task-to-Unlock)">
            <input type="checkbox" checked={mandatory} onChange={(e) => setMandatoryFlag(e.target.checked)} className="accent-[rgb(var(--accent))]" />
            <KeyRound size={13} /> Mandatory
          </label>
        </div>
      )}
      <div className="flex h-12 items-center gap-3 rounded-xl border border-line bg-transparent px-4 transition-colors focus-within:border-accent/50">
        <Plus size={20} className="text-muted" aria-hidden />
        <input
          ref={inputRef}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (note) setNote('');
          }}
          placeholder="Add a task..."
          aria-label="New task title"
          maxLength={500}
          className="h-full min-w-0 flex-1 bg-transparent text-[0.98rem] text-ink placeholder:text-muted focus:outline-none"
        />
        {note && <span className="hidden text-xs text-accent-ink sm:inline">{note}</span>}
        <button
          type="button"
          onClick={() => setShowOptions((v) => !v)}
          aria-expanded={showOptions}
          aria-label="Task options: priority, date, time, repeat"
          title="Priority, date, time, repeat"
          className={`icon-btn ${showOptions ? 'bg-elev text-accent-ink' : ''}`}
        >
          <SlidersHorizontal size={16} />
        </button>
        <button type="submit" className="icon-btn" aria-label="Add task">
          <CornerDownLeft size={18} />
        </button>
      </div>
    </form>
  );
}
