import { Code2, Maximize2, RotateCcw } from 'lucide-react';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { Progress } from '../../components/ui/kit';
import { useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { dueRevisions, solvedInWeek, solvedOn, totalSolved } from '../../lib/dsa';
import { revised } from './dsaActions';

export default function DsaWidget() {
  const dsa = useStore('dsa');
  const { today } = useClock();
  const todayN = solvedOn(dsa, today);
  const week = solvedInWeek(dsa, today);
  const due = dueRevisions(dsa.problems, today);
  return (
    <WidgetCard
      title="DSA today"
      titleId="w-dsa"
      headerClassName="pt-4"
      right={
        <a href="app.html#/dsa" className="icon-btn h-7 w-7" aria-label="Open DSA tracker" title="DSA tracker">
          <Maximize2 size={14} />
        </a>
      }
    >
      <div className="scroll-area flex-1 px-6 pb-4 pt-2">
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <div className="flex justify-between text-xs text-muted">
              <span>Today</span>
              <span className="tabular-nums">
                {todayN}/{dsa.dailyGoal}
              </span>
            </div>
            <Progress className="mt-1 h-1.5" value={todayN} max={dsa.dailyGoal || 1} label="Problems solved today" />
          </div>
          <div>
            <div className="flex justify-between text-xs text-muted">
              <span>This week</span>
              <span className="tabular-nums">
                {week}/{dsa.weeklyGoal}
              </span>
            </div>
            <Progress className="mt-1 h-1.5" value={week} max={dsa.weeklyGoal || 1} label="Problems solved this week" />
          </div>
        </div>
        <p className="mt-2 text-xs text-faint">
          <Code2 size={11} className="mr-1 inline" />
          {totalSolved(dsa.problems)} solved in total
        </p>
        {due.length > 0 && (
          <>
            <h3 className="mb-1 mt-3 text-xs font-medium uppercase tracking-wide text-faint">Revise today</h3>
            <ul className="space-y-1 text-sm">
              {due.slice(0, 4).map((p) => (
                <li key={p.id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">{p.title}</span>
                  <button type="button" className="chip border border-line text-muted hover:text-accent-ink" onClick={() => revised(p.id)} aria-label={`Mark "${p.title}" revised`}>
                    <RotateCcw size={11} /> Revised
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </WidgetCard>
  );
}
