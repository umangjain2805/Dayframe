import { useState } from 'react';
import type { StrictBox, UnlockRules } from '../../types';
import { KeyRound, Plus } from 'lucide-react';
import { useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { DomainList, NumberStepper, PageHeader, Panel, StrictNotice } from '../../components/ui/kit';
import { Switch } from '../../components/ui/controls';
import { effectiveBox } from '../../lib/strict';
import { tasksForDate } from '../../lib/tasks';
import { changeUnlock, desiredValue } from '../restrictions/actions';
import { createTask, setMandatory } from '../tasks/actions';
import { UnlockBadge, UnlockRequirements } from './UnlockStatusView';
import { useUnlockStatus } from './useUnlockStatus';
import { SiteAccessBanner } from '../settings/SiteAccess';

function describe(box: StrictBox<UnlockRules>, today: string): string | null {
  if (!box.pending || box.pending.effectiveDate <= today) return null;
  const cur = effectiveBox(box, today);
  const p = box.pending;
  const parts: string[] = [];
  if (cur.value.enabled !== p.value.enabled) parts.push(p.value.enabled ? 'turning on' : 'turning off');
  const removed = cur.value.sites.filter((s) => !p.value.sites.includes(s));
  if (removed.length) parts.push(`unlocking ${removed.join(', ')}`);
  if (cur.value.requireMandatory !== p.value.requireMandatory) parts.push('not requiring mandatory tasks');
  if (cur.value.minTasks !== p.value.minTasks) parts.push(`minimum tasks ${cur.value.minTasks} → ${p.value.minTasks}`);
  if (cur.value.minFocusMin !== p.value.minFocusMin) parts.push(`focus minutes ${cur.value.minFocusMin} → ${p.value.minFocusMin}`);
  if (cur.strict !== p.strict) parts.push('leaving strict mode');
  return parts.length ? parts.join(', ') : null;
}

export function UnlockPage() {
  const settings = useStore('settings');
  const tasks = useStore('tasks');
  const { today } = useClock();
  const status = useUnlockStatus();
  const box = settings.unlock;
  const want = desiredValue(box, today);
  const wantStrict = box.pending && box.pending.effectiveDate > today ? box.pending.strict : effectiveBox(box, today).strict;
  const todays = tasksForDate(tasks, today);
  const [title, setTitle] = useState('');

  return (
    <>
      <PageHeader
        icon={<KeyRound size={26} />}
        title="Task-to-Unlock"
        subtitle="Entertainment sites stay locked until today's requirements are met. Everything resets at local midnight."
        actions={<UnlockBadge status={status} />}
      />
      <SiteAccessBanner reason="show your pending tasks on the blocking page and lock tabs that are already open" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Today">
          <UnlockRequirements status={status} />
          <form
            className="mt-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim()) return;
              createTask({ title, priority: 'high', dueDate: today, dueTime: null, recurrence: 'none', mandatory: true });
              setTitle('');
            }}
          >
            <input className="input h-9 text-sm" placeholder="Add a mandatory task for today…" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="New mandatory task" />
            <button type="submit" className="btn-ghost h-9 shrink-0 text-sm">
              <Plus size={14} /> Add
            </button>
          </form>
          {todays.length > 0 && (
            <>
              <h3 className="mb-2 mt-5 text-xs font-medium uppercase tracking-wide text-faint">Mark today's tasks as mandatory</h3>
              <ul className="divide-y divide-line/70 text-sm">
                {todays.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-1.5">
                    <span className={`truncate ${t.completed ? 'text-muted line-through' : ''}`}>{t.title}</span>
                    <button
                      type="button"
                      className={`chip border ${t.mandatory ? 'border-accent/40 bg-accent/15 text-accent-ink' : 'border-line text-muted'}`}
                      aria-pressed={t.mandatory}
                      onClick={() => setMandatory(t.id, !t.mandatory)}
                    >
                      <KeyRound size={11} /> {t.mandatory ? 'Mandatory' : 'Optional'}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="mt-4 text-xs text-faint">Tip: make a recurring task mandatory in its editor to require it every day.</p>
        </Panel>

        <Panel title="Rules">
          <div className="divide-y divide-line rounded-xl border border-line px-4">
            <Switch label="Task-to-Unlock" description="Lock the sites below until the requirements are met." checked={want.enabled} onChange={(enabled) => changeUnlock({ value: { ...want, enabled } })} />
            <Switch label="Require all mandatory tasks" checked={want.requireMandatory} onChange={(requireMandatory) => changeUnlock({ value: { ...want, requireMandatory } })} />
            <div className="flex items-center justify-between gap-4 py-2">
              <span>
                <span className="block text-sm">Minimum tasks completed</span>
                <span className="block text-xs text-faint">Any tasks, 0 = off</span>
              </span>
              <NumberStepper label="Minimum tasks" value={want.minTasks} min={0} max={50} onChange={(minTasks) => changeUnlock({ value: { ...want, minTasks } })} />
            </div>
            <div className="flex items-center justify-between gap-4 py-2">
              <span>
                <span className="block text-sm">Minimum focus time</span>
                <span className="block text-xs text-faint">Completed sessions, 0 = off</span>
              </span>
              <NumberStepper label="Minimum focus minutes" value={want.minFocusMin} min={0} max={960} step={15} suffix="min" onChange={(minFocusMin) => changeUnlock({ value: { ...want, minFocusMin } })} />
            </div>
            <Switch
              label="Strict mode"
              description="Loosening rules, removing sites or un-marking today's mandatory tasks only takes effect tomorrow. No temporary unlocks."
              checked={wantStrict}
              onChange={(strict) => changeUnlock({ strict })}
            />
          </div>
          <div className="mt-3">
            <StrictNotice pending={describe(box, today)} />
          </div>
          <h3 className="mb-2 mt-5 text-sm font-medium">Locked sites</h3>
          <DomainList label="Task-to-Unlock sites" domains={want.sites} onChange={(sites) => changeUnlock({ value: { ...want, sites } })} />
        </Panel>
      </div>
    </>
  );
}
