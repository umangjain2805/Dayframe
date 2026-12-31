import { KeyRound, Lock, Unlock } from 'lucide-react';
import { setKey, useStore } from '../../storage/store';
import { isDone, toggleHabit } from '../../lib/habits';
import { useClock } from '../../hooks/useToday';
import { Checkbox } from '../../components/ui/controls';
import { Progress } from '../../components/ui/kit';
import type { UnlockStatus } from '../../lib/unlock';
import { toggleTaskDone } from '../tasks/actions';


/** Requirements with progress and the pending mandatory tasks (tickable). */
export function UnlockRequirements({ status, compact = false }: { status: UnlockStatus; compact?: boolean }) {
  const { today } = useClock();
  const tasks = useStore('tasks');
  return (
    <div className="space-y-3">
      {status.requirements.length === 0 && <p className="text-sm text-faint">No requirements set: sites are unlocked.</p>}
      {status.requirements.map((r) => (
        <div key={r.key}>
          <div className="mb-1 flex justify-between text-xs">
            <span className={r.met ? 'text-accent-ink' : 'text-muted'}>
              {r.met ? '✓ ' : ''}
              {r.label}
            </span>
            <span className="tabular-nums text-muted">
              {r.key === 'mandatory' && r.target === 0 ? 'none set' : `${Math.min(r.done, r.target)} / ${r.target}`}
            </span>
          </div>
          <Progress value={r.target === 0 ? 1 : r.done} max={Math.max(1, r.target)} label={r.label} />
        </div>
      ))}
      {status.mandatoryTasks.length > 0 && (
        <ul className={`space-y-1.5 ${compact ? 'max-h-[120px] overflow-y-auto' : ''}`} aria-label="Mandatory tasks for today">
          {status.mandatoryTasks.map((t) => {
            const exists = tasks.some((x) => x.id === t.id);
            return (
              <li key={t.id} className="flex items-center gap-2.5 text-sm">
                <Checkbox size="sm" checked={t.completed} disabled={!exists} onChange={() => toggleTaskDone(t.id, today)} label={`Mark "${t.title}" as ${t.completed ? 'not done' : 'done'}`} />
                <span className={`truncate ${t.completed ? 'text-muted line-through' : ''}`}>{t.title}</span>
                <KeyRound size={12} className="shrink-0 text-accent-ink" aria-hidden />
              </li>
            );
          })}
        </ul>
      )}
      {status.mandatoryHabits.length > 0 && (
        <ul className={`space-y-1.5 ${compact ? 'max-h-[120px] overflow-y-auto' : ''}`} aria-label="Mandatory habits for today">
          {status.mandatoryHabits.map((habit) => {
            const done = isDone(habit, today);
            return (
              <li key={habit.id} className="flex items-center gap-2.5 text-sm">
                <Checkbox
                  size="sm"
                  checked={done}
                  onChange={() => setKey('habits', (habits) => habits.map((h) => h.id === habit.id ? toggleHabit(h, today) : h))}
                  label={`Mark "${habit.name}" as ${done ? 'not done' : 'done'} today`}
                />
                <span className={`truncate ${done ? 'text-muted line-through' : ''}`}>{habit.name}</span>
                <KeyRound size={12} className="shrink-0 text-accent-ink" aria-hidden />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function UnlockBadge({ status }: { status: UnlockStatus & { strict: boolean } }) {
  if (!status.active) return <span className="chip bg-elev text-muted">Off</span>;
  return status.unlocked ? (
    <span className="chip bg-accent/15 text-accent-ink">
      <Unlock size={11} /> Unlocked
    </span>
  ) : (
    <span className="chip bg-high/15 text-high">
      <Lock size={11} /> Locked{status.strict ? ' · strict' : ''}
    </span>
  );
}
