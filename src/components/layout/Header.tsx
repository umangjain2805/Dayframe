import { useEffect, useRef, useState } from 'react';
import { BarChart3, Briefcase, CalendarDays, Code2, Globe, LayoutGrid, Mic, Search, Settings, ShieldCheck, Sparkles } from 'lucide-react';
import { useStore } from '../../storage/store';
import { setUI, useUI } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { formatHeaderDate } from '../../lib/date';
import { resolveQuery, SEARCH_ENGINES, toUrl } from '../../lib/search';

/** Links to the dedicated pages (app.html), shown as compact icons on the New Tab. */
function useNavItems() {
  const modules = useStore('settings').modules;
  return [
    { href: 'app.html#/focus', label: 'Focus & limits', icon: ShieldCheck, show: true },
    { href: 'app.html#/dsa', label: 'Developer', icon: Code2, show: modules.developer },
    { href: 'app.html#/internships', label: 'Internships', icon: Briefcase, show: modules.internships },
    { href: 'app.html#/speak', label: 'Speak & Reflect', icon: Mic, show: modules.speaking },
    { href: 'app.html#/analytics', label: 'Analytics', icon: BarChart3, show: true },
  ].filter((i) => i.show);
}

export function Header() {
  const { now } = useClock();
  const nav = useNavItems();
  const edit = useUI((s) => s.arrangeMode);
  return (
    <header className="glass-bar sticky top-0 z-40 flex h-[60px] shrink-0 items-center gap-4 border-b border-line/60 px-5 sm:px-8">
      <div className="flex shrink-0 items-center gap-3 lg:w-[230px]">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/12 ring-1 ring-accent/25"><CalendarDays size={20} strokeWidth={1.9} className="text-accent" aria-hidden /></span>
        <span className="hidden text-[1.3rem] font-semibold tracking-[-0.01em] sm:inline">Dayframe</span>
      </div>
      <div className="flex min-w-0 flex-1 justify-center">
        <SearchBar />
      </div>
      <nav aria-label="Dayframe pages" className="flex shrink-0 items-center justify-end gap-1 lg:min-w-[230px]">
        {nav.map(({ href, label, icon: Icon }) => (
          <a key={href} href={href} className="icon-btn h-9 w-9 text-ink/80" aria-label={label} title={label}>
            <Icon size={19} strokeWidth={1.8} />
          </a>
        ))}
        <span className="mx-1.5 hidden h-6 w-px bg-line md:block" aria-hidden />
        <button type="button" className="icon-btn h-9 w-9 text-ink/80" aria-label="Zen mode" title="Zen mode (Z)" onClick={() => setUI({ zenMode: true })}>
          <Sparkles size={19} strokeWidth={1.8} />
        </button>
        <button
          type="button"
          className={`icon-btn h-9 w-9 ${edit ? 'bg-accent/15 text-accent-ink' : 'text-ink/80'}`}
          aria-label="Edit layout"
          aria-pressed={edit}
          title="Edit layout"
          onClick={() => setUI({ arrangeMode: !edit })}
        >
          <LayoutGrid size={19} strokeWidth={1.8} />
        </button>
        <time className="ml-2 hidden whitespace-nowrap text-[1rem] text-ink/90 xl:block" dateTime={now.toISOString().slice(0, 10)}>
          {formatHeaderDate(now)}
        </time>
        <button type="button" className="icon-btn ml-1 h-9 w-9 text-ink/90" aria-label="Open settings" title="Settings" onClick={() => setUI({ settingsOpen: true })}>
          <Settings size={21} strokeWidth={1.7} />
        </button>
      </nav>
    </header>
  );
}

function SearchBar() {
  const settings = useStore('settings');
  const [q, setQ] = useState('');
  const ref = useRef<HTMLInputElement>(null);

  // "/" focuses search from anywhere (except while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const url = resolveQuery(q, settings.searchEngine, settings.customSearchUrl);
    if (url) window.location.assign(url);
  };

  const isUrl = !!toUrl(q);
  const engineName = settings.searchEngine === 'custom' ? 'custom search' : SEARCH_ENGINES[settings.searchEngine].name;

  return (
    <form role="search" onSubmit={submit} className="w-full max-w-[640px]">
      <label className="flex h-10 items-center gap-3 rounded-full border border-line bg-elev/50 px-4 shadow-sm transition-all hover:border-faint/50 focus-within:border-accent/50 focus-within:bg-elev/80 focus-within:shadow-[0_0_0_3px_rgb(var(--accent)/0.14)]">
        {isUrl ? <Globe size={20} className="shrink-0 text-muted" aria-hidden /> : <Search size={20} className="shrink-0 text-muted" aria-hidden />}
        <input
          ref={ref}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search the web or type a URL"
          aria-label={`Search with ${engineName} or enter a URL`}
          className="h-full min-w-0 flex-1 bg-transparent text-[0.98rem] text-ink placeholder:text-muted focus:outline-none"
          autoComplete="off"
          spellCheck={false}
        />
        <kbd className="hidden rounded border border-line px-1.5 text-[11px] text-faint md:inline">/</kbd>
      </label>
    </form>
  );
}
