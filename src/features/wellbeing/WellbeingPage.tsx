import { HeartPulse, Instagram, Youtube } from 'lucide-react';
import { useStore } from '../../storage/store';
import { toast } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { INSTAGRAM, requestOrigins, useSiteAccess } from '../../hooks/usePermissions';
import { PageHeader, Panel, Progress } from '../../components/ui/kit';
import { dayOf, effectiveWellbeing, formatWatchTime, type Platform, PLATFORMS } from '../../lib/wellbeing';
import { ShortsHistoryTable, WellbeingSettingsSection } from './WellbeingSettings';
import { useShortsUsage } from './useShortsUsage';

function TodayCard({ platform }: { platform: Platform }) {
  const info = PLATFORMS[platform];
  const w = useStore('settings')[info.settingsKey];
  const { today } = useClock();
  const eff = effectiveWellbeing(w, today);
  const day = dayOf(useShortsUsage(platform), today);
  return (
    <div className="panel mb-4 px-4 py-3">
      <div className="flex items-baseline justify-between text-sm">
        <span>
          <b className="text-xl tabular-nums">{day.ids.length}</b> / {eff.dailyLimit} {info.plural} today
        </span>
        <span className="text-xs text-muted">{formatWatchTime(day.ms)} watched{eff.timeLimitMin ? ` of ${eff.timeLimitMin} min` : ''}</span>
      </div>
      <Progress className="mt-2 h-1.5" value={day.ids.length} max={eff.dailyLimit} label={`${info.plural} used today`} tone={eff.enabled && day.ids.length >= eff.dailyLimit ? 'bad' : undefined} />
    </div>
  );
}

export function WellbeingPage() {
  const access = useSiteAccess();
  const igReady = !!(access.instagram || access.allSites);
  return (
    <>
      <PageHeader
        icon={<HeartPulse size={26} />}
        title="Digital wellbeing"
        subtitle="Daily allowances for short-form video. Time limits for any other site live under Screen time → Daily site limits."
      />
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title={<span className="flex items-center gap-2"><Youtube size={18} /> YouTube Shorts</span>}>
          <TodayCard platform="youtube" />
          <div className="space-y-3">
            <WellbeingSettingsSection platform="youtube" />
          </div>
        </Panel>
        <Panel title={<span className="flex items-center gap-2"><Instagram size={18} /> Instagram Reels</span>}>
          {access.supported && !igReady && (
            <div className="mb-4 rounded-xl border border-med/40 bg-med/10 px-4 py-3 text-sm">
              <p className="mb-2">The Reels limiter needs access to instagram.com so it can see which Reel is playing.</p>
              <button type="button" className="btn-primary h-9 text-sm" onClick={() => void requestOrigins(INSTAGRAM).then((ok) => toast(ok ? 'Instagram access granted.' : 'Access was not granted.'))}>
                Allow Instagram access
              </button>
            </div>
          )}
          <TodayCard platform="instagram" />
          <div className="space-y-3">
            <WellbeingSettingsSection platform="instagram" />
          </div>
        </Panel>
        <Panel title="Shorts history">
          <ShortsHistoryTable platform="youtube" />
        </Panel>
        <Panel title="Reels history">
          <ShortsHistoryTable platform="instagram" />
        </Panel>
      </div>
      <p className="mt-5 text-xs text-faint">
        Honest limits: these restrictions work inside this browser while Dayframe is enabled. They can be bypassed by disabling the extension or using another browser; strict mode makes that a deliberate choice rather than an impulse.
      </p>
    </>
  );
}
