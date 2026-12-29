import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { getState, setMany, useStore } from './storage/store';
import { ClockContext } from './hooks/useToday';
import { ThemeContext } from './hooks/useTheme';
import { useNow } from './hooks/useNow';
import { toDateKey } from './lib/date';
import { materializeRecurring, pruneOldTasks } from './lib/tasks';
import { applyTheme, resolveTheme } from './lib/theme';
import { Header } from './components/layout/Header';
import { Greeting } from './components/layout/Greeting';
import { Dashboard } from './components/layout/Dashboard';
import { Background } from './components/layout/Background';
import { Toast } from './components/ui/Toast';
import { TaskEditor } from './features/tasks/TaskEditor';
import { EventEditor } from './features/agenda/EventEditor';
import { HabitDialog } from './features/habits/HabitDialog';
import { AnalyticsDialog } from './features/analytics/AnalyticsDialog';
import { SettingsDrawer } from './features/settings/SettingsDrawer';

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

export function App() {
  const settings = useStore('settings');
  // Minute resolution is enough for the clock, greeting, agenda and day rollover.
  const now = useNow(60_000);
  const today = toDateKey(now);
  const prefersDark = usePrefersDark();
  const theme = resolveTheme(settings.theme, prefersDark);

  useLayoutEffect(() => applyTheme(theme, settings.accent), [theme, settings.accent]);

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
        <Background />
        <div className="flex min-h-screen flex-col lg:h-screen lg:overflow-y-auto">
          <Header />
          <Greeting />
          <Dashboard />
        </div>
        <TaskEditor />
        <EventEditor />
        <HabitDialog />
        <AnalyticsDialog />
        <SettingsDrawer />
        <Toast />
      </ClockContext.Provider>
    </ThemeContext.Provider>
  );
}
