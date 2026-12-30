import { useState } from 'react';
import { CalendarPlus, ChevronDown, ChevronRight, ExternalLink, Flag, GraduationCap, Plus, Trash2 } from 'lucide-react';
import type { LearningState, Roadmap, Subject, Topic } from '../../types';
import { setKey, useStore } from '../../storage/store';
import { toast } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { Empty, PageHeader, Panel, Progress } from '../../components/ui/kit';
import { Checkbox } from '../../components/ui/controls';
import { ConfirmDialog } from '../../components/ui/Modal';
import { roadmapProgress, subjectProgress } from '../../lib/projects';
import { uid } from '../../lib/id';
import { safeUrl } from '../../lib/normalize';
import { addLinkedTask } from '../tasks/actions';

const save = (fn: (s: LearningState) => LearningState) => setKey('learning', fn);
const mapRoadmap = (id: string, fn: (r: Roadmap) => Roadmap) => save((s) => ({ roadmaps: s.roadmaps.map((r) => (r.id === id ? fn(r) : r)) }));
const mapSubject = (rid: string, sid: string, fn: (s: Subject) => Subject) => mapRoadmap(rid, (r) => ({ ...r, subjects: r.subjects.map((s) => (s.id === sid ? fn(s) : s)) }));
const mapTopic = (rid: string, sid: string, tid: string, fn: (t: Topic) => Topic) => mapSubject(rid, sid, (s) => ({ ...s, topics: s.topics.map((t) => (t.id === tid ? fn(t) : t)) }));

function InlineAdd({ placeholder, onAdd, label }: { placeholder: string; onAdd: (v: string) => void; label: string }) {
  const [v, setV] = useState('');
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!v.trim()) return;
        onAdd(v.trim());
        setV('');
      }}
    >
      <input className="input h-8 text-sm" placeholder={placeholder} value={v} maxLength={200} onChange={(e) => setV(e.target.value)} aria-label={label} />
      <button type="submit" className="btn-ghost h-8 shrink-0 text-xs">
        <Plus size={13} /> Add
      </button>
    </form>
  );
}

export function LearningPage() {
  const { roadmaps } = useStore('learning');
  const [selected, setSelected] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Roadmap | null>(null);
  const current = roadmaps.find((r) => r.id === selected) ?? roadmaps[0];

  return (
    <>
      <PageHeader icon={<GraduationCap size={26} />} title="Learning roadmaps" subtitle="Subjects, topics and milestones as checklists, with notes and resource links." />
      <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
        <Panel title="Roadmaps">
          <ul className="mb-4 space-y-2">
            {roadmaps.length === 0 && <li className="text-sm text-faint">Create your first roadmap, e.g. “System Design” or “Web Development”.</li>}
            {roadmaps.map((r) => {
              const p = roadmapProgress(r);
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => setSelected(r.id)} className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${current?.id === r.id ? 'border-accent/50 bg-accent/10' : 'border-line hover:bg-elev'}`}>
                    <span className="flex justify-between">
                      <span className="truncate font-medium">{r.title}</span>
                      <span className="tabular-nums text-xs text-muted">{p.percent}%</span>
                    </span>
                    <Progress className="mt-1.5 h-1" value={p.done} max={p.total || 1} label={`${r.title} progress`} />
                  </button>
                </li>
              );
            })}
          </ul>
          <InlineAdd
            label="New roadmap"
            placeholder="New roadmap…"
            onAdd={(title) => {
              const id = uid('rm');
              save((s) => ({ roadmaps: [...s.roadmaps, { id, title, description: '', createdAt: Date.now(), subjects: [] }] }));
              setSelected(id);
            }}
          />
        </Panel>
        {current ? (
          <RoadmapView roadmap={current} onDelete={() => setDeleting(current)} />
        ) : (
          <Panel>
            <Empty icon={<GraduationCap size={28} />} title="No roadmap selected">
              Roadmaps help you plan what to learn and see your progress.
            </Empty>
          </Panel>
        )}
      </div>
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete roadmap?"
        message={`"${deleting?.title}" and all its topics, notes and links will be removed.`}
        danger
        confirmLabel="Delete"
        onConfirm={() => deleting && save((s) => ({ roadmaps: s.roadmaps.filter((r) => r.id !== deleting.id) }))}
      />
    </>
  );
}

function RoadmapView({ roadmap: r, onDelete }: { roadmap: Roadmap; onDelete: () => void }) {
  const p = roadmapProgress(r);
  return (
    <Panel
      title={r.title}
      right={
        <>
          <span className="text-xs text-muted">
            {p.done}/{p.total} topics · {p.milestonesDone}/{p.milestones} milestones
          </span>
          <button type="button" className="icon-btn h-8 w-8 hover:text-high" aria-label={`Delete roadmap ${r.title}`} onClick={onDelete}>
            <Trash2 size={15} />
          </button>
        </>
      }
    >
      <textarea
        className="input mb-4 h-16 resize-y py-2 text-sm"
        placeholder="Goal or description…"
        value={r.description}
        onChange={(e) => mapRoadmap(r.id, (x) => ({ ...x, description: e.target.value.slice(0, 2000) }))}
        aria-label="Roadmap description"
      />
      <Progress value={p.done} max={p.total || 1} label="Roadmap progress" />
      <div className="mt-5 space-y-4">
        {r.subjects.map((s) => (
          <SubjectView key={s.id} rid={r.id} subject={s} />
        ))}
      </div>
      <div className="mt-5">
        <InlineAdd label="New subject" placeholder="Add a subject (e.g. Databases)…" onAdd={(title) => mapRoadmap(r.id, (x) => ({ ...x, subjects: [...x.subjects, { id: uid('sb'), title, topics: [] }] }))} />
      </div>
    </Panel>
  );
}

function SubjectView({ rid, subject: s }: { rid: string; subject: Subject }) {
  const p = subjectProgress(s);
  const [open, setOpen] = useState(true);
  return (
    <section className="panel p-3">
      <div className="flex items-center gap-2">
        <button type="button" className="icon-btn h-7 w-7" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${s.title}`} onClick={() => setOpen(!open)}>
          {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        </button>
        <h3 className="min-w-0 flex-1 truncate font-medium">{s.title}</h3>
        <span className="text-xs tabular-nums text-muted">
          {p.done}/{p.total}
        </span>
        <button type="button" className="icon-btn h-7 w-7 hover:text-high" aria-label={`Delete subject ${s.title}`} onClick={() => mapRoadmap(rid, (r) => ({ ...r, subjects: r.subjects.filter((x) => x.id !== s.id) }))}>
          <Trash2 size={14} />
        </button>
      </div>
      {open && (
        <div className="mt-2 space-y-1 pl-9">
          {s.topics.map((t) => (
            <TopicRow key={t.id} rid={rid} sid={s.id} topic={t} />
          ))}
          <div className="pt-1">
            <InlineAdd label={`New topic in ${s.title}`} placeholder="Add a topic…" onAdd={(title) => mapSubject(rid, s.id, (x) => ({ ...x, topics: [...x.topics, { id: uid('tp'), title, done: false, doneDate: null, milestone: false, notes: '', resources: [] }] }))} />
          </div>
        </div>
      )}
    </section>
  );
}

function TopicRow({ rid, sid, topic: t }: { rid: string; sid: string; topic: Topic }) {
  const { today } = useClock();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const set = (fn: (t: Topic) => Topic) => mapTopic(rid, sid, t.id, fn);
  return (
    <div className="rounded-lg py-1">
      <div className="flex items-center gap-2.5">
        <Checkbox size="sm" checked={t.done} onChange={() => set((x) => ({ ...x, done: !x.done, doneDate: !x.done ? today : null }))} label={`Mark "${t.title}" ${t.done ? 'not done' : 'done'}`} />
        <button type="button" className={`min-w-0 flex-1 truncate text-left text-sm ${t.done ? 'text-muted line-through' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open}>
          {t.title}
        </button>
        {t.resources.length > 0 && <span className="text-[10px] text-faint">{t.resources.length} links</span>}
        <button type="button" className={`icon-btn h-7 w-7 ${t.milestone ? 'text-accent-ink' : ''}`} aria-pressed={t.milestone} aria-label="Milestone" title="Mark as milestone" onClick={() => set((x) => ({ ...x, milestone: !x.milestone }))}>
          <Flag size={13} />
        </button>
        {!t.done && (
          <button type="button" className="icon-btn h-7 w-7" title="Add to today's tasks" aria-label={`Add "${t.title}" to today's tasks`} onClick={() => addLinkedTask(`Learn: ${t.title}`, { kind: 'learning', refId: rid, itemId: t.id }, today)}>
            <CalendarPlus size={13} />
          </button>
        )}
        <button type="button" className="icon-btn h-7 w-7 hover:text-high" aria-label={`Delete topic ${t.title}`} onClick={() => mapSubject(rid, sid, (s) => ({ ...s, topics: s.topics.filter((x) => x.id !== t.id) }))}>
          <Trash2 size={13} />
        </button>
      </div>
      {open && (
        <div className="ml-8 mt-2 space-y-2">
          <textarea className="input h-20 resize-y py-2 text-sm" placeholder="Notes…" value={t.notes} onChange={(e) => set((x) => ({ ...x, notes: e.target.value }))} aria-label={`Notes for ${t.title}`} />
          <ul className="space-y-1">
            {t.resources.map((res) => (
              <li key={res.id} className="flex items-center gap-2 text-sm">
                <a href={res.url} target="_blank" rel="noreferrer noopener" className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-accent-ink hover:underline">
                  <ExternalLink size={12} /> {res.title}
                </a>
                <button type="button" className="icon-btn h-6 w-6" aria-label={`Remove link ${res.title}`} onClick={() => set((x) => ({ ...x, resources: x.resources.filter((y) => y.id !== res.id) }))}>
                  <Trash2 size={12} />
                </button>
              </li>
            ))}
          </ul>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const url = safeUrl(link);
              if (!url) return toast('Enter an http(s) link.', 'error');
              set((x) => ({ ...x, resources: [...x.resources, { id: uid('rs'), title: new URL(url).hostname + new URL(url).pathname.replace(/\/$/, ''), url }] }));
              setLink('');
            }}
          >
            <input className="input h-8 text-sm" placeholder="Resource link (article, video, docs)…" value={link} onChange={(e) => setLink(e.target.value)} aria-label="Resource link" />
            <button type="submit" className="btn-ghost h-8 shrink-0 text-xs">
              <Plus size={13} /> Link
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
