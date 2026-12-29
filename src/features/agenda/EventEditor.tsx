import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Field } from '../../components/ui/controls';
import { getState, setKey, useStore } from '../../storage/store';
import { setUI, useUI } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { isDateKey, isTimeString, timeToMinutes } from '../../lib/date';
import { uid } from '../../lib/id';

function nextHalfHour(d: Date): string {
  const m = d.getHours() * 60 + d.getMinutes();
  const n = Math.min(23 * 60 + 30, Math.ceil((m + 1) / 30) * 30);
  return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
}

/** Create / edit a local agenda event. */
export function EventEditor() {
  const editId = useUI((s) => s.editEventId);
  const { today } = useClock();
  const events = useStore('events');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [error, setError] = useState('');

  const existing = editId && editId !== 'new' ? events.find((e) => e.id === editId) : undefined;

  useEffect(() => {
    if (!editId) return;
    const ev = editId !== 'new' ? getState().events.find((e) => e.id === editId) : undefined;
    setTitle(ev?.title ?? '');
    setDate(ev?.date ?? today);
    setStart(ev?.start ?? nextHalfHour(new Date()));
    setEnd(ev?.end ?? '');
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  const close = () => setUI({ editEventId: null });

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setError('Please enter a title.');
    if (!isDateKey(date) || !isTimeString(start)) return setError('Please enter a valid date and start time.');
    if (end && (!isTimeString(end) || timeToMinutes(end) <= timeToMinutes(start))) return setError('End time must be after the start time.');
    const data = { title: title.trim(), date, start, end: end || null };
    if (existing) setKey('events', (evs) => evs.map((ev) => (ev.id === existing.id ? { ...ev, ...data } : ev)));
    else setKey('events', (evs) => [...evs, { id: uid('e'), createdAt: Date.now(), ...data }]);
    close();
  };

  return (
    <Modal
      open={!!editId}
      onClose={close}
      title={existing ? 'Edit event' : 'New event'}
      footer={
        <>
          {existing && (
            <button
              type="button"
              className="btn-danger mr-auto"
              onClick={() => {
                setKey('events', (evs) => evs.filter((ev) => ev.id !== existing.id));
                close();
              }}
            >
              <Trash2 size={16} /> Delete
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={close}>
            Cancel
          </button>
          <button type="submit" form="event-form" className="btn-primary">
            Save
          </button>
        </>
      }
    >
      <form id="event-form" onSubmit={save} className="space-y-4">
        <Field label="Title">
          <input className="input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Team sync" />
        </Field>
        <Field label="Date">
          <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Starts">
            <input type="time" className="input" value={start} onChange={(e) => setStart(e.target.value)} required />
          </Field>
          <Field label="Ends (optional)">
            <input type="time" className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        {error && <p className="text-sm text-high">{error}</p>}
      </form>
    </Modal>
  );
}
