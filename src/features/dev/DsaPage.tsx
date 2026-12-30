import { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Code2, Download, ExternalLink, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import type { Difficulty, Problem, ProblemStatus } from '../../types';
import { useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { Empty, NumberStepper, PageHeader, Panel, Progress, Stat } from '../../components/ui/kit';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Field, Segmented } from '../../components/ui/controls';
import {
  DIFFICULTY_LABEL, difficultyCounts, dueRevisions, PLATFORMS, type ProblemInput, solvedInWeek, solvedOn, STATUS_LABEL, topicProgress, TOPICS,
  totalSolved,
} from '../../lib/dsa';
import { formatShortDate } from '../../lib/date';
import { safeUrl } from '../../lib/normalize';
import { activityByDate } from '../../lib/activity';
import { activeDays, streakFrom } from '../../lib/streaks';
import { addLinkedTask } from '../tasks/actions';
import { createProblem, editProblem, importStriverSheet, removeProblem, revised, setGoals, setStatus } from './dsaActions';
import { type SheetItem, sheetSteps } from '../../lib/striver';
import { toast } from '../../storage/ui';

const DIFF_CLASS: Record<Difficulty, string> = { easy: 'text-low bg-low/10', medium: 'text-med bg-med/10', hard: 'text-high bg-high/10' };

export function DsaPage() {
  const dsa = useStore('dsa');
  const stats = useStore('stats');
  const projects = useStore('projects');
  const learning = useStore('learning');
  const habits = useStore('habits');
  const { today } = useClock();
  const [editing, setEditing] = useState<Problem | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<Problem | null>(null);
  const [query, setQuery] = useState('');
  const [status, setStatusFilter] = useState<ProblemStatus | 'all'>('all');
  const [diff, setDiff] = useState<Difficulty | 'all'>('all');
  const [topic, setTopic] = useState('all');

  const due = dueRevisions(dsa.problems, today);
  const counts = difficultyCounts(dsa.problems);
  const topics = useMemo(() => topicProgress(dsa.problems), [dsa.problems]);
  const streak = useMemo(() => streakFrom(activeDays(activityByDate({ stats, dsa, projects, learning, habits }), 'coding'), today), [stats, dsa, projects, learning, habits, today]);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dsa.problems.filter(
      (p) =>
        (status === 'all' || p.status === status) &&
        (diff === 'all' || p.difficulty === diff) &&
        (topic === 'all' || p.topics.includes(topic)) &&
        (!q || p.title.toLowerCase().includes(q) || p.notes.toLowerCase().includes(q) || p.platform.toLowerCase().includes(q)),
    );
  }, [dsa.problems, query, status, diff, topic]);

  return (
    <>
      <PageHeader
        icon={<Code2 size={26} />}
        title="DSA tracker"
        subtitle="Log problems, revise them on a spaced schedule (3, 7, 21, 60 days) and track goals by topic."
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={() => setImporting(true)}>
              <Download size={16} /> Import Striver A2Z
            </button>
            <button type="button" className="btn-primary" onClick={() => setEditing('new')}>
              <Plus size={16} /> Add problem
            </button>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Solved" value={totalSolved(dsa.problems)} sub={`${dsa.problems.length} tracked`} />
        <Stat label="Easy" value={counts.easy.solved} sub={`of ${counts.easy.total}`} />
        <Stat label="Medium" value={counts.medium.solved} sub={`of ${counts.medium.total}`} />
        <Stat label="Hard" value={counts.hard.solved} sub={`of ${counts.hard.total}`} />
        <Stat label="Coding streak" value={`${streak.current}d`} sub={`best ${streak.longest}d`} />
        <Stat label="Revisions due" value={due.length} tone={due.length ? 'bad' : undefined} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Panel title="Goals">
          {[
            { label: 'Today', done: solvedOn(dsa, today), goal: dsa.dailyGoal, set: (n: number) => setGoals(n, dsa.weeklyGoal), max: 50 },
            { label: 'This week', done: solvedInWeek(dsa, today), goal: dsa.weeklyGoal, set: (n: number) => setGoals(dsa.dailyGoal, n), max: 300 },
          ].map((g) => (
            <div key={g.label} className="mb-4">
              <div className="mb-1 flex items-center justify-between text-sm">
                <span>
                  {g.label}: <b className="tabular-nums">{g.done}</b> / {g.goal}
                </span>
                <NumberStepper label={`${g.label} goal`} value={g.goal} min={0} max={g.max} onChange={g.set} />
              </div>
              <Progress value={g.done} max={g.goal || 1} label={`${g.label} goal`} />
            </div>
          ))}
          <p className="text-xs text-faint">Only first solves count towards goals; revisions count towards your coding streak.</p>
        </Panel>

        <Panel title="Revise today">
          {due.length === 0 ? (
            <p className="text-sm text-faint">No revisions due. Solved problems come back after 3, 7, 21 and 60 days.</p>
          ) : (
            <ul className="space-y-2">
              {due.map((p) => (
                <li key={p.id} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate" title={p.title}>
                    {p.title}
                    {p.reviewOn && p.reviewOn < today && <span className="text-xs text-high"> · overdue</span>}
                  </span>
                  <button type="button" className="icon-btn h-7 w-7" title="Add to today's tasks" aria-label={`Add "${p.title}" to today's tasks`} onClick={() => addLinkedTask(`Revise: ${p.title}`, { kind: 'dsa', refId: p.id, itemId: null }, today)}>
                    <CalendarPlus size={14} />
                  </button>
                  <button type="button" className="btn-ghost h-7 px-2 text-xs" onClick={() => revised(p.id)}>
                    <RotateCcw size={12} /> Revised
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Topics">
          {topics.length === 0 ? (
            <p className="text-sm text-faint">Tag problems with topics to see your coverage.</p>
          ) : (
            <ul className="max-h-[260px] space-y-2 overflow-y-auto pr-1">
              {topics.map((t) => (
                <li key={t.topic}>
                  <button type="button" className="mb-1 flex w-full justify-between text-xs hover:text-accent-ink" onClick={() => setTopic(topic === t.topic ? 'all' : t.topic)}>
                    <span className={topic === t.topic ? 'text-accent-ink' : ''}>{t.topic}</span>
                    <span className="tabular-nums text-muted">
                      {t.solved}/{t.total}
                    </span>
                  </button>
                  <Progress className="h-1.5" value={t.solved} max={t.total} label={`${t.topic} solved`} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel className="mt-5" title="Problems">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <label className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-line bg-elev/50 px-3">
            <Search size={15} className="text-muted" aria-hidden />
            <input className="h-full min-w-0 flex-1 bg-transparent text-sm focus:outline-none" placeholder="Search problems" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search problems" />
          </label>
          <select className="input h-9 w-auto text-sm" value={status} onChange={(e) => setStatusFilter(e.target.value as ProblemStatus | 'all')} aria-label="Filter by status">
            <option value="all">All statuses</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select className="input h-9 w-auto text-sm" value={diff} onChange={(e) => setDiff(e.target.value as Difficulty | 'all')} aria-label="Filter by difficulty">
            <option value="all">All difficulties</option>
            {Object.entries(DIFFICULTY_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select className="input h-9 w-auto text-sm" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Filter by topic">
            <option value="all">All topics</option>
            {topics.map((t) => (
              <option key={t.topic} value={t.topic}>
                {t.topic}
              </option>
            ))}
          </select>
        </div>
        {list.length === 0 ? (
          <Empty icon={<Code2 size={26} />} title={dsa.problems.length ? 'No problems match the filters.' : 'No problems yet.'}>
            Add the problems you solve or plan to solve. Nothing is fetched from coding platforms; you stay in control of your data.
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-faint">
                  <th className="py-2 font-medium">Problem</th>
                  <th className="py-2 font-medium">Difficulty</th>
                  <th className="py-2 font-medium">Topics</th>
                  <th className="py-2 font-medium">Status</th>
                  <th className="py-2 font-medium">Next revision</th>
                  <th className="py-2 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {list.map((p) => (
                  <tr key={p.id}>
                    <td className="max-w-[260px] py-2 pr-3">
                      <div className="flex items-center gap-1.5">
                        {p.url ? (
                          <a href={p.url} target="_blank" rel="noreferrer noopener" className="truncate hover:text-accent-ink">
                            {p.title}
                          </a>
                        ) : (
                          <span className="truncate">{p.title}</span>
                        )}
                        {p.solutionUrl && (
                          <a href={p.solutionUrl} target="_blank" rel="noreferrer noopener" className="text-faint hover:text-accent-ink" title="Solution" aria-label={`Solution for ${p.title}`}>
                            <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                      <div className="text-xs text-faint">{p.platform}</div>
                    </td>
                    <td className="py-2">
                      <span className={`chip ${DIFF_CLASS[p.difficulty]}`}>{DIFFICULTY_LABEL[p.difficulty]}</span>
                    </td>
                    <td className="max-w-[200px] py-2 text-xs text-muted">
                      <span className="line-clamp-2">{p.topics.join(', ') || '—'}</span>
                    </td>
                    <td className="py-2">
                      <select className="input h-8 w-[120px] py-0 text-xs" value={p.status} onChange={(e) => setStatus(p.id, e.target.value as ProblemStatus)} aria-label={`Status of ${p.title}`}>
                        {Object.entries(STATUS_LABEL).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 text-xs text-muted">{p.reviewOn ? formatShortDate(p.reviewOn) : p.solvedDate ? 'done' : '—'}</td>
                    <td className="py-2 text-right">
                      <button type="button" className="icon-btn h-7 w-7" title="Add to today's tasks" aria-label={`Add "${p.title}" to today's tasks`} onClick={() => addLinkedTask(p.solvedDate ? `Revise: ${p.title}` : `Solve: ${p.title}`, { kind: 'dsa', refId: p.id, itemId: null }, today)}>
                        <CalendarPlus size={14} />
                      </button>
                      <button type="button" className="icon-btn h-7 w-7" aria-label={`Edit ${p.title}`} onClick={() => setEditing(p)}>
                        <Pencil size={14} />
                      </button>
                      <button type="button" className="icon-btn h-7 w-7 hover:text-high" aria-label={`Delete ${p.title}`} onClick={() => setDeleting(p)}>
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {importing && <SheetImporter onClose={() => setImporting(false)} />}
      {editing && <ProblemEditor problem={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete problem?"
        message={`"${deleting?.title}" will be removed. Your streak history is kept.`}
        confirmLabel="Delete"
        danger
        onConfirm={() => deleting && removeProblem(deleting.id)}
      />
    </>
  );
}

function ProblemEditor({ problem, onClose }: { problem: Problem | null; onClose: () => void }) {
  const [f, setF] = useState<ProblemInput>(
    problem
      ? { title: problem.title, url: problem.url, platform: problem.platform, difficulty: problem.difficulty, topics: problem.topics, status: problem.status, notes: problem.notes, solutionUrl: problem.solutionUrl }
      : { title: '', url: '', platform: 'LeetCode', difficulty: 'medium', topics: [], status: 'todo', notes: '', solutionUrl: '' },
  );
  const [custom, setCustom] = useState('');
  const [error, setError] = useState('');
  const allTopics = Array.from(new Set([...TOPICS, ...f.topics]));
  const toggle = (t: string) => setF({ ...f, topics: f.topics.includes(t) ? f.topics.filter((x) => x !== t) : [...f.topics, t] });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.title.trim()) return setError('Give the problem a title.');
    const input = { ...f, url: safeUrl(f.url), solutionUrl: safeUrl(f.solutionUrl) };
    if (f.url && !input.url) return setError('The problem link must be an http(s) URL.');
    if (f.solutionUrl && !input.solutionUrl) return setError('The solution link must be an http(s) URL.');
    if (problem) editProblem(problem.id, input);
    else createProblem(input);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={problem ? 'Edit problem' : 'Add problem'}
      width="max-w-xl"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="problem-form" className="btn-primary">
            Save
          </button>
        </>
      }
    >
      <form id="problem-form" onSubmit={submit} className="space-y-4">
        <Field label="Title">
          <input className="input" value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Two Sum" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Platform">
            <select className="input" value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value })}>
              {Array.from(new Set([...PLATFORMS, f.platform])).map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as ProblemStatus })}>
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div>
          <span className="label">Difficulty</span>
          <Segmented<Difficulty>
            label="Difficulty"
            value={f.difficulty}
            onChange={(difficulty) => setF({ ...f, difficulty })}
            options={(['easy', 'medium', 'hard'] as const).map((d) => ({ value: d, label: DIFFICULTY_LABEL[d] }))}
          />
        </div>
        <div>
          <span className="label">Topics</span>
          <div className="flex flex-wrap gap-1.5">
            {allTopics.map((t) => (
              <button key={t} type="button" aria-pressed={f.topics.includes(t)} onClick={() => toggle(t)} className={`chip border ${f.topics.includes(t) ? 'border-accent/40 bg-accent/15 text-accent-ink' : 'border-line text-muted hover:text-ink'}`}>
                {t}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input className="input h-8 text-sm" placeholder="Custom topic" value={custom} maxLength={40} onChange={(e) => setCustom(e.target.value)} aria-label="Custom topic" />
            <button
              type="button"
              className="btn-ghost h-8 text-xs"
              onClick={() => {
                const t = custom.trim();
                if (t && !f.topics.includes(t)) setF({ ...f, topics: [...f.topics, t] });
                setCustom('');
              }}
            >
              Add
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Problem link">
            <input className="input" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://leetcode.com/problems/…" />
          </Field>
          <Field label="Solution link">
            <input className="input" value={f.solutionUrl} onChange={(e) => setF({ ...f, solutionUrl: e.target.value })} placeholder="https://github.com/…" />
          </Field>
        </div>
        <Field label="Notes">
          <textarea className="input h-28 resize-y py-2" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Approach, complexity, pitfalls…" />
        </Field>
        {error && <p className="text-sm text-high">{error}</p>}
      </form>
    </Modal>
  );
}

/** Imports Striver's A2Z sheet (bundled with the extension, no network) as "To do" problems. */
function SheetImporter({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<SheetItem[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    void import('../../data/striver-a2z.json').then((m) => {
      const data = m.default as SheetItem[];
      setItems(data);
      setPicked([...new Set(data.map((i) => i.step))]);
    });
  }, []);
  const steps = items ? sheetSteps(items) : [];
  const total = steps.filter((s) => picked.includes(s.step)).reduce((n, s) => n + s.count, 0);
  const toggle = (step: string) => setPicked((p) => (p.includes(step) ? p.filter((x) => x !== step) : [...p, step]));
  const run = () => {
    if (!items) return;
    const r = importStriverSheet(items, picked);
    toast(`Added ${r.added} problems${r.skipped ? `, skipped ${r.skipped} already tracked` : ''}.`);
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Import Striver's A2Z sheet"
      width="max-w-lg"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" disabled={!total} onClick={run}>
            Add {total} problems
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-muted">Problems are added as "To do" with their topic, difficulty and LeetCode link. Anything you already track is skipped.</p>
      {!items ? (
        <p className="text-sm text-faint">Loading…</p>
      ) : (
        <>
          <div className="mb-2 flex gap-2 text-xs">
            <button type="button" className="btn-ghost h-7 px-2" onClick={() => setPicked(steps.map((s) => s.step))}>
              Select all
            </button>
            <button type="button" className="btn-ghost h-7 px-2" onClick={() => setPicked([])}>
              Clear
            </button>
          </div>
          <ul className="grid max-h-[320px] grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
            {steps.map((s) => (
              <li key={s.step}>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-elev/50">
                  <input type="checkbox" checked={picked.includes(s.step)} onChange={() => toggle(s.step)} />
                  <span className="min-w-0 flex-1 truncate">{s.step}</span>
                  <span className="text-xs tabular-nums text-faint">{s.count}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
