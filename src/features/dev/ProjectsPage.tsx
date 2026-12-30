import { useState } from 'react';
import { CalendarPlus, FolderGit2, Github, Plus, Trash2 } from 'lucide-react';
import type { Project, ProjectsState, ProjectStatus } from '../../types';
import { setKey, useStore } from '../../storage/store';
import { toast } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { Empty, PageHeader, Panel, Progress } from '../../components/ui/kit';
import { Checkbox, Field } from '../../components/ui/controls';
import { ConfirmDialog } from '../../components/ui/Modal';
import { projectProgress, PROJECT_STATUS_LABEL, upcomingDeadlines } from '../../lib/projects';
import { formatShortDate, isDateKey } from '../../lib/date';
import { uid } from '../../lib/id';
import { safeUrl } from '../../lib/normalize';
import { addLinkedTask } from '../tasks/actions';

const save = (fn: (s: ProjectsState) => ProjectsState) => setKey('projects', fn);
const mapProject = (id: string, fn: (p: Project) => Project) => save((s) => ({ items: s.items.map((p) => (p.id === id ? fn(p) : p)) }));

const STATUS_CLASS: Record<ProjectStatus, string> = {
  planning: 'bg-elev text-muted',
  active: 'bg-accent/15 text-accent-ink',
  paused: 'bg-med/15 text-med',
  done: 'bg-low/15 text-low',
};

export function ProjectsPage() {
  const projects = useStore('projects');
  const { today } = useClock();
  const [selected, setSelected] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<Project | null>(null);
  const current = projects.items.find((p) => p.id === selected) ?? projects.items[0];
  const deadlines = upcomingDeadlines(projects, today, 21);

  return (
    <>
      <PageHeader icon={<FolderGit2 size={26} />} title="Projects" subtitle="Milestones, tasks, deadlines and repositories for your personal projects." />
      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        <div className="space-y-5">
          <Panel title="All projects">
            <ul className="mb-4 space-y-2">
              {projects.items.length === 0 && <li className="text-sm text-faint">No projects yet.</li>}
              {projects.items.map((p) => {
                const pr = projectProgress(p);
                return (
                  <li key={p.id}>
                    <button type="button" onClick={() => setSelected(p.id)} className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${current?.id === p.id ? 'border-accent/50 bg-accent/10' : 'border-line hover:bg-elev'}`}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium">{p.name}</span>
                        <span className={`chip ${STATUS_CLASS[p.status]}`}>{PROJECT_STATUS_LABEL[p.status]}</span>
                      </span>
                      <Progress className="mt-1.5 h-1" value={pr.done} max={pr.total || 1} label={`${p.name} progress`} />
                      {p.deadline && <span className="mt-1 block text-[11px] text-faint">Due {formatShortDate(p.deadline)}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!name.trim()) return;
                const id = uid('pj');
                save((s) => ({ items: [...s.items, { id, name: name.trim(), description: '', repoUrl: '', status: 'active', deadline: null, createdAt: Date.now(), milestones: [], tasks: [] }] }));
                setSelected(id);
                setName('');
              }}
            >
              <input className="input h-9 text-sm" placeholder="New project…" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} aria-label="New project name" />
              <button type="submit" className="btn-ghost h-9 shrink-0 text-sm">
                <Plus size={14} />
              </button>
            </form>
          </Panel>
          <Panel title="Upcoming deadlines">
            {deadlines.length === 0 ? (
              <p className="text-sm text-faint">Nothing due in the next 3 weeks.</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {deadlines.map((d) => (
                  <li key={d.key} className="flex items-center gap-2">
                    <span className={`w-16 shrink-0 text-xs tabular-nums ${d.daysLeft < 0 ? 'text-high' : d.daysLeft <= 2 ? 'text-med' : 'text-muted'}`}>
                      {d.daysLeft < 0 ? `${-d.daysLeft}d late` : d.daysLeft === 0 ? 'today' : `in ${d.daysLeft}d`}
                    </span>
                    <span className="min-w-0 truncate">{d.kind === 'project' ? d.title : `${d.projectName}: ${d.title}`}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        {current ? (
          <ProjectView key={current.id} project={current} onDelete={() => setDeleting(current)} />
        ) : (
          <Panel>
            <Empty icon={<FolderGit2 size={28} />} title="Track a project">
              Add milestones and tasks, link the GitHub repository and set deadlines.
            </Empty>
          </Panel>
        )}
      </div>
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete project?"
        message={`"${deleting?.name}" with its milestones and tasks will be removed.`}
        danger
        confirmLabel="Delete"
        onConfirm={() => deleting && save((s) => ({ items: s.items.filter((p) => p.id !== deleting.id) }))}
      />
    </>
  );
}

function ProjectView({ project: p, onDelete }: { project: Project; onDelete: () => void }) {
  const { today } = useClock();
  const [repo, setRepo] = useState(p.repoUrl);
  const [task, setTask] = useState({ title: '', due: '' });
  const [ms, setMs] = useState({ title: '', due: '' });
  const pr = projectProgress(p);
  const set = (fn: (p: Project) => Project) => mapProject(p.id, fn);

  return (
    <Panel
      title={p.name}
      right={
        <>
          {p.repoUrl && (
            <a href={p.repoUrl} target="_blank" rel="noreferrer noopener" className="btn-ghost h-8 text-xs">
              <Github size={14} /> Repository
            </a>
          )}
          <button type="button" className="icon-btn h-8 w-8 hover:text-high" aria-label={`Delete project ${p.name}`} onClick={onDelete}>
            <Trash2 size={15} />
          </button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Status">
          <select className="input" value={p.status} onChange={(e) => set((x) => ({ ...x, status: e.target.value as ProjectStatus }))}>
            {Object.entries(PROJECT_STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Deadline">
          <input type="date" className="input" value={p.deadline ?? ''} onChange={(e) => set((x) => ({ ...x, deadline: isDateKey(e.target.value) ? e.target.value : null }))} />
        </Field>
        <Field label="GitHub repository">
          <input
            className="input"
            value={repo}
            placeholder="https://github.com/you/repo"
            onChange={(e) => setRepo(e.target.value)}
            onBlur={() => {
              const url = safeUrl(repo);
              if (repo && !url) return toast('Enter an http(s) link.', 'error');
              set((x) => ({ ...x, repoUrl: url }));
            }}
          />
        </Field>
      </div>
      <textarea className="input mt-3 h-20 resize-y py-2 text-sm" placeholder="What is it, what does done look like?" value={p.description} onChange={(e) => set((x) => ({ ...x, description: e.target.value.slice(0, 5000) }))} aria-label="Project description" />
      <div className="mt-4 flex items-center gap-3">
        <Progress className="h-2 flex-1" value={pr.done} max={pr.total || 1} label="Project progress" />
        <span className="text-sm tabular-nums text-muted">{pr.percent}%</span>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-medium">Milestones</h3>
          <ul className="space-y-1.5">
            {p.milestones.map((m) => (
              <li key={m.id} className="flex items-center gap-2.5 text-sm">
                <Checkbox size="sm" checked={m.done} onChange={() => set((x) => ({ ...x, milestones: x.milestones.map((y) => (y.id === m.id ? { ...y, done: !y.done } : y)) }))} label={`Milestone "${m.title}" done`} />
                <span className={`min-w-0 flex-1 truncate ${m.done ? 'text-muted line-through' : ''}`}>{m.title}</span>
                {m.due && <span className={`text-xs ${!m.done && m.due < today ? 'text-high' : 'text-faint'}`}>{formatShortDate(m.due)}</span>}
                <button type="button" className="icon-btn h-6 w-6 hover:text-high" aria-label={`Delete milestone ${m.title}`} onClick={() => set((x) => ({ ...x, milestones: x.milestones.filter((y) => y.id !== m.id) }))}>
                  <Trash2 size={12} />
                </button>
              </li>
            ))}
          </ul>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!ms.title.trim()) return;
              set((x) => ({ ...x, milestones: [...x.milestones, { id: uid('ms'), title: ms.title.trim(), due: isDateKey(ms.due) ? ms.due : null, done: false }] }));
              setMs({ title: '', due: '' });
            }}
          >
            <input className="input h-8 text-sm" placeholder="Milestone…" value={ms.title} onChange={(e) => setMs({ ...ms, title: e.target.value })} aria-label="New milestone" />
            <input type="date" className="input h-8 w-[140px] text-sm" value={ms.due} onChange={(e) => setMs({ ...ms, due: e.target.value })} aria-label="Milestone due date" />
            <button type="submit" className="btn-ghost h-8 shrink-0 text-xs">
              <Plus size={13} />
            </button>
          </form>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-medium">Tasks</h3>
          <ul className="space-y-1.5">
            {p.tasks.map((t) => (
              <li key={t.id} className="flex items-center gap-2.5 text-sm">
                <Checkbox size="sm" checked={t.done} onChange={() => set((x) => ({ ...x, tasks: x.tasks.map((y) => (y.id === t.id ? { ...y, done: !y.done, doneDate: !y.done ? today : null } : y)) }))} label={`Task "${t.title}" done`} />
                <span className={`min-w-0 flex-1 truncate ${t.done ? 'text-muted line-through' : ''}`}>{t.title}</span>
                {t.due && <span className={`text-xs ${!t.done && t.due < today ? 'text-high' : 'text-faint'}`}>{formatShortDate(t.due)}</span>}
                {!t.done && (
                  <button type="button" className="icon-btn h-6 w-6" title="Add to today's tasks" aria-label={`Add "${t.title}" to today's tasks`} onClick={() => addLinkedTask(`${p.name}: ${t.title}`, { kind: 'project', refId: p.id, itemId: t.id }, today)}>
                    <CalendarPlus size={12} />
                  </button>
                )}
                <button type="button" className="icon-btn h-6 w-6 hover:text-high" aria-label={`Delete task ${t.title}`} onClick={() => set((x) => ({ ...x, tasks: x.tasks.filter((y) => y.id !== t.id) }))}>
                  <Trash2 size={12} />
                </button>
              </li>
            ))}
          </ul>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!task.title.trim()) return;
              set((x) => ({ ...x, tasks: [...x.tasks, { id: uid('pt'), title: task.title.trim(), done: false, doneDate: null, due: isDateKey(task.due) ? task.due : null }] }));
              setTask({ title: '', due: '' });
            }}
          >
            <input className="input h-8 text-sm" placeholder="Task…" value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} aria-label="New project task" />
            <input type="date" className="input h-8 w-[140px] text-sm" value={task.due} onChange={(e) => setTask({ ...task, due: e.target.value })} aria-label="Task due date" />
            <button type="submit" className="btn-ghost h-8 shrink-0 text-xs">
              <Plus size={13} />
            </button>
          </form>
        </div>
      </div>
    </Panel>
  );
}
