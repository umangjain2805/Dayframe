import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, KeyRound, LayoutDashboard, Lock, ShieldCheck, Timer } from 'lucide-react';
import { useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { useNow } from '../../hooks/useNow';
import { Background } from '../../components/layout/Background';
import { Progress } from '../../components/ui/kit';
import { blocksForHost, computeBlocks, type Block } from '../../lib/enforcement';
import { domainOfUrl } from '../../lib/domains';
import { formatCountdown, remainingMs } from '../../lib/pomodoro';
import { formatDuration, usageForDomain } from '../../lib/screentime';
import { formatResetCountdown, nextMidnight } from '../../lib/wellbeing';
import { effectiveBox } from '../../lib/strict';
import { isExtension } from '../../lib/env';
import { UnlockRequirements } from '../../features/unlock/UnlockStatusView';
import { useUnlockStatus } from '../../features/unlock/useUnlockStatus';
import { useScreenTime } from '../../features/wellbeing/useShortsUsage';
import { allowFor } from '../../features/restrictions/actions';

const EXCEPTION_MIN = 5;
const WAIT_S = 10;

/** The original URL is passed in the hash by the DNR redirect / tab redirect. */
function originalUrl(): string | null {
  const raw = window.location.hash.slice(1);
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

export function BlockedPage() {
  const settings = useStore('settings');
  const pomodoro = useStore('pomodoro');
  const tasks = useStore('tasks');
  const templates = useStore('templates');
  const habits = useStore('habits');
  const stats = useStore('stats');
  const allowances = useStore('allowances');
  const screen = useScreenTime();
  const { today } = useClock();
  const now = useNow(1000).getTime();
  const url = useMemo(originalUrl, []);
  const host = url ? domainOfUrl(url) : null;
  const unlock = useUnlockStatus();
  const leaving = useRef(false);
  const [waited, setWaited] = useState(0);

  const usageToday = useMemo(() => screen.days[today] ?? {}, [screen, today]);
  const matches = useMemo(() => {
    if (!host) return [];
    const blocks = computeBlocks({ settings, pomodoro, tasks, templates, habits, stats, allowances, usageToday, now, today });
    return blocksForHost(host, blocks);
  }, [host, settings, pomodoro, tasks, templates, habits, stats, allowances, usageToday, now, today]);

  // As soon as nothing blocks this site any more, return to it.
  useEffect(() => {
    if (!url || !host || matches.length || leaving.current) return;
    leaving.current = true;
    const go = () => window.location.replace(url);
    if (isExtension) void chrome.runtime.sendMessage({ type: 'enforce:sync' }).catch(() => undefined).finally(() => setTimeout(go, 300));
    else go();
  }, [matches.length, url, host]);

  useEffect(() => {
    document.title = host ? `${host} is blocked · Dayframe` : 'Blocked · Dayframe';
  }, [host]);

  useEffect(() => {
    const t = window.setInterval(() => setWaited((w) => Math.min(WAIT_S, w + 1)), 1000);
    return () => window.clearInterval(t);
  }, []);

  const strict = matches.some((m) => m.block.strict);
  const name = settings.userName.trim();
  const kinds = new Set(matches.map((m) => m.block.kind));
  const entry = matches[0]?.domain ?? host ?? '';

  return (
    <>
      <Background />
      <main className="flex min-h-screen items-center justify-center px-5 py-10">
        <div className="card w-full max-w-[520px] animate-rise px-8 pb-7 pt-9 text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10 text-accent-ink">
            {kinds.has('focus') ? <ShieldCheck size={30} /> : kinds.has('unlock') ? <KeyRound size={30} /> : <Timer size={30} />}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{host ? <>{host} is blocked right now</> : 'This page is blocked'}</h1>
          <p className="mt-2 text-[0.95rem] text-muted">{name ? `Stay with it, ${name}. ` : ''}Your future self will thank you.</p>

          <div className="mt-6 space-y-3 text-left">
            {matches.length === 0 && <p className="text-center text-sm text-faint">{url ? 'Unblocked. Taking you back…' : 'No restriction applies here any more.'}</p>}
            {matches.map(({ block }) => (
              <Reason key={block.kind} block={block} host={host ?? ''} />
            ))}
            {kinds.has('unlock') && (
              <section className="panel px-4 py-3">
                <UnlockRequirements status={unlock} compact />
              </section>
            )}
            {kinds.has('limit') && (
              <section className="panel flex items-center justify-between px-4 py-3 text-sm">
                <span className="text-muted">Time limits reset in</span>
                <time className="text-lg font-semibold tabular-nums text-accent-ink">{formatResetCountdown(nextMidnight(now) - now)}</time>
              </section>
            )}
            {kinds.has('limit') && host && (
              <p className="text-center text-xs text-faint">
                {formatDuration(usageForDomain(usageToday, entry))} on {entry} today
              </p>
            )}
          </div>

          <div className="mt-7 grid gap-2.5">
            <a href="index.html" className="btn-primary h-11">
              <LayoutDashboard size={16} /> Open Dayframe dashboard
            </a>
            {!strict && matches.length > 0 && (
              <button type="button" className="btn-ghost h-11" disabled={waited < WAIT_S} onClick={() => allowFor(entry, EXCEPTION_MIN)}>
                <Clock size={15} /> {waited < WAIT_S ? `Allow ${EXCEPTION_MIN} minutes (wait ${WAIT_S - waited}s)` : `Allow ${entry} for ${EXCEPTION_MIN} minutes`}
              </button>
            )}
            {strict && (
              <p className="flex items-center justify-center gap-1.5 text-xs text-faint">
                <Lock size={12} /> Strict mode is on: there is no bypass from here.
              </p>
            )}
          </div>
        </div>
      </main>
    </>
  );
}

function Reason({ block, host }: { block: Block; host: string }) {
  const pomodoro = useStore('pomodoro');
  const settings = useStore('settings');
  const screen = useScreenTime();
  const { today } = useClock();
  const now = useNow(1000).getTime();
  if (block.kind === 'focus') {
    const rem = remainingMs(pomodoro, now);
    return (
      <section className="panel px-4 py-3">
        <div className="flex items-center justify-between text-sm">
          <span className="flex items-center gap-2 font-medium">
            <ShieldCheck size={15} className="text-accent-ink" /> {pomodoro.deep ? 'Deep work session' : 'Focus session'}
            {block.strict && <span className="chip bg-elev text-muted">strict</span>}
          </span>
          <span className="text-xl font-semibold tabular-nums text-accent-ink">{pomodoro.status === 'paused' ? 'Paused' : formatCountdown(rem)}</span>
        </div>
        {pomodoro.durationMs > 0 && <Progress className="mt-2 h-1.5" value={pomodoro.durationMs - rem} max={pomodoro.durationMs} label="Focus session progress" />}
        <p className="mt-1.5 text-xs text-faint">Unblocks automatically when the session ends.</p>
      </section>
    );
  }
  if (block.kind === 'unlock') {
    return (
      <section className="flex items-center gap-2 px-1 text-sm font-medium">
        <KeyRound size={15} className="text-accent-ink" /> Finish today's requirements to unlock
        {block.strict && <span className="chip bg-elev text-muted">strict</span>}
      </section>
    );
  }
  const limits = effectiveBox(settings.limits, today).value;
  const site = limits.sites.find((s) => block.domains.includes(s.domain) && (host === s.domain || host.endsWith(`.${s.domain}`)));
  const used = site ? usageForDomain(screen.days[today] ?? {}, site.domain) : 0;
  return (
    <section className="panel px-4 py-3">
      <div className="flex items-center justify-between text-sm">
        <span className="flex items-center gap-2 font-medium">
          <Timer size={15} className="text-high" /> Daily time limit reached
          {block.strict && <span className="chip bg-elev text-muted">strict</span>}
        </span>
        {site && <span className="tabular-nums text-muted">{site.minutes} min/day</span>}
      </div>
      {site && <Progress className="mt-2 h-1.5" value={used} max={site.minutes * 60_000} label="Time used today" tone="bad" />}
    </section>
  );
}
