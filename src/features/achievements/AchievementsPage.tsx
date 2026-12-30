import { useMemo, useState } from 'react';
import { CheckCircle2, Circle, Flame, Trophy } from 'lucide-react';
import { useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { PageHeader, Panel, Stat } from '../../components/ui/kit';
import { Segmented } from '../../components/ui/controls';
import { ACHIEVEMENTS, allStreaks, personalRecords, STREAK_HINT, STREAK_LABEL, type StreakKind, weeklyGoalStreak } from '../../lib/streaks';
import { solvedInWeek } from '../../lib/dsa';
import { appliedInWeek } from '../../lib/internships';
import { formatShortDate, weekDates } from '../../lib/date';
import { focusOn } from '../../lib/focus';
import { formatMinutes } from '../../lib/analytics';
import { CategoryToggles, Heatmap, WeekBreakdown } from '../heatmap/Heatmap';
import { useActivityMap } from '../../hooks/useActivityMap';

const KINDS: StreakKind[] = ['tasks', 'coding', 'habits', 'focus'];

export function AchievementsPage() {
  const map = useActivityMap();
  const { today } = useClock();
  const unlocked = useStore('achievements').unlocked;
  const dsa = useStore('dsa');
  const internships = useStore('internships');
  const stats = useStore('stats');
  const focusGoal = useStore('settings').focus.dailyGoalMin;
  const [view, setView] = useState<'year' | 'quarter' | 'week'>('year');
  const streaks = useMemo(() => allStreaks(map, today), [map, today]);
  const records = useMemo(() => personalRecords(map), [map]);
  const weekly = {
    dsa: dsa.weeklyGoal > 0 ? weeklyGoalStreak((w) => solvedInWeek(dsa, today, w) >= dsa.weeklyGoal) : 0,
    apps: internships.weeklyGoal > 0 ? weeklyGoalStreak((w) => appliedInWeek(internships.apps, today, w) >= internships.weeklyGoal) : 0,
    focus: focusGoal > 0 ? weeklyGoalStreak((w) => weekDates(today, w).reduce((a, d) => a + focusOn(stats, d).minutes, 0) >= focusGoal * 5) : 0,
  };
  const groups = ['Tasks', 'Focus', 'Coding', 'Habits', 'Career'] as const;

  return (
    <>
      <PageHeader icon={<Trophy size={26} />} title="Activity & achievements" subtitle="Everything here is computed from what you actually recorded in Dayframe." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {KINDS.map((k) => (
          <div key={k} className="panel px-4 py-3" title={STREAK_HINT[k]}>
            <div className="text-xs text-muted">{STREAK_LABEL[k]}</div>
            <div className="mt-1 flex items-baseline gap-2">
              <Flame size={16} className={streaks[k].current ? 'text-accent-ink' : 'text-faint'} aria-hidden />
              <span className="text-2xl font-semibold tabular-nums">{streaks[k].current}</span>
              <span className="text-xs text-faint">days · best {streaks[k].longest}</span>
            </div>
          </div>
        ))}
      </div>

      <Panel
        className="mt-5"
        title="Activity heatmap"
        right={
          <>
            <CategoryToggles />
            <Segmented
              size="sm"
              label="Heatmap view"
              value={view}
              onChange={setView}
              options={[
                { value: 'week', label: 'Week' },
                { value: 'quarter', label: '13 weeks' },
                { value: 'year', label: 'Year' },
              ]}
            />
          </>
        }
      >
        <div className="overflow-x-auto pb-1">{view === 'week' ? <WeekBreakdown /> : <Heatmap weeks={view === 'year' ? 53 : 13} cell={view === 'year' ? 12 : 16} />}</div>
      </Panel>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Personal records">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Most tasks in a day" value={records.mostTasksDay.value} sub={records.mostTasksDay.date ? formatShortDate(records.mostTasksDay.date) : '—'} />
            <Stat label="Most focus in a day" value={formatMinutes(records.mostFocusDay.value)} sub={records.mostFocusDay.date ? formatShortDate(records.mostFocusDay.date) : '—'} />
            <Stat label="Most coding in a day" value={records.mostCodingDay.value} sub={records.mostCodingDay.date ? formatShortDate(records.mostCodingDay.date) : '—'} />
            <Stat label="Best task week" value={records.bestTaskWeek.value} sub={records.bestTaskWeek.week ? `week of ${formatShortDate(records.bestTaskWeek.week)}` : '—'} />
          </div>
        </Panel>
        <Panel title="Weekly goals in a row">
          <div className="grid grid-cols-3 gap-3">
            <Stat label="DSA goal" value={`${weekly.dsa} wk`} sub={dsa.weeklyGoal ? `${dsa.weeklyGoal} problems/week` : 'no goal set'} />
            <Stat label="Applications" value={`${weekly.apps} wk`} sub={internships.weeklyGoal ? `${internships.weeklyGoal}/week` : 'no goal set'} />
            <Stat label="Focus" value={`${weekly.focus} wk`} sub={focusGoal ? `${formatMinutes(focusGoal * 5)}/week` : 'no goal set'} />
          </div>
        </Panel>
      </div>

      <Panel className="mt-5" title={`Achievements · ${ACHIEVEMENTS.filter((a) => a.id in unlocked).length} of ${ACHIEVEMENTS.length}`}>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => (
            <div key={g}>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-faint">{g}</h3>
              <ul className="space-y-2">
                {ACHIEVEMENTS.filter((a) => a.group === g).map((a) => {
                  const at = unlocked[a.id];
                  return (
                    <li key={a.id} className={`flex items-start gap-2.5 text-sm ${at ? '' : 'opacity-60'}`}>
                      {at ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-accent-ink" /> : <Circle size={16} className="mt-0.5 shrink-0 text-faint" />}
                      <span>
                        <span className="font-medium">{a.title}</span>
                        <span className="block text-xs text-faint">
                          {a.description}
                          {at ? ` · ${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}
