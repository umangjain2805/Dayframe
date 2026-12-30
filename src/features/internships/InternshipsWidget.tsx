import { CalendarClock, Maximize2 } from 'lucide-react';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { Progress } from '../../components/ui/kit';
import { useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { appliedInWeek, STATUS_LABEL, STATUS_ORDER, statusCounts, upcomingItems } from '../../lib/internships';
import { formatShortDate } from '../../lib/date';

export default function InternshipsWidget() {
  const state = useStore('internships');
  const { today } = useClock();
  const counts = statusCounts(state.apps);
  const week = appliedInWeek(state.apps, today);
  const next = upcomingItems(state.apps, today, 7).slice(0, 3);
  return (
    <WidgetCard
      title="Internships"
      titleId="w-internships"
      headerClassName="pt-4"
      right={
        <a href="app.html#/internships" className="icon-btn h-7 w-7" aria-label="Open internship tracker" title="Internship tracker">
          <Maximize2 size={14} />
        </a>
      }
    >
      <div className="scroll-area flex-1 px-6 pb-4 pt-2">
        <div className="flex justify-between text-xs text-muted">
          <span>Applied this week</span>
          <span className="tabular-nums">
            {week}/{state.weeklyGoal}
          </span>
        </div>
        <Progress className="mt-1 h-1.5" value={week} max={state.weeklyGoal || 1} label="Weekly application goal" />
        <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
          {STATUS_ORDER.filter((s) => counts[s]).map((s) => (
            <li key={s}>
              {STATUS_LABEL[s]} <b className="tabular-nums text-ink">{counts[s]}</b>
            </li>
          ))}
          {!state.apps.length && <li className="text-faint">No applications yet.</li>}
        </ul>
        {next.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {next.map((u) => (
              <li key={u.key} className="flex items-center gap-2">
                <CalendarClock size={12} className="shrink-0 text-accent-ink" />
                <span className="w-16 shrink-0 text-xs text-muted">{u.daysLeft <= 0 ? 'Today' : formatShortDate(u.date).split(', ')[1]}</span>
                <span className="min-w-0 truncate">{u.title}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </WidgetCard>
  );
}
