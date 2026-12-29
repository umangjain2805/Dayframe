import { useStore } from '../../storage/store';
import { setUI } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { formatClock, greetingFor, subtitleFor } from '../../lib/date';

export function Greeting() {
  const { now } = useClock();
  const settings = useStore('settings');
  const hour = now.getHours();
  const name = settings.userName.trim();

  return (
    <div className="flex shrink-0 items-center justify-between gap-6 px-5 pb-[clamp(0.75rem,2.2vh,1.6rem)] pt-[clamp(0.75rem,2.3vh,1.4rem)] sm:px-10">
      <div className="min-w-0">
        <h1 className="truncate text-[clamp(1.8rem,2.7vw,2.75rem)] font-semibold leading-tight tracking-[-0.02em]">
          {greetingFor(hour)}
          {name ? ', ' : ''}
          {name && (
            <button
              type="button"
              className="text-accent-ink hover:underline hover:decoration-2 hover:underline-offset-4"
              onClick={() => setUI({ settingsOpen: true, settingsSection: 'profile' })}
              title="Change name"
            >
              {name}
            </button>
          )}
        </h1>
        <p className="mt-1 truncate text-[clamp(0.95rem,1.1vw,1.15rem)] text-muted">{subtitleFor(hour)}</p>
      </div>
      <time
        className="shrink-0 text-[clamp(2rem,3.1vw,3.2rem)] font-semibold leading-none tracking-[-0.02em] tabular-nums"
        dateTime={now.toISOString()}
        aria-label={`Current time ${formatClock(now, settings.clock24h)}`}
      >
        {formatClock(now, settings.clock24h)}
      </time>
    </div>
  );
}
