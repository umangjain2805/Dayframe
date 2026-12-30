import { useEffect, useMemo, useState } from 'react';
import { Flame, Hourglass, Mic, VideoOff } from 'lucide-react';
import { useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { Empty, PageHeader, Panel, Progress, Stat } from '../../components/ui/kit';
import { TrendArea } from '../charts/Charts';
import { useChartColors } from '../charts/useChartColors';
import { formatShortDate } from '../../lib/date';
import { DIMENSION_LABEL, formatClock, newestFirst, overallScore, speakingProgress, speakingStreak, SPEAKING_DIMENSIONS, timeUntilExpiry } from '../../lib/speaking';
import { Recorder } from './Recorder';
import { ReviewPanel } from './ReviewPanel';

export function SpeakPage() {
  const { sessions } = useStore('speaking');
  const { today } = useClock();
  const colors = useChartColors();
  const [selected, setSelected] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const sorted = useMemo(() => newestFirst(sessions), [sessions]);
  const streak = speakingStreak({ sessions }, today);
  const progress = useMemo(() => speakingProgress({ sessions }, today), [sessions, today]);
  const current = sorted.find((s) => s.id === selected) ?? null;
  const rated = SPEAKING_DIMENSIONS.filter((d) => progress.averages[d] !== null);

  return (
    <>
      <PageHeader
        icon={<Mic size={26} />}
        title="Speak & Reflect"
        subtitle="Practise speaking English on camera, review yourself and track your progress. Recordings stay on this device and are deleted after 5 days."
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Current streak" value={`${streak.current} ${streak.current === 1 ? 'day' : 'days'}`} sub={streak.practicedToday ? 'Practised today' : streak.current ? 'Practise today to keep it' : 'Record to start one'} tone={streak.practicedToday ? 'good' : undefined} />
        <Stat label="Best streak" value={`${streak.best} ${streak.best === 1 ? 'day' : 'days'}`} />
        <Stat label="Sessions" value={progress.sessions} sub={`${progress.totalMinutes} min spoken`} />
        <Stat
          label="Recent change"
          value={progress.improvement === null ? '—' : `${progress.improvement >= 0 ? '+' : ''}${progress.improvement.toFixed(1)}`}
          sub="avg. score, last 5 vs previous 5"
          tone={progress.improvement !== null && progress.improvement > 0 ? 'good' : undefined}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-5">
        <Panel title="New recording" className="xl:col-span-3">
          <Recorder onSaved={setSelected} />
        </Panel>
        <Panel title="Last 7 days" className="xl:col-span-2">
          <ul className="flex items-end justify-between gap-2" aria-label="Practice in the last 7 days">
            {progress.last7Days.map((d) => (
              <li key={d.date} className="flex flex-1 flex-col items-center gap-1.5 text-xs text-muted">
                <span
                  className={`flex h-10 w-full max-w-[44px] items-center justify-center rounded-lg border text-sm font-medium tabular-nums ${
                    d.count ? 'border-accent/40 bg-accent/20 text-accent-ink' : 'border-line bg-elev/40 text-faint'
                  }`}
                  title={`${formatShortDate(d.date)}: ${d.count} session${d.count === 1 ? '' : 's'}`}
                >
                  {d.count || ''}
                </span>
                {formatShortDate(d.date).slice(0, 3)}
              </li>
            ))}
          </ul>
          <p className="mt-4 flex items-center gap-2 text-sm text-muted">
            <Flame size={15} className="text-accent-ink" />
            {streak.current ? `${streak.current}-day streak. Keep going!` : 'One session a day builds the habit.'}
          </p>
        </Panel>
      </div>

      {current && (
        <Panel title="Review" className="mt-5" id="review" right={<button type="button" className="btn-ghost h-8 text-sm" onClick={() => setSelected(null)}>Close</button>}>
          <ReviewPanel key={current.id} session={current} now={now} onDeleted={() => setSelected(null)} />
        </Panel>
      )}

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel title="Progress">
          {progress.trend.length < 2 ? (
            <Empty icon={<Mic size={22} />} title="Rate a couple of sessions to see your trend" />
          ) : (
            <TrendArea data={progress.trend} series={[{ key: 'overall', label: 'Overall score', color: colors.accent }]} format={(v) => v.toFixed(1)} height={200} />
          )}
          {rated.length > 0 && (
            <ul className="mt-4 space-y-2">
              {rated.map((d) => (
                <li key={d} className="flex items-center gap-3 text-sm">
                  <span className="w-28 shrink-0 text-muted">{DIMENSION_LABEL[d]}</span>
                  <Progress className="h-1.5 flex-1" value={progress.averages[d] ?? 0} max={5} label={`${DIMENSION_LABEL[d]} average`} />
                  <span className="w-8 text-right text-xs tabular-nums">{(progress.averages[d] ?? 0).toFixed(1)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="History" id="history">
          {sorted.length === 0 ? (
            <Empty icon={<Mic size={22} />} title="No recordings yet">Enter a topic above and record your first take.</Empty>
          ) : (
            <ul className="max-h-[28rem] space-y-1.5 overflow-y-auto pr-1">
              {sorted.map((s) => {
                const o = overallScore(s.scores);
                const exp = timeUntilExpiry(s, now);
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(s.id);
                        document.getElementById('review')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      aria-pressed={selected === s.id}
                      className={`panel flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:border-accent/50 ${selected === s.id ? 'border-accent/60 bg-accent/10' : ''}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{s.topic}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                          {formatShortDate(s.date)} · {formatClock(s.durationSec)}
                          {s.notes.length > 0 && <span>· {s.notes.length} note{s.notes.length === 1 ? '' : 's'}</span>}
                          {exp ? (
                            <span className="inline-flex items-center gap-1 text-faint">
                              <Hourglass size={11} /> {exp}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-faint">
                              <VideoOff size={11} /> video deleted
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums">{o === null ? <span className="text-faint">—</span> : o.toFixed(1)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
