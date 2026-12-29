import { useEffect, useMemo, useRef } from 'react';
import { AlertCircle, CalendarDays, CalendarPlus, Plus, RefreshCw } from 'lucide-react';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { useStore } from '../../storage/store';
import { setUI } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { diffDays, formatShortDate, formatTime, nowMinutes, parseDateKey, timeToMinutes } from '../../lib/date';
import { upcomingTasks } from '../../lib/tasks';
import { useGoogleEvents } from './useGoogleEvents';

interface AgendaItem {
  key: string;
  time: string | null;
  end: string | null;
  title: string;
  kind: 'event' | 'task' | 'google';
  done: boolean;
  onOpen?: () => void;
}

export function AgendaWidget() {
  const events = useStore('events');
  const tasks = useStore('tasks');
  const clock24h = useStore('settings').clock24h;
  const { today, now } = useClock();
  const google = useGoogleEvents(today);
  const nowMin = nowMinutes(now);

  const items = useMemo<AgendaItem[]>(() => {
    const list: AgendaItem[] = [
      ...events
        .filter((e) => e.date === today)
        .map((e) => ({
          key: `e-${e.id}`,
          time: e.start,
          end: e.end,
          title: e.title,
          kind: 'event' as const,
          done: false,
          onOpen: () => setUI({ editEventId: e.id }),
        })),
      ...tasks
        .filter((t) => t.dueDate === today && t.dueTime)
        .map((t) => ({
          key: `t-${t.id}`,
          time: t.dueTime,
          end: null,
          title: t.title,
          kind: 'task' as const,
          done: t.completed,
          onOpen: () => setUI({ editTaskId: t.id }),
        })),
      ...google.events.map((g) => ({
        key: `g-${g.id}`,
        time: g.start,
        end: g.end,
        title: g.title,
        kind: 'google' as const,
        done: false,
      })),
    ];
    return list.sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title));
  }, [events, tasks, google.events, today]);

  // Highlight the event in progress, otherwise the next upcoming one.
  const activeKey = useMemo(() => {
    const timed = items.filter((i) => i.time);
    const ongoing = timed.find((i) => i.end && timeToMinutes(i.time!) <= nowMin && nowMin < timeToMinutes(i.end));
    return (ongoing ?? timed.find((i) => timeToMinutes(i.time!) >= nowMin && !i.done))?.key ?? null;
  }, [items, nowMin]);

  // Keep the current/next item visible when the list is taller than the card.
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = scrollRef.current;
    const el = box?.querySelector<HTMLElement>('[data-active="true"]');
    if (!box || !el) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop || top + el.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = Math.max(0, top - box.clientHeight / 2 + el.offsetHeight / 2);
    }
  }, [activeKey]);

  const upcoming = useMemo(() => upcomingTasks(tasks, today, 7).slice(0, 4), [tasks, today]);
  const upcomingEvents = useMemo(
    () =>
      events
        .filter((e) => diffDays(today, e.date) > 0 && diffDays(today, e.date) <= 7)
        .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
        .slice(0, 3),
    [events, today],
  );

  return (
    <WidgetCard
      title="Today’s agenda"
      titleId="w-agenda"
      right={
        <>
          <span className="mr-1 text-[0.9rem] text-ink/90">{formatShortDate(today)}</span>
          {google.status === 'loading' && <RefreshCw size={14} className="animate-spin text-faint" aria-label="Syncing calendar" />}
          {google.status === 'error' && (
            <button
              type="button"
              className="icon-btn h-7 w-7 text-high"
              title={`${google.error ?? 'Sync failed'} (click to open settings)`}
              aria-label="Calendar sync problem, open settings"
              onClick={() => setUI({ settingsOpen: true, settingsSection: 'integrations' })}
            >
              <AlertCircle size={15} />
            </button>
          )}
          <button type="button" className="icon-btn h-7 w-7" aria-label="Add event" title="Add event" onClick={() => setUI({ editEventId: 'new' })}>
            <Plus size={16} />
          </button>
        </>
      }
    >
      <div ref={scrollRef} className="scroll-area relative flex-1 px-6 pb-4 pt-3">
        {items.length === 0 ? (
          <div className="flex h-full min-h-[100px] flex-col items-center justify-center gap-2 text-center">
            <CalendarDays size={24} className="text-faint" />
            <p className="text-sm text-muted">Nothing scheduled for today.</p>
            <button type="button" className="btn-ghost h-8 text-xs" onClick={() => setUI({ editEventId: 'new' })}>
              <CalendarPlus size={14} /> Add an event
            </button>
          </div>
        ) : (
          <ol className="relative" aria-label="Today's schedule">
            {items.map((item, i) => {
              const active = item.key === activeKey;
              const past = !active && item.time !== null && timeToMinutes(item.end ?? item.time) < nowMin;
              return (
                <li key={item.key} data-active={active} className="relative flex min-h-[37px] items-stretch">
                  <span className={`w-[84px] shrink-0 pt-[7px] pr-4 text-right text-[0.9rem] tabular-nums ${past ? 'text-faint' : 'text-muted'}`}>
                    {item.time ? formatTime(item.time, clock24h) : 'All day'}
                  </span>
                  <span className="relative flex w-5 shrink-0 justify-center" aria-hidden>
                    {i > 0 && <span className="absolute top-0 h-[16px] w-[2px] bg-line" />}
                    {i < items.length - 1 && <span className="absolute bottom-0 top-[16px] w-[2px] bg-line" />}
                    <span
                      className={`relative z-10 mt-[11px] h-[10px] w-[10px] rounded-full ${
                        active ? 'bg-accent shadow-[0_0_0_4px_rgb(var(--accent)/0.15)]' : 'bg-faint'
                      }`}
                    />
                  </span>
                  <span className="min-w-0 flex-1 pl-3 pt-[5px]">
                    {item.onOpen ? (
                      <button
                        type="button"
                        onClick={item.onOpen}
                        className={`block max-w-full truncate text-left text-[0.98rem] hover:text-accent-ink ${
                          item.done ? 'text-faint line-through' : past ? 'text-ink/70' : 'text-ink'
                        }`}
                        title={item.kind === 'task' ? 'Task · click to edit' : 'Event · click to edit'}
                      >
                        {item.title}
                      </button>
                    ) : (
                      <span className={`flex items-center gap-2 truncate text-[0.98rem] ${past ? 'text-ink/70' : 'text-ink'}`} title="From Google Calendar">
                        <span className="truncate">{item.title}</span>
                        <span className="rounded bg-elev px-1 text-[10px] font-medium uppercase tracking-wide text-faint">Google</span>
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        )}

        {(upcoming.length > 0 || upcomingEvents.length > 0) && (
          <div className="mt-4 border-t border-line/80 pt-3">
            <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-faint">Upcoming</h3>
            <ul className="space-y-1">
              {upcomingEvents.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => setUI({ editEventId: e.id })} className="flex w-full items-center gap-3 text-left text-sm hover:text-accent-ink">
                    <span className="w-[84px] shrink-0 pr-4 text-right text-xs text-muted">
                      {parseDateKey(e.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}
                    </span>
                    <span className="truncate text-ink/90">
                      {e.title} <span className="text-faint">· {formatTime(e.start, clock24h)}</span>
                    </span>
                  </button>
                </li>
              ))}
              {upcoming.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setUI({ editTaskId: t.id })} className="flex w-full items-center gap-3 text-left text-sm hover:text-accent-ink">
                    <span className="w-[84px] shrink-0 pr-4 text-right text-xs text-muted">
                      {parseDateKey(t.dueDate).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}
                    </span>
                    <span className="truncate text-ink/90">
                      {t.title}
                      <span className="text-faint"> · due{t.dueTime ? ` ${formatTime(t.dueTime, clock24h)}` : ''}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </WidgetCard>
  );
}
