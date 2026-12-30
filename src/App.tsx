import { lazy, Suspense, useEffect, useRef } from 'react';
import { setUI, useUI } from './storage/ui';
import { Header } from './components/layout/Header';
import { Greeting } from './components/layout/Greeting';
import { Dashboard } from './components/layout/Dashboard';
import { Background } from './components/layout/Background';
import { TaskEditor } from './features/tasks/TaskEditor';
import { EventEditor } from './features/agenda/EventEditor';
import { HabitDialog } from './features/habits/HabitDialog';
import { AnalyticsDialog } from './features/analytics/AnalyticsDialog';
import { SettingsDrawer } from './features/settings/SettingsDrawer';
import { Celebration } from './features/achievements/Celebration';
import { useAchievementWatcher } from './features/achievements/useAchievementWatcher';

const ZenMode = lazy(() => import('./features/zen/ZenMode'));

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable || !!t.closest('dialog[open]');
}

/** The New Tab dashboard: focused on today's priorities. Detailed tools live in app.html. */
export function App() {
  const zen = useUI((s) => s.zenMode);
  const main = useRef<HTMLDivElement>(null);
  useAchievementWatcher();

  // Startup timing (visible in DevTools → Performance; used by the browser perf test).
  useEffect(() => {
    performance.mark('dayframe:interactive');
  }, []);

  // Keep keyboard focus inside Zen mode while it is open.
  useEffect(() => {
    if (zen) main.current?.setAttribute('inert', '');
    else main.current?.removeAttribute('inert');
  }, [zen]);

  // Z toggles Zen mode (Escape exits, handled inside Zen mode).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return;
      if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        setUI({ zenMode: !zen });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zen]);

  return (
    <>
      <Background />
      <div ref={main} className="flex min-h-screen flex-col" aria-hidden={zen || undefined}>
        <Header />
        <Greeting />
        <Dashboard />
      </div>
      <TaskEditor />
      <EventEditor />
      <HabitDialog />
      <AnalyticsDialog />
      <SettingsDrawer />
      <Celebration />
      {zen && (
        <Suspense fallback={null}>
          <ZenMode />
        </Suspense>
      )}
    </>
  );
}
