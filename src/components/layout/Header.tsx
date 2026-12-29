import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Globe, Search, Settings } from 'lucide-react';
import { useStore } from '../../storage/store';
import { setUI } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { formatHeaderDate } from '../../lib/date';
import { resolveQuery, SEARCH_ENGINES, toUrl } from '../../lib/search';

export function Header() {
  const { now } = useClock();
  return (
    <header className="flex h-[58px] shrink-0 items-center gap-4 border-b border-line/80 px-5 sm:px-10">
      <div className="flex w-[170px] shrink-0 items-center gap-3 lg:w-[260px]">
        <CalendarDays size={28} strokeWidth={1.7} className="text-accent" aria-hidden />
        <span className="text-[1.3rem] font-semibold tracking-[-0.01em]">Dayframe</span>
      </div>
      <div className="flex min-w-0 flex-1 justify-center">
        <SearchBar />
      </div>
      <div className="flex shrink-0 items-center justify-end gap-6 lg:w-[260px]">
        <time className="hidden text-[1.02rem] text-ink/90 sm:block" dateTime={now.toISOString().slice(0, 10)}>
          {formatHeaderDate(now)}
        </time>
        <span className="hidden h-7 w-px bg-line sm:block" aria-hidden />
        <button type="button" className="icon-btn h-9 w-9 text-ink/90" aria-label="Open settings" title="Settings" onClick={() => setUI({ settingsOpen: true })}>
          <Settings size={22} strokeWidth={1.7} />
        </button>
      </div>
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
    <form role="search" onSubmit={submit} className="w-full max-w-[676px]">
      <label className="flex h-10 items-center gap-3 rounded-lg border border-line bg-elev/50 px-3.5 transition-colors focus-within:border-accent/50 focus-within:bg-elev/80">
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
