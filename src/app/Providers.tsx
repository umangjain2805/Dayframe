import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { getState, setMany, useStore } from '../storage/store';
import { ClockContext } from '../hooks/useToday';
import { ThemeContext } from '../hooks/useTheme';
import { useNow } from '../hooks/useNow';
import { toDateKey } from '../lib/date';
import { materializeRecurring, pruneOldTasks } from '../lib/tasks';
import { applyTheme, resolveTheme } from '../lib/theme';
import { Toast } from '../components/ui/Toast';

function usePrefersDark(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = (e: MediaQueryListEvent) => setDark(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return dark;
}

/** Theme, shared clock and daily housekeeping for every Dayframe page. */
export function Providers({ children }: { children: ReactNode }) {
  const settings = useStore('settings');
  // Minute resolution is enough for the clock, greeting, agenda and day rollover.
  const now = useNow(60_000);
  const today = toDateKey(now);
  const prefersDark = usePrefersDark();
  const theme = useMemo(() => resolveTheme(settings.theme, prefersDark, settings.appearance), [settings.theme, prefersDark, settings.appearance]);

  useLayoutEffect(() => applyTheme(theme, settings.accent, settings.appearance), [theme, settings.accent, settings.appearance]);

  // Daily housekeeping: create today's recurring tasks, prune old completed tasks.
  useEffect(() => {
    const s = getState();
    const m = materializeRecurring(s.tasks, s.templates, today, Date.now());
    const tasks = pruneOldTasks(m.tasks, today);
    if (m.changed || tasks !== s.tasks) setMany({ tasks, templates: m.templates });
  }, [today]);

  const clock = useMemo(() => ({ now, today }), [now, today]);

  return (
    <ThemeContext.Provider value={theme}>
      <ClockContext.Provider value={clock}>
        {children}
        <Toast />
      </ClockContext.Provider>
    </ThemeContext.Provider>
  );
}
