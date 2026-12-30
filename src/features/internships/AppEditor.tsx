import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Application, AppStatus, Interview } from '../../types';
import { setKey } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Field } from '../../components/ui/controls';
import { createApp, defaultFollowUp, deleteApp, emptyApp, STATUS_LABEL, STATUS_ORDER, updateApp, type AppInput } from '../../lib/internships';
import { isDateKey } from '../../lib/date';
import { uid } from '../../lib/id';
import { safeUrl } from '../../lib/normalize';

const dateOrNull = (v: string) => (isDateKey(v) ? v : null);

export function AppEditor({ app, initialStatus, onClose }: { app: Application | null; initialStatus?: AppStatus; onClose: () => void }) {
  const { today } = useClock();
  const [f, setF] = useState<AppInput>(() => {
    if (!app) return { ...emptyApp(), status: initialStatus ?? 'saved' };
    const { id: _id, history: _h, createdAt: _c, updatedAt: _u, order: _o, ...rest } = app;
    void _id; void _h; void _c; void _u; void _o;
    return rest;
  });
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [iv, setIv] = useState<Omit<Interview, 'id'>>({ date: today, time: '10:00', round: 'Technical interview', notes: '' });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.company.trim()) return setError('Company name is required.');
    const link = safeUrl(f.link);
    if (f.link && !link) return setError('The application link must be an http(s) URL.');
    const input: AppInput = { ...f, company: f.company.trim(), role: f.role.trim(), link };
    setKey('internships', (s) => (app ? updateApp(s, app.id, input, today) : createApp(s, input, today)));
    onClose();
  };

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={app ? `${app.company}${app.role ? ` · ${app.role}` : ''}` : 'New application'}
        width="max-w-2xl"
        footer={
          <>
            {app && (
              <button type="button" className="btn-danger mr-auto" onClick={() => setConfirm(true)}>
                <Trash2 size={15} /> Delete
              </button>
            )}
            <button type="button" className="btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" form="app-form" className="btn-primary">
              Save
            </button>
          </>
        }
      >
        <form id="app-form" onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Company">
              <input className="input" value={f.company} maxLength={120} onChange={(e) => setF({ ...f, company: e.target.value })} />
            </Field>
            <Field label="Role">
              <input className="input" value={f.role} maxLength={120} onChange={(e) => setF({ ...f, role: e.target.value })} placeholder="SDE Intern" />
            </Field>
            <Field label="Location">
              <input className="input" value={f.location} maxLength={120} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder="Remote / Bengaluru" />
            </Field>
            <Field label="Status">
              <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as AppStatus })}>
                {STATUS_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Application link">
              <input className="input" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://careers.example.com/…" />
            </Field>
            <Field label="Applied on">
              <input type="date" className="input" value={f.appliedDate ?? ''} onChange={(e) => setF({ ...f, appliedDate: dateOrNull(e.target.value) })} />
            </Field>
            <Field label="Deadline">
              <input type="date" className="input" value={f.deadline ?? ''} onChange={(e) => setF({ ...f, deadline: dateOrNull(e.target.value) })} />
            </Field>
            <Field label="Follow-up reminder" hint={<button type="button" className="text-accent-ink hover:underline" onClick={() => setF({ ...f, followUp: defaultFollowUp(today) })}>In one week</button>}>
              <input type="date" className="input" value={f.followUp ?? ''} onChange={(e) => setF({ ...f, followUp: dateOrNull(e.target.value) })} />
            </Field>
            <Field label="Contact name">
              <input className="input" value={f.contactName} maxLength={120} onChange={(e) => setF({ ...f, contactName: e.target.value })} />
            </Field>
            <Field label="Contact email">
              <input type="email" className="input" value={f.contactEmail} maxLength={200} onChange={(e) => setF({ ...f, contactEmail: e.target.value })} />
            </Field>
          </div>
          <Field label="Notes">
            <textarea className="input h-24 resize-y py-2" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Referral, salary, questions asked…" />
          </Field>

          <div>
            <span className="label">Interviews</span>
            <ul className="mb-2 space-y-1.5">
              {f.interviews.length === 0 && <li className="text-xs text-faint">No interviews scheduled.</li>}
              {[...f.interviews].sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? ''))).map((i) => (
                <li key={i.id} className="panel flex items-center gap-2 px-3 py-1.5 text-sm">
                  <span className="tabular-nums text-muted">
                    {i.date} {i.time ?? ''}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{i.round}</span>
                  <button type="button" className="icon-btn h-6 w-6 hover:text-high" aria-label={`Remove ${i.round}`} onClick={() => setF({ ...f, interviews: f.interviews.filter((x) => x.id !== i.id) })}>
                    <Trash2 size={12} />
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <input className="input h-8 min-w-[160px] flex-1 text-sm" value={iv.round} onChange={(e) => setIv({ ...iv, round: e.target.value.slice(0, 80) })} aria-label="Interview round" />
              <input type="date" className="input h-8 w-[140px] text-sm" value={iv.date} onChange={(e) => setIv({ ...iv, date: e.target.value })} aria-label="Interview date" />
              <input type="time" className="input h-8 w-[110px] text-sm" value={iv.time ?? ''} onChange={(e) => setIv({ ...iv, time: e.target.value || null })} aria-label="Interview time" />
              <button
                type="button"
                className="btn-ghost h-8 text-xs"
                onClick={() => {
                  if (!isDateKey(iv.date)) return;
                  setF({ ...f, interviews: [...f.interviews, { ...iv, id: uid('iv') }], status: f.status === 'saved' || f.status === 'applied' || f.status === 'oa' ? 'interview' : f.status });
                }}
              >
                <Plus size={13} /> Schedule
              </button>
            </div>
            <p className="mt-1 text-xs text-faint">You'll get a notification 30 minutes before (or at 9:00 for interviews without a time), and they appear in Today's agenda.</p>
          </div>
          {error && <p className="text-sm text-high">{error}</p>}
        </form>
      </Modal>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete application?"
        message="This application and its interviews will be removed."
        danger
        confirmLabel="Delete"
        onConfirm={() => {
          if (app) setKey('internships', (s) => deleteApp(s, app.id));
          onClose();
        }}
      />
    </>
  );
}
