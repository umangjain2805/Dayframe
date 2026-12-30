/// <reference types="chrome" />
/**
 * Scheduled Deep Work. When a schedule window begins (or the browser starts inside one),
 * the shared Pomodoro timer switches to a Deep Work session ending at the window's end.
 * Each occurrence starts at most once, so ending a non-strict session early sticks.
 */
import { normalizeKey } from '../lib/normalize';
import { activeScheduleWindow, nextScheduleStart } from '../lib/focus';
import { isLocked, startDeepWork } from '../lib/pomodoro';

export const SCHEDULE_ALARM = 'df-schedule';
const RUNTIME_KEY = 'focusRuntime';

let chain: Promise<unknown> = Promise.resolve();

async function run(notify: (title: string, message: string) => void) {
  const raw = await chrome.storage.local.get(['settings', 'pomodoro', RUNTIME_KEY]);
  const settings = normalizeKey('settings', raw.settings);
  const pomodoro = normalizeKey('pomodoro', raw.pomodoro);
  const started: string[] = Array.isArray(raw[RUNTIME_KEY]?.started) ? raw[RUNTIME_KEY].started.filter((s: unknown) => typeof s === 'string') : [];
  const now = Date.now();
  const schedules = settings.focus.schedules;

  const w = activeScheduleWindow(schedules, now);
  if (w && !started.includes(w.key) && w.end - now > 60_000) {
    const alreadyDeep = pomodoro.deep && pomodoro.status !== 'idle' && pomodoro.endsAt !== null && pomodoro.endsAt >= w.end;
    if (!isLocked(pomodoro) && !alreadyDeep) {
      const next = startDeepWork(pomodoro, { minutes: (w.end - now) / 60_000, strict: w.schedule.strict, scheduleId: w.schedule.id, endsAt: w.end }, now);
      await chrome.storage.local.set({ pomodoro: next, [RUNTIME_KEY]: { started: [...started, w.key].slice(-50) } });
      notify('Scheduled deep work started', `${w.schedule.label || 'Focus'} until ${new Date(w.end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Distracting sites are blocked.`);
    } else {
      await chrome.storage.local.set({ [RUNTIME_KEY]: { started: [...started, w.key].slice(-50) } });
    }
  }

  const nextStart = nextScheduleStart(schedules, now);
  if (nextStart) await chrome.alarms.create(SCHEDULE_ALARM, { when: nextStart + 200 });
  else await chrome.alarms.clear(SCHEDULE_ALARM);
}

export function checkSchedules(notify: (title: string, message: string) => void): Promise<void> {
  const r = chain.then(() => run(notify), () => run(notify));
  chain = r.catch((e: unknown) => console.warn('Dayframe: schedule check failed', e));
  return r;
}
