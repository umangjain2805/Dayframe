import { useEffect, useMemo, useState } from 'react';
import { History, Lock, Minus, Plus } from 'lucide-react';
import type { Settings } from '../../types';
import { Modal } from '../../components/ui/Modal';
import { Segmented, Switch } from '../../components/ui/controls';
import { NumberStepper } from '../../components/ui/kit';
import { setKey, useStore } from '../../storage/store';
import { toast } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { addDays, formatShortDate, startOfWeek } from '../../lib/date';
import { lastNDays } from '../../lib/analytics';
import {
  changeWellbeing, describePending, effectiveWellbeing, type EffectiveWellbeing, formatWatchTime, MAX_SHORTS_LIMIT, MAX_TIME_LIMIT_MIN,
  MIN_SHORTS_LIMIT, type Platform, PLATFORMS, shortsSeries,
} from '../../lib/wellbeing';
import { useShortsUsage } from './useShortsUsage';

function useWellbeingChange(platform: Platform) {
  const { today } = useClock();
  const key = PLATFORMS[platform].settingsKey;
  return (patch: Partial<EffectiveWellbeing>) => {
    let deferred = false;
    setKey('settings', (s: Settings) => {
      const next = changeWellbeing(s[key], patch, today);
      deferred = !!next.pending && JSON.stringify(next.pending) !== JSON.stringify(s[key].pending);
      return { ...s, [key]: next };
    });
    if (deferred) toast('Strict mode: this change takes effect tomorrow.');
  };
}

/** Limiter settings for one platform (YouTube Shorts or Instagram Reels). */
export function WellbeingSettingsSection({ platform = 'youtube' }: { platform?: Platform }) {
  const info = PLATFORMS[platform];
  const wellbeing = useStore('settings')[info.settingsKey];
  const { today } = useClock();
  const eff = effectiveWellbeing(wellbeing, today);
  const change = useWellbeingChange(platform);
  const [limitText, setLimitText] = useState(String(eff.dailyLimit));
  const [historyOpen, setHistoryOpen] = useState(false);
  const pending = describePending(wellbeing, today);
  const yt = platform === 'youtube';
  // YouTube keeps its original control labels; Reels gets distinct ones.
  const L = (s: string) => (yt ? s : `${s} (Reels)`);

  useEffect(() => setLimitText(String(eff.dailyLimit)), [eff.dailyLimit]);

  const commitLimit = (n: number) => {
    if (!Number.isFinite(n)) return setLimitText(String(eff.dailyLimit));
    const v = Math.round(Math.min(MAX_SHORTS_LIMIT, Math.max(MIN_SHORTS_LIMIT, n)));
    setLimitText(String(eff.dailyLimit));
    if (v !== eff.dailyLimit) change({ dailyLimit: v });
  };

  return (
    <>
      <p className="text-xs leading-relaxed text-faint">
        Limits {info.site} {info.plural} per day. A {info.singular} counts after 3 seconds of playback, and each one counts once a day.
        {yt ? ' Regular YouTube videos are never affected.' : ' Reels are detected on reel pages and the Reels tab.'} The allowance resets at local midnight.
      </p>
      <div className="divide-y divide-line rounded-xl border border-line px-4">
        <Switch label={`Limit ${info.site} ${info.plural}`} checked={eff.enabled} onChange={(v) => change({ enabled: v })} />
        <div className="flex items-center justify-between gap-4 py-2">
          <span>
            <span className="block text-sm text-ink">Daily {info.plural} limit</span>
            <span className="block text-xs text-faint">The next {info.singular} after this is blocked.</span>
          </span>
          <div className="flex items-center gap-1">
            <button type="button" className="icon-btn h-8 w-8 border border-line" aria-label={L('Decrease limit')} onClick={() => commitLimit(eff.dailyLimit - 1)} disabled={eff.dailyLimit <= MIN_SHORTS_LIMIT}>
              <Minus size={14} />
            </button>
            <input
              className="input h-8 w-14 px-1 text-center tabular-nums"
              inputMode="numeric"
              aria-label={`Daily ${info.plural} limit`}
              value={limitText}
              onChange={(e) => setLimitText(e.target.value.replace(/\D/g, '').slice(0, 3))}
              onBlur={() => commitLimit(Number(limitText))}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            <button type="button" className="icon-btn h-8 w-8 border border-line" aria-label={L('Increase limit')} onClick={() => commitLimit(eff.dailyLimit + 1)} disabled={eff.dailyLimit >= MAX_SHORTS_LIMIT}>
              <Plus size={14} />
            </button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 py-2">
          <span>
            <span className="block text-sm text-ink">Daily watch-time limit</span>
            <span className="block text-xs text-faint">Minutes of {info.plural} per day; 0 = no time limit.</span>
          </span>
          <NumberStepper label={L('Daily watch-time limit')} value={eff.timeLimitMin} min={0} max={MAX_TIME_LIMIT_MIN} step={5} suffix="min" onChange={(timeLimitMin) => change({ timeLimitMin })} />
        </div>
        <Switch
          label={L('Strict mode')}
          description="Raising a limit, turning the limiter off or leaving strict mode only takes effect the next day."
          checked={eff.strict}
          onChange={(v) => change({ strict: v })}
        />
      </div>
      {pending && (
        <p className="flex items-start gap-2 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-ink" role="status">
          <Lock size={13} className="mt-0.5 shrink-0 text-accent-ink" aria-hidden />
          <span>Scheduled for tomorrow: {pending}.</span>
        </p>
      )}
      <button type="button" className="btn-ghost h-9 w-full text-sm" onClick={() => setHistoryOpen(true)}>
        <History size={15} /> View {info.plural} history
      </button>
      <ShortsHistoryDialog platform={platform} open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </>
  );
}

type View = 'daily' | 'weekly';

export function ShortsHistoryTable({ platform }: { platform: Platform }) {
  const usage = useShortsUsage(platform);
  const { today } = useClock();
  const [view, setView] = useState<View>('daily');
  const noun = PLATFORMS[platform].plural;

  const daily = useMemo(() => shortsSeries(usage, lastNDays(today, 14)).reverse(), [usage, today]);
  const weekly = useMemo(() => {
    const monday = startOfWeek(today);
    return Array.from({ length: 8 }, (_, i) => {
      const start = addDays(monday, -7 * i);
      const pts = shortsSeries(usage, Array.from({ length: 7 }, (_, d) => addDays(start, d)));
      const days = pts.filter((p) => p.date <= today).length;
      const count = pts.reduce((a, p) => a + p.count, 0);
      return { start, count, ms: pts.reduce((a, p) => a + p.ms, 0), avg: days ? count / days : 0 };
    });
  }, [usage, today]);
  const max = Math.max(1, ...(view === 'daily' ? daily.map((d) => d.count) : weekly.map((w) => w.count)));

  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm text-muted">{view === 'daily' ? 'Last 14 days' : 'Last 8 weeks'}</p>
        <Segmented<View>
          size="sm"
          label="History view"
          value={view}
          onChange={setView}
          options={[
            { value: 'daily', label: 'Daily' },
            { value: 'weekly', label: 'Weekly' },
          ]}
        />
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-faint">
            <th className="pb-2 font-medium">{view === 'daily' ? 'Day' : 'Week of'}</th>
            <th className="w-[40%] pb-2 font-medium">
              <span className="sr-only">Chart</span>
            </th>
            <th className="pb-2 text-right font-medium">{noun}</th>
            <th className="pb-2 text-right font-medium">{view === 'daily' ? 'Time' : 'Avg/day'}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line/70">
          {(view === 'daily'
            ? daily.map((d) => ({ key: d.date, label: d.date === today ? 'Today' : formatShortDate(d.date), count: d.count, extra: formatWatchTime(d.ms) }))
            : weekly.map((w, i) => ({ key: w.start, label: i === 0 ? 'This week' : formatShortDate(w.start), count: w.count, extra: w.avg.toFixed(1) }))
          ).map((r) => (
            <tr key={r.key}>
              <td className="py-1.5 text-ink">{r.label}</td>
              <td className="py-1.5 pr-3">
                <div className="h-1.5 rounded-full bg-line/60">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${(r.count / max) * 100}%` }} />
                </div>
              </td>
              <td className="py-1.5 text-right tabular-nums">{r.count}</td>
              <td className="py-1.5 text-right tabular-nums text-muted">{r.extra}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-faint">History stays on this device and is kept for 120 days.</p>
    </>
  );
}

function ShortsHistoryDialog({ platform, open, onClose }: { platform: Platform; open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title={`${PLATFORMS[platform].plural} history`} width="max-w-lg">
      <ShortsHistoryTable platform={platform} />
    </Modal>
  );
}
