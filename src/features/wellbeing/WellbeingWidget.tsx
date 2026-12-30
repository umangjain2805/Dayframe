import { useMemo } from 'react';
import { Lock, Settings2, Timer } from 'lucide-react';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { useStore } from '../../storage/store';
import { setUI } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { formatShortDate, weekDates } from '../../lib/date';
import { dayOf, effectiveWellbeing, formatWatchTime, shortsSeries } from '../../lib/wellbeing';
import { useShortsUsage } from './useShortsUsage';

export function WellbeingWidget() {
  const settings = useStore('settings');
  const usage = useShortsUsage();
  const { today } = useClock();
  const eff = effectiveWellbeing(settings.wellbeing, today);
  const day = dayOf(usage, today);
  const count = day.ids.length;
  const remaining = Math.max(0, eff.dailyLimit - count);
  const reached = eff.enabled && remaining === 0;
  const pct = Math.min(100, (count / eff.dailyLimit) * 100);

  const week = useMemo(() => shortsSeries(usage, weekDates(today)), [usage, today]);
  const weekMax = Math.max(eff.dailyLimit, ...week.map((p) => p.count));
  const weekTotal = week.reduce((a, p) => a + p.count, 0);

  return (
    <WidgetCard
      title="Digital wellbeing"
      titleId="w-wellbeing"
      headerClassName="pt-4 px-6"
      right={
        <>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              eff.enabled ? 'bg-accent/15 text-accent-ink' : 'bg-elev text-muted'
            }`}
            title={eff.strict ? 'Strict mode: relaxing changes apply tomorrow' : undefined}
          >
            {eff.strict && <Lock size={10} aria-label="Strict mode" />}
            {eff.enabled ? 'On' : 'Off'}
          </span>
          <button
            type="button"
            className="icon-btn h-7 w-7"
            aria-label="Digital wellbeing settings"
            title="Wellbeing settings"
            onClick={() => setUI({ settingsOpen: true, settingsSection: 'wellbeing' })}
          >
            <Settings2 size={14} />
          </button>
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-6 pb-3 pt-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <p className="truncate text-[0.88rem] text-muted">
            <span className={`text-[1.45rem] font-semibold tabular-nums ${reached ? 'text-high' : 'text-accent-ink'}`}>{count}</span>
            <span className="tabular-nums"> / {eff.dailyLimit}</span> Shorts today
          </p>
          <span className={`shrink-0 text-xs tabular-nums ${reached ? 'text-high' : 'text-muted'}`}>
            {eff.enabled ? (reached ? 'Limit reached' : `${remaining} left`) : 'Not limited'}
          </span>
        </div>
        <div
          className="mt-1 h-1.5 shrink-0 overflow-hidden rounded-full bg-line"
          role="progressbar"
          aria-label="Shorts allowance used"
          aria-valuemin={0}
          aria-valuemax={eff.dailyLimit}
          aria-valuenow={Math.min(count, eff.dailyLimit)}
        >
          <div className={`h-full rounded-full transition-[width] ${reached ? 'bg-high' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-faint">
          <span className="flex items-center gap-1" title="Time spent watching Shorts today">
            <Timer size={12} aria-hidden /> {formatWatchTime(day.ms)} today
          </span>
          <span className="tabular-nums">{weekTotal} this week</span>
        </div>
        <ol className="mt-1.5 flex min-h-[30px] flex-1 items-stretch gap-1.5" aria-label="Shorts watched per day this week">
          {week.map((p) => {
            const isToday = p.date === today;
            return (
              <li
                key={p.date}
                className="flex flex-1 flex-col items-center gap-1"
                title={`${formatShortDate(p.date)}: ${p.count} Shorts, ${formatWatchTime(p.ms)}`}
              >
                <span className="flex w-full flex-1 items-end justify-center">
                  <span
                    className={`w-full max-w-[16px] rounded-t-[3px] ${isToday ? 'bg-accent' : 'bg-accent/45'} ${p.count === 0 ? 'opacity-30' : ''}`}
                    style={{ height: p.count === 0 ? '2px' : `${Math.max(8, (p.count / weekMax) * 100)}%` }}
                  />
                </span>
                <span className={`text-[10px] leading-none ${isToday ? 'font-semibold text-ink' : 'text-faint'}`} aria-hidden>
                  {formatShortDate(p.date).slice(0, 1)}
                </span>
                <span className="sr-only">{`${formatShortDate(p.date)}: ${p.count} Shorts`}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </WidgetCard>
  );
}
