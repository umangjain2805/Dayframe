import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import {
  BarChart3, Briefcase, CalendarDays, Code2, FolderGit2, GraduationCap, HeartPulse, KeyRound, Mic, LayoutDashboard, Menu as MenuIcon, MonitorSmartphone, Settings,
  ShieldCheck, Trophy, X,
} from 'lucide-react';
import { useStore } from '../../storage/store';
import { setUI } from '../../storage/ui';
import { Background } from '../../components/layout/Background';
import { SettingsDrawer } from '../../features/settings/SettingsDrawer';
import { TaskEditor } from '../../features/tasks/TaskEditor';
import { Celebration } from '../../features/achievements/Celebration';

const named = <T extends Record<string, ComponentType>>(p: Promise<T>, k: keyof T) => p.then((m) => ({ default: m[k] }));

// Each page is its own chunk, so opening one page never loads the others.
const ROUTES = {
  focus: lazy(() => named(import('../../features/focus/FocusPage'), 'FocusPage')),
  unlock: lazy(() => named(import('../../features/unlock/UnlockPage'), 'UnlockPage')),
  screentime: lazy(() => named(import('../../features/screentime/ScreenTimePage'), 'ScreenTimePage')),
  wellbeing: lazy(() => named(import('../../features/wellbeing/WellbeingPage'), 'WellbeingPage')),
  dsa: lazy(() => named(import('../../features/dev/DsaPage'), 'DsaPage')),
  learning: lazy(() => named(import('../../features/dev/LearningPage'), 'LearningPage')),
  projects: lazy(() => named(import('../../features/dev/ProjectsPage'), 'ProjectsPage')),
  internships: lazy(() => named(import('../../features/internships/InternshipsPage'), 'InternshipsPage')),
  speak: lazy(() => named(import('../../features/speaking/SpeakPage'), 'SpeakPage')),
  analytics: lazy(() => named(import('../../features/analytics/AnalyticsPage'), 'AnalyticsPage')),
  achievements: lazy(() => named(import('../../features/achievements/AchievementsPage'), 'AchievementsPage')),
};

type Route = keyof typeof ROUTES;

const TITLES: Record<Route, string> = {
  focus: 'Deep Work',
  unlock: 'Task-to-Unlock',
  screentime: 'Screen time',
  wellbeing: 'Digital wellbeing',
  dsa: 'DSA tracker',
  learning: 'Learning',
  projects: 'Projects',
  internships: 'Internships',
  speak: 'Speak & Reflect',
  analytics: 'Analytics',
  achievements: 'Achievements',
};

function readRoute(): Route {
  const r = window.location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  return (r in ROUTES ? r : 'focus') as Route;
}

function useRoute(): Route {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function AppShell() {
  const route = useRoute();
  const modules = useStore('settings').modules;
  const [navOpen, setNavOpen] = useState(false);
  const Page = ROUTES[route];

  useEffect(() => {
    document.title = `${TITLES[route]} · Dayframe`;
    setNavOpen(false);
    window.scrollTo(0, 0);
  }, [route]);

  const groups: { label: string; items: { id: Route; label: string; icon: typeof ShieldCheck; show?: boolean }[] }[] = [
    {
      label: 'Focus & limits',
      items: [
        { id: 'focus', label: 'Deep Work', icon: ShieldCheck },
        { id: 'unlock', label: 'Task-to-Unlock', icon: KeyRound },
        { id: 'screentime', label: 'Screen time', icon: MonitorSmartphone },
        { id: 'wellbeing', label: 'Shorts & Reels', icon: HeartPulse },
      ],
    },
    {
      label: 'Developer',
      items: [
        { id: 'dsa', label: 'DSA tracker', icon: Code2, show: modules.developer },
        { id: 'learning', label: 'Learning', icon: GraduationCap, show: modules.developer },
        { id: 'projects', label: 'Projects', icon: FolderGit2, show: modules.developer },
      ],
    },
    {
      label: 'Career & progress',
      items: [
        { id: 'internships', label: 'Internships', icon: Briefcase, show: modules.internships },
        { id: 'speak', label: 'Speak & Reflect', icon: Mic, show: modules.speaking },
        { id: 'analytics', label: 'Analytics', icon: BarChart3 },
        { id: 'achievements', label: 'Achievements', icon: Trophy, show: modules.achievements },
      ],
    },
  ];

  const nav = (
    <nav aria-label="Dayframe" className="flex h-full flex-col gap-5 overflow-y-auto p-4">
      <a href="index.html" className="flex items-center gap-2.5 px-2 text-[1.2rem] font-semibold">
        <CalendarDays size={24} className="text-accent" aria-hidden /> Dayframe
      </a>
      <a href="index.html" className="nav-link">
        <LayoutDashboard size={17} /> Dashboard
      </a>
      {groups.map((g) => {
        const items = g.items.filter((i) => i.show !== false);
        if (!items.length) return null;
        return (
          <div key={g.label}>
            <p className="mb-1 px-3 text-[11px] font-medium uppercase tracking-wide text-faint">{g.label}</p>
            <ul className="space-y-0.5">
              {items.map(({ id, label, icon: Icon }) => (
                <li key={id}>
                  <a href={`#/${id}`} className="nav-link" aria-current={route === id ? 'page' : undefined}>
                    <Icon size={17} /> {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <button type="button" className="nav-link mt-auto" onClick={() => setUI({ settingsOpen: true })}>
        <Settings size={17} /> Settings
      </button>
    </nav>
  );

  return (
    <>
      <Background />
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-[236px] shrink-0 border-r border-line/80 bg-card/40 lg:block">{nav}</aside>
        {navOpen && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
            <button type="button" className="absolute inset-0 bg-black/50" aria-label="Close navigation" onClick={() => setNavOpen(false)} />
            <aside className="absolute inset-y-0 left-0 w-[260px] border-r border-line bg-card animate-rise">{nav}</aside>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex h-14 items-center gap-3 border-b border-line/80 px-4 lg:hidden">
            <button type="button" className="icon-btn h-9 w-9" aria-label="Open navigation" onClick={() => setNavOpen(true)}>
              {navOpen ? <X size={18} /> : <MenuIcon size={18} />}
            </button>
            <span className="font-semibold">{TITLES[route]}</span>
          </div>
          <main className="mx-auto max-w-[1360px] px-4 py-6 sm:px-8 sm:py-8">
            <Suspense fallback={<div className="h-40 animate-pulse rounded-card bg-elev/40" aria-busy="true" />}>
              <Page />
            </Suspense>
          </main>
        </div>
      </div>
      <TaskEditor />
      <SettingsDrawer />
      <Celebration />
    </>
  );
}
