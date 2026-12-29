import { lazy, Suspense, useMemo, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { Segmented } from '../../components/ui/controls';
import { useStore } from '../../storage/store';
import { setUI } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { formatMinutes, sum, weekSeries } from '../../lib/analytics';
import { formatShortDate } from '../../lib/date';

const BarSeries = lazy(() => import('./charts'));

type Metric = 'tasks' | 'focus';

export function ProductivityWidget() {
  const stats = useStore('stats');
  const { today } = useClock();
  const [metric, setMetric] = useState<Metric>('tasks');
  const week = useMemo(() => weekSeries(stats, today), [stats, today]);
  const total = sum(week, metric);

  const data = week.map((p) => ({
    key: p.date,
    label: p.label,
    value: metric === 'tasks' ? p.tasks : p.focus,
    highlight: p.date === today,
    tooltip: formatShortDate(p.date),
  }));

  return (
    <WidgetCard
      title="Weekly productivity"
      titleId="w-analytics"
      headerClassName="pt-4 px-8"
      right={
        <>
          <span className="mr-1 flex items-baseline gap-2 text-[0.95rem] text-ink/90">
            <span className="text-[1.45rem] font-semibold tabular-nums text-accent-ink">
              {metric === 'tasks' ? total : formatMinutes(total)}
            </span>
            {metric === 'tasks' ? 'tasks this week' : 'focused this week'}
          </span>
          <button type="button" className="icon-btn h-7 w-7" aria-label="Open detailed analytics" title="Detailed analytics" onClick={() => setUI({ analyticsOpen: true })}>
            <Maximize2 size={14} />
          </button>
        </>
      }
    >
      <div className="flex items-center gap-3 px-8">
        <p className="text-[0.88rem] text-muted">{metric === 'tasks' ? 'Tasks completed per day' : 'Focus minutes per day'}</p>
        <Segmented
          size="sm"
          label="Chart metric"
          value={metric}
          onChange={setMetric}
          options={[
            { value: 'tasks', label: 'Tasks' },
            { value: 'focus', label: 'Focus' },
          ]}
        />
      </div>
      <div className="min-h-[110px] flex-1 px-6 pb-3 pt-2">
        <Suspense fallback={<div className="h-full w-full animate-pulse rounded-lg bg-elev/40" />}>
          <BarSeries data={data} unit={metric === 'tasks' ? 'tasks' : 'min'} />
        </Suspense>
      </div>
    </WidgetCard>
  );
}
