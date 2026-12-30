import { useMemo } from 'react';
import { BarChart3 } from 'lucide-react';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { useSiteAccess } from '../../hooks/usePermissions';
import { byCategory, dayUsage, formatDuration, topSites, totalMs } from '../../lib/screentime';
import { categoryOf } from '../../lib/domains';
import { useScreenTime } from '../wellbeing/useShortsUsage';
import { useResolvedTheme } from '../../hooks/useTheme';
import { categoryColors } from '../../lib/theme';


export default function ScreenTimeWidget() {
  const data = useScreenTime();
  const overrides = useStore('settings').screenTime.categories;
  const enabled = useStore('settings').screenTime.enabled;
  const access = useSiteAccess();
  const { today } = useClock();
  const colors = categoryColors(useResolvedTheme().light);
  const day = dayUsage(data, today);
  const total = totalMs(day);
  const cats = useMemo(() => byCategory(day, overrides), [day, overrides]);
  const top = useMemo(() => topSites(day, 4), [day]);

  return (
    <WidgetCard
      title="Screen time today"
      titleId="w-screentime"
      headerClassName="pt-4"
      right={
        <a href="app.html#/screentime" className="icon-btn h-7 w-7" aria-label="Open screen time" title="Screen time details">
          <BarChart3 size={14} />
        </a>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col px-6 pb-4 pt-2">
        {!enabled || access.allSites === false ? (
          <p className="text-sm text-muted">
            {enabled ? 'Screen time needs site access.' : 'Screen time tracking is off.'}{' '}
            <a href="app.html#/screentime" className="text-accent-ink hover:underline">
              Set up
            </a>
          </p>
        ) : (
          <>
            <p className="text-[1.45rem] font-semibold tabular-nums">{formatDuration(total)}</p>
            <div className="mt-1.5 flex h-2 gap-[2px] overflow-hidden rounded-full bg-line" aria-label="Productive, neutral and distracting time">
              {(['productive', 'neutral', 'distracting'] as const).map((c) =>
                cats[c] > 0 ? <span key={c} style={{ background: colors[c], width: `${(cats[c] / Math.max(1, total)) * 100}%` }} title={`${c}: ${formatDuration(cats[c])}`} /> : null,
              )}
            </div>
            <div className="mt-1.5 flex justify-between text-[11px] text-faint">
              <span>Productive {formatDuration(cats.productive)}</span>
              <span>Distracting {formatDuration(cats.distracting)}</span>
            </div>
            <ul className="scroll-area mt-2 flex-1 space-y-1 text-sm">
              {top.map((s) => (
                <li key={s.host} className="flex items-center gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: colors[categoryOf(s.host, overrides)] }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{s.host}</span>
                  <span className="tabular-nums text-muted">{formatDuration(s.ms)}</span>
                </li>
              ))}
              {!top.length && <li className="text-xs text-faint">No browsing recorded yet today.</li>}
            </ul>
          </>
        )}
      </div>
    </WidgetCard>
  );
}
