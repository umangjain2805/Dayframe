import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Briefcase, CalendarClock, ExternalLink, KanbanSquare, Plus, Search, Table2 } from 'lucide-react';
import type { Application, AppStatus } from '../../types';
import { setKey, useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { NumberStepper, PageHeader, Panel, Progress, Stat } from '../../components/ui/kit';
import { Segmented } from '../../components/ui/controls';
import {
  appliedInWeek, type AppFilter, filterApps, funnel, moveApp, responseRate, type SortKey, STATUS_LABEL, STATUS_ORDER, statusCounts, upcomingItems,
  weeklyApplied,
} from '../../lib/internships';
import { formatShortDate } from '../../lib/date';
import { formatTime } from '../../lib/date';
import { AppEditor } from './AppEditor';
import { StackedBars } from '../charts/Charts';

const DRAG = 'application/x-dayframe-app';
const STATUS_DOT: Record<AppStatus, string> = {
  saved: 'bg-faint',
  applied: 'bg-accent/70',
  oa: 'bg-med',
  interview: 'bg-accent',
  offer: 'bg-low',
  rejected: 'bg-high/70',
};

export function InternshipsPage() {
  const state = useStore('internships');
  const clock24h = useStore('settings').clock24h;
  const accent = useStore('settings').accent;
  const { today } = useClock();
  const [view, setView] = useState<'kanban' | 'table'>('kanban');
  const [editing, setEditing] = useState<{ app: Application | null; status?: AppStatus } | null>(null);
  const [filter, setFilter] = useState<AppFilter>({ query: '', statuses: [], sort: 'updated', dir: 'desc' });
  const list = useMemo(() => filterApps(state.apps, filter), [state.apps, filter]);
  const counts = statusCounts(state.apps);
  const reached = funnel(state.apps);
  const rate = responseRate(state.apps);
  const thisWeek = appliedInWeek(state.apps, today);
  const upcoming = upcomingItems(state.apps, today, 14);
  const weekly = weeklyApplied(state.apps, today, 8).map((w) => ({ label: formatShortDate(w.week).split(', ')[1], applied: w.count }));

  const toggleStatus = (s: AppStatus) => setFilter((f) => ({ ...f, statuses: f.statuses.includes(s) ? f.statuses.filter((x) => x !== s) : [...f.statuses, s] }));
  const sortBy = (sort: SortKey) => setFilter((f) => ({ ...f, sort, dir: f.sort === sort && f.dir === 'desc' ? 'asc' : 'desc' }));

  return (
    <>
      <PageHeader
        icon={<Briefcase size={26} />}
        title="Internships"
        subtitle="Applications, assessments and interviews in one pipeline. Interviews and deadlines show up in Today's agenda."
        actions={
          <>
            <Segmented
              label="View"
              value={view}
              onChange={setView}
              options={[
                { value: 'kanban', label: <span className="flex items-center gap-1.5"><KanbanSquare size={14} /> Board</span> },
                { value: 'table', label: <span className="flex items-center gap-1.5"><Table2 size={14} /> Table</span> },
              ]}
            />
            <button type="button" className="btn-primary" onClick={() => setEditing({ app: null })}>
              <Plus size={16} /> Add application
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Applications" value={state.apps.filter((a) => a.status !== 'saved').length} sub={`${counts.saved} saved`} />
        <Stat label="This week" value={`${thisWeek}/${state.weeklyGoal}`} sub="applied vs goal" tone={state.weeklyGoal && thisWeek >= state.weeklyGoal ? 'good' : undefined} />
        <Stat label="Response rate" value={rate === null ? '—' : `${Math.round(rate * 100)}%`} sub="OA, interview, offer or reply" />
        <Stat label="Reached interview" value={reached.interview} />
        <Stat label="Offers" value={counts.offer} tone={counts.offer ? 'good' : undefined} />
        <Stat label="Rejected" value={counts.rejected} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Panel title="Upcoming">
          {upcoming.length === 0 ? (
            <p className="text-sm text-faint">No interviews, deadlines or follow-ups in the next two weeks.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {upcoming.map((u) => (
                <li key={u.key}>
                  <button type="button" className="flex w-full items-center gap-2 text-left hover:text-accent-ink" onClick={() => setEditing({ app: state.apps.find((a) => a.id === u.appId) ?? null })}>
                    <CalendarClock size={13} className={u.kind === 'interview' ? 'text-accent-ink' : u.daysLeft < 0 ? 'text-high' : 'text-muted'} />
                    <span className="w-24 shrink-0 text-xs tabular-nums text-muted">
                      {u.daysLeft === 0 ? 'Today' : u.daysLeft < 0 ? `${-u.daysLeft}d overdue` : formatShortDate(u.date)}
                      {u.time ? ` ${formatTime(u.time, clock24h)}` : ''}
                    </span>
                    <span className="min-w-0 truncate">{u.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Weekly goal">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span>
              <b className="tabular-nums">{thisWeek}</b> applied this week
            </span>
            <NumberStepper label="Weekly application goal" value={state.weeklyGoal} min={0} max={200} onChange={(weeklyGoal) => setKey('internships', (s) => ({ ...s, weeklyGoal }))} />
          </div>
          <Progress value={thisWeek} max={state.weeklyGoal || 1} label="Weekly application goal" />
          <div className="mt-4">
            <StackedBars data={weekly} series={[{ key: 'applied', label: 'Applied', color: accent }]} height={130} />
          </div>
        </Panel>
        <Panel title="Pipeline">
          <ul className="space-y-2">
            {STATUS_ORDER.map((s) => (
              <li key={s} className="text-sm">
                <div className="mb-1 flex justify-between text-xs">
                  <span className="flex items-center gap-1.5">
                    <span className={`h-2 w-2 rounded-full ${STATUS_DOT[s]}`} aria-hidden /> {STATUS_LABEL[s]}
                  </span>
                  <span className="tabular-nums text-muted">
                    {counts[s]} now · {reached[s]} reached
                  </span>
                </div>
                <Progress className="h-1.5" value={reached[s]} max={Math.max(1, state.apps.length)} label={`${STATUS_LABEL[s]} reached`} />
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel className="mt-5">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <label className="flex h-9 min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-line bg-elev/50 px-3">
            <Search size={15} className="text-muted" aria-hidden />
            <input className="h-full min-w-0 flex-1 bg-transparent text-sm focus:outline-none" placeholder="Search company, role, location, notes" value={filter.query} onChange={(e) => setFilter({ ...filter, query: e.target.value })} aria-label="Search applications" />
          </label>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by status">
            {STATUS_ORDER.map((s) => (
              <button key={s} type="button" aria-pressed={filter.statuses.includes(s)} onClick={() => toggleStatus(s)} className={`chip border ${filter.statuses.includes(s) ? 'border-accent/40 bg-accent/15 text-accent-ink' : 'border-line text-muted'}`}>
                {STATUS_LABEL[s]} {counts[s]}
              </button>
            ))}
          </div>
          {view === 'kanban' && (
            <select className="input h-9 w-auto text-sm" value={filter.sort} onChange={(e) => setFilter({ ...filter, sort: e.target.value as SortKey })} aria-label="Sort cards by">
              <option value="updated">Recently updated</option>
              <option value="deadline">Deadline</option>
              <option value="company">Company</option>
              <option value="applied">Applied date</option>
            </select>
          )}
        </div>
        {view === 'kanban' ? (
          <Kanban apps={list} today={today} onOpen={(app) => setEditing({ app })} onAdd={(status) => setEditing({ app: null, status })} visible={filter.statuses.length ? filter.statuses : STATUS_ORDER} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-faint">
                  {(
                    [
                      ['company', 'Company'],
                      ['status', 'Status'],
                      ['applied', 'Applied'],
                      ['deadline', 'Deadline'],
                      ['updated', 'Updated'],
                    ] as [SortKey, string][]
                  ).map(([k, l]) => (
                    <th key={k} className="py-2 font-medium">
                      <button type="button" className="flex items-center gap-1 uppercase hover:text-ink" onClick={() => sortBy(k)} aria-sort={filter.sort === k ? (filter.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                        {l} {filter.sort === k && (filter.dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                      </button>
                    </th>
                  ))}
                  <th className="py-2 font-medium">Location</th>
                  <th className="py-2 font-medium">Next</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {list.map((a) => {
                  const next = upcomingItems([a], today, 60)[0];
                  return (
                    <tr key={a.id} className="cursor-pointer hover:bg-elev/40" onClick={() => setEditing({ app: a })}>
                      <td className="py-2 pr-3">
                        <div className="flex items-center gap-1.5 font-medium">
                          {a.company}
                          {a.link && (
                            <a href={a.link} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()} className="text-faint hover:text-accent-ink" aria-label={`Open ${a.company} application`}>
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                        <div className="text-xs text-muted">{a.role}</div>
                      </td>
                      <td className="py-2">
                        <span className="flex items-center gap-1.5 text-xs">
                          <span className={`h-2 w-2 rounded-full ${STATUS_DOT[a.status]}`} aria-hidden /> {STATUS_LABEL[a.status]}
                        </span>
                      </td>
                      <td className="py-2 text-xs text-muted">{a.appliedDate ? formatShortDate(a.appliedDate) : '—'}</td>
                      <td className={`py-2 text-xs ${a.deadline && a.deadline < today && a.status === 'saved' ? 'text-high' : 'text-muted'}`}>{a.deadline ? formatShortDate(a.deadline) : '—'}</td>
                      <td className="py-2 text-xs text-muted">{new Date(a.updatedAt).toLocaleDateString()}</td>
                      <td className="py-2 text-xs text-muted">{a.location || '—'}</td>
                      <td className="max-w-[200px] truncate py-2 text-xs text-muted">{next ? `${next.title.split(':')[0]} · ${formatShortDate(next.date)}` : '—'}</td>
                    </tr>
                  );
                })}
                {list.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-sm text-faint">
                      No applications match.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {editing && <AppEditor app={editing.app} initialStatus={editing.status} onClose={() => setEditing(null)} />}
    </>
  );
}

function Kanban({ apps, today, onOpen, onAdd, visible }: { apps: Application[]; today: string; onOpen: (a: Application) => void; onAdd: (s: AppStatus) => void; visible: AppStatus[] }) {
  const [over, setOver] = useState<AppStatus | null>(null);
  const drop = (status: AppStatus, e: React.DragEvent, beforeId?: string) => {
    e.preventDefault();
    e.stopPropagation();
    setOver(null);
    const id = e.dataTransfer.getData(DRAG);
    if (id) setKey('internships', (s) => moveApp(s, id, status, today, Date.now(), beforeId));
  };
  return (
    <div className="grid gap-3 overflow-x-auto pb-2" style={{ gridTemplateColumns: `repeat(${visible.length}, minmax(220px, 1fr))` }}>
      {visible.map((status) => {
        const col = apps.filter((a) => a.status === status);
        return (
          <section
            key={status}
            aria-label={STATUS_LABEL[status]}
            className={`flex min-h-[260px] flex-col rounded-xl border p-2 transition-colors ${over === status ? 'border-accent/60 bg-accent/5' : 'border-line bg-elev/30'}`}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG)) return;
              e.preventDefault();
              setOver(status);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => drop(status, e)}
          >
            <header className="mb-2 flex items-center justify-between px-1.5">
              <h3 className="flex items-center gap-2 text-sm font-medium">
                <span className={`h-2 w-2 rounded-full ${STATUS_DOT[status]}`} aria-hidden /> {STATUS_LABEL[status]}
                <span className="text-xs font-normal text-faint">{col.length}</span>
              </h3>
              <button type="button" className="icon-btn h-7 w-7" aria-label={`Add to ${STATUS_LABEL[status]}`} onClick={() => onAdd(status)}>
                <Plus size={14} />
              </button>
            </header>
            <ul className="flex flex-1 flex-col gap-2">
              {col.map((a) => {
                const next = a.interviews.filter((i) => i.date >= today).sort((x, y) => x.date.localeCompare(y.date))[0];
                return (
                  <li
                    key={a.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(DRAG, a.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => e.dataTransfer.types.includes(DRAG) && e.preventDefault()}
                    onDrop={(e) => drop(status, e, a.id)}
                  >
                    <button
                      type="button"
                      className="w-full cursor-grab rounded-lg border border-line bg-card px-3 py-2 text-left shadow-sm transition hover:border-accent/40 active:cursor-grabbing"
                      onClick={() => onOpen(a)}
                      onKeyDown={(e) => {
                        // Keyboard alternative to drag-and-drop: Alt+←/→ moves between columns.
                        if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
                        e.preventDefault();
                        const i = STATUS_ORDER.indexOf(a.status) + (e.key === 'ArrowLeft' ? -1 : 1);
                        if (STATUS_ORDER[i]) setKey('internships', (s) => moveApp(s, a.id, STATUS_ORDER[i], today));
                      }}
                      aria-label={`${a.company} ${a.role}. Alt+arrow keys move between columns.`}
                    >
                      <div className="truncate text-sm font-medium">{a.company}</div>
                      {a.role && <div className="truncate text-xs text-muted">{a.role}</div>}
                      <div className="mt-1 flex flex-wrap gap-x-2 text-[11px] text-faint">
                        {a.location && <span>{a.location}</span>}
                        {a.deadline && a.status === 'saved' && <span className={a.deadline < today ? 'text-high' : ''}>Due {formatShortDate(a.deadline)}</span>}
                        {next && <span className="text-accent-ink">Interview {formatShortDate(next.date)}</span>}
                        {a.followUp && a.followUp <= today && a.status !== 'offer' && a.status !== 'rejected' && <span className="text-med">Follow up</span>}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
