import { useMemo } from 'react';
import { Flame, Maximize2 } from 'lucide-react';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { useClock } from '../../hooks/useToday';
import { allStreaks, STREAK_HINT, STREAK_LABEL, type StreakKind } from '../../lib/streaks';
import { useActivityMap } from '../../hooks/useActivityMap';

const KINDS: StreakKind[] = ['tasks', 'coding', 'habits', 'focus'];

export default function StreaksWidget() {
  const map = useActivityMap();
  const { today } = useClock();
  const streaks = useMemo(() => allStreaks(map, today), [map, today]);
  return (
    <WidgetCard
      title="Streaks"
      titleId="w-streaks"
      headerClassName="pt-4"
      right={
        <a href="app.html#/achievements" className="icon-btn h-7 w-7" aria-label="Open achievements" title="Achievements & records">
          <Maximize2 size={14} />
        </a>
      }
    >
      <ul className="grid flex-1 grid-cols-2 content-center gap-2 px-6 pb-4 pt-2">
        {KINDS.map((k) => {
          const s = streaks[k];
          return (
            <li key={k} className="panel px-3 py-2" title={STREAK_HINT[k]}>
              <div className="text-[11px] text-muted">{STREAK_LABEL[k]}</div>
              <div className="flex items-baseline gap-1.5">
                <Flame size={14} className={s.current > 0 ? (s.activeToday ? 'text-accent-ink' : 'text-med') : 'text-faint'} aria-hidden />
                <span className="text-lg font-semibold tabular-nums">{s.current}</span>
                <span className="text-[11px] text-faint">best {s.longest}</span>
              </div>
              {s.current > 0 && !s.activeToday && <div className="text-[10px] text-med">Keep it alive today</div>}
            </li>
          );
        })}
      </ul>
    </WidgetCard>
  );
}
