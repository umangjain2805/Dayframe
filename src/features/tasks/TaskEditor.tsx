import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Priority, Recurrence } from '../../types';
import { Modal, ConfirmDialog } from '../../components/ui/Modal';
import { Field, Segmented, Switch } from '../../components/ui/controls';
import { useStore } from '../../storage/store';
import { setUI, useUI } from '../../storage/ui';
import { isDateKey } from '../../lib/date';
import { PRIORITY_OPTIONS } from './priority';
import { removeTask, saveTask } from './actions';

/** Global edit dialog for a task (opened from the task list or the agenda). */
export function TaskEditor() {
  const id = useUI((s) => s.editTaskId);
  const tasks = useStore('tasks');
  const templates = useStore('templates');
  const task = id ? tasks.find((t) => t.id === id) : undefined;

  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [repeat, setRepeat] = useState<Recurrence>('none');
  const [mandatory, setMandatory] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setPriority(task.priority);
    setDate(task.dueDate);
    setTime(task.dueTime ?? '');
    setRepeat(templates.find((t) => t.id === task.templateId)?.recurrence ?? 'none');
    setMandatory(task.mandatory);
    setError('');
    // Only re-initialise when a different task is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id]);

  const close = () => setUI({ editTaskId: null });

  // Task was deleted elsewhere (e.g. in another tab): close the dialog.
  const missing = !!id && !task;
  useEffect(() => {
    if (missing) setUI({ editTaskId: null });
  }, [missing]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!task) return;
    if (!title.trim()) return setError('Please enter a task title.');
    if (!isDateKey(date)) return setError('Please choose a valid date.');
    if (saveTask(task.id, { title, priority, dueDate: date, dueTime: time || null, recurrence: repeat, mandatory })) close();
  };

  return (
    <>
      <Modal
        open={!!task}
        onClose={close}
        title="Edit task"
        footer={
          <>
            <button
              type="button"
              className="btn-danger mr-auto"
              onClick={() => (task?.templateId ? setConfirmDelete(true) : removeTask(task!.id) && close())}
            >
              <Trash2 size={16} /> Delete
            </button>
            <button type="button" className="btn-ghost" onClick={close}>
              Cancel
            </button>
            <button type="submit" form="task-edit-form" className="btn-primary">
              Save
            </button>
          </>
        }
      >
        <form id="task-edit-form" onSubmit={submit} className="space-y-4">
          <Field label="Title">
            <input className="input" value={title} maxLength={500} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <div>
            <span className="label">Priority</span>
            <Segmented label="Priority" value={priority} options={PRIORITY_OPTIONS} onChange={setPriority} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Due date">
              <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
            </Field>
            <Field label="Time (optional)">
              <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>
          <Field label="Repeat">
            <select className="input" value={repeat} onChange={(e) => setRepeat(e.target.value as Recurrence)}>
              <option value="none">Does not repeat</option>
              <option value="daily">Every day</option>
              <option value="weekly">Every week (same weekday)</option>
            </select>
          </Field>
          <div className="rounded-xl border border-line px-4">
            <Switch
              label="Mandatory task"
              description="Entertainment sites stay locked until mandatory tasks are done (Task-to-Unlock)."
              checked={mandatory}
              onChange={setMandatory}
            />
          </div>
          {error && <p className="text-sm text-high">{error}</p>}
        </form>
      </Modal>
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete recurring task"
        message="This task repeats. Delete just this occurrence, or delete it and stop future repeats?"
        confirmLabel="Delete & stop repeating"
        danger
        onConfirm={() => {
          if (task) removeTask(task.id, true);
          close();
        }}
        extra={
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              if (task) removeTask(task.id, false);
              setConfirmDelete(false);
              close();
            }}
          >
            Only this one
          </button>
        }
      />
    </>
  );
}
