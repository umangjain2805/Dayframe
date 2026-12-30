import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Copy, Download, ExternalLink, ImagePlus, LayoutGrid, Link2Off, RefreshCw, RotateCcw, Upload, X } from 'lucide-react';
import type { Appearance, SearchEngineId, Settings, ThemeMode, WidgetId } from '../../types';
import { ConfirmDialog } from '../../components/ui/Modal';
import { idbVideoStore } from '../../lib/speakingVideo';
import { Field, Segmented, Switch } from '../../components/ui/controls';
import { getState, resetAll, setKey, setMany, useStore } from '../../storage/store';
import { setUI, toast, useUI } from '../../storage/ui';
import { ACCENT_PRESETS, isHexColor } from '../../lib/color';
import { defaultSettings } from '../../lib/defaults';
import { isExtension } from '../../lib/env';
import { buildExport, parseImport } from '../../lib/importExport';
import { isReelId, isShortId, normShortsUsage } from '../../lib/wellbeing';
import { normScreenTimeData } from '../../lib/screentime';
import { ALL_WIDGETS, DEFAULT_HIDDEN, defaultGrid, widgetLabel } from '../../lib/grid';
import { isValidSearchTemplate, SEARCH_ENGINES } from '../../lib/search';
import { BACKGROUND_PRESETS } from '../../lib/theme';
import { useResolvedTheme } from '../../hooks/useTheme';
import { disconnect, authorize, redirectUrl, requestIdentityPermission } from '../../services/googleCalendar';
import { PomodoroSettingsDialog } from '../pomodoro/PomodoroSettingsDialog';
import { WellbeingSettingsSection } from '../wellbeing/WellbeingSettings';
import { clearScreenTimeHistory, clearShortsHistory } from '../wellbeing/useShortsUsage';
import { protectSettings } from '../../lib/protect';
import { PermissionsSection } from './SiteAccess';


function patchAppearance(patch: Partial<Appearance>) {
  setKey('settings', (s) => ({ ...s, appearance: { ...s.appearance, ...patch } }));
}

function patchSettings(patch: Partial<Settings>) {
  setKey('settings', (s) => ({ ...s, ...patch }));
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={`settings-${id}`} className="border-b border-line px-6 py-5 last:border-b-0">
      <h3 className="mb-3 text-sm font-semibold text-ink">{title}</h3>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function SettingsDrawer() {
  const open = useUI((s) => s.settingsOpen);
  const section = useUI((s) => s.settingsSection);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    if (!open && dlg.open) dlg.close();
    if (open && section) {
      requestAnimationFrame(() => document.getElementById(`settings-${section}`)?.scrollIntoView({ block: 'start' }));
    }
  }, [open, section]);

  const close = () => setUI({ settingsOpen: false, settingsSection: null });

  return (
    <dialog
      ref={ref}
      aria-label="Settings"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onMouseDown={(e) => e.target === ref.current && close()}
      className="m-0 ml-auto h-full max-h-full w-full max-w-[440px] border-l border-line bg-card p-0 text-ink shadow-2xl"
    >
      {open && (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line px-6 py-4">
            <h2 className="text-lg font-semibold">Settings</h2>
            <button type="button" className="icon-btn" onClick={close} aria-label="Close settings">
              <X size={18} />
            </button>
          </div>
          <div className="scroll-area flex-1">
            <SettingsBody />
          </div>
        </div>
      )}
    </dialog>
  );
}

function SettingsBody() {
  const settings = useStore('settings');
  const bgImage = useStore('bgImage');
  const theme = useResolvedTheme();
  const [name, setName] = useState(settings.userName);
  const [customAccent, setCustomAccent] = useState(settings.accent);
  const [customSearch, setCustomSearch] = useState(settings.customSearchUrl);
  const [timerOpen, setTimerOpen] = useState(false);
  const [confirm, setConfirm] = useState<'settings' | 'all' | null>(null);
  const [importText, setImportText] = useState<{ data: ReturnType<typeof parseImport>; name: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);

  useEffect(() => setName(settings.userName), [settings.userName]);
  useEffect(() => setCustomAccent(settings.accent), [settings.accent]);

  const toggleWidget = (id: WidgetId, visible: boolean) =>
    patchSettings({ hiddenWidgets: visible ? settings.hiddenWidgets.filter((w) => w !== id) : [...settings.hiddenWidgets, id] });

  const exportData = async () => {
    const raw = isExtension ? await chrome.storage.local.get(['shorts', 'reels', 'screentime']) : {};
    const file = buildExport(getState(), new Date(), {
      shorts: normShortsUsage(raw.shorts, isShortId),
      reels: normShortsUsage(raw.reels, isReelId),
      screentime: normScreenTimeData(raw.screentime),
    });
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dayframe-backup-${file.exportedAt.slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Backup downloaded.');
  };

  const onImportFile = async (file: File) => {
    if (file.size > 15 * 1024 * 1024) return toast('That file is too large to be a Dayframe backup.', 'error');
    const result = parseImport(await file.text());
    if (!result.ok) return toast(result.error, 'error');
    setImportText({ data: result, name: file.name });
  };

  const onImage = async (file: File) => {
    if (!file.type.startsWith('image/')) return toast('Please choose an image file.', 'error');
    try {
      const dataUrl = await compressImage(file);
      setMany({ bgImage: dataUrl, settings: { ...getState().settings, background: { ...settings.background, type: 'image' } } });
    } catch {
      toast('Could not load that image.', 'error');
    }
  };

  return (
    <>
      <Section id="profile" title="Profile">
        <Field label="Your name">
          <input
            className="input"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() !== settings.userName && patchSettings({ userName: name.trim() })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        </Field>
      </Section>

      <Section id="appearance" title="Appearance">
        <div>
          <span className="label">Theme</span>
          <Segmented<ThemeMode>
            label="Theme"
            value={settings.theme}
            onChange={(theme) => patchSettings({ theme })}
            options={[
              { value: 'dark', label: 'Dark' },
              { value: 'light', label: 'Light' },
              { value: 'amoled', label: 'AMOLED' },
              { value: 'system', label: 'System' },
              { value: 'custom', label: 'Custom' },
            ]}
          />
        </div>
        {settings.theme === 'custom' && (
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-line p-3 text-xs text-muted">
            <label className="flex flex-col gap-1">
              Base
              <select className="input h-8 text-xs" value={settings.appearance.custom.base} onChange={(e) => patchAppearance({ custom: { ...settings.appearance.custom, base: e.target.value as 'dark' | 'light' } })}>
                <option value="dark">Dark</option>
                <option value="light">Light</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              Background
              <input type="color" className="h-8 w-full cursor-pointer rounded border border-line bg-transparent" value={settings.appearance.custom.bg} onChange={(e) => patchAppearance({ custom: { ...settings.appearance.custom, bg: e.target.value.toLowerCase() } })} aria-label="Custom background color" />
            </label>
            <label className="flex flex-col gap-1">
              Cards
              <input type="color" className="h-8 w-full cursor-pointer rounded border border-line bg-transparent" value={settings.appearance.custom.surface} onChange={(e) => patchAppearance({ custom: { ...settings.appearance.custom, surface: e.target.value.toLowerCase() } })} aria-label="Custom card color" />
            </label>
          </div>
        )}
        <div>
          <span className="label">Accent color</span>
          <div className="flex flex-wrap items-center gap-2">
            {ACCENT_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                aria-label={p.name}
                aria-pressed={settings.accent === p.value}
                title={p.name}
                onClick={() => patchSettings({ accent: p.value })}
                className={`h-8 w-8 rounded-full ring-offset-2 ring-offset-card transition ${settings.accent === p.value ? 'ring-2 ring-ink' : ''}`}
                style={{ background: p.value }}
              />
            ))}
            <label className="ml-1 flex items-center gap-2 text-xs text-muted" title="Custom color">
              <input
                type="color"
                value={isHexColor(customAccent) ? customAccent : '#74deb0'}
                onChange={(e) => {
                  setCustomAccent(e.target.value);
                  patchSettings({ accent: e.target.value.toLowerCase() });
                }}
                className="h-8 w-10 cursor-pointer rounded border border-line bg-transparent"
                aria-label="Custom accent color"
              />
              Custom
            </label>
          </div>
        </div>
        <div>
          <span className="label">Background</span>
          <div className="grid grid-cols-4 gap-2">
            <BgSwatch label="Plain" active={settings.background.type === 'none'} style={{ background: 'rgb(var(--bg))' }} onClick={() => patchSettings({ background: { ...settings.background, type: 'none' } })} />
            {Object.entries(BACKGROUND_PRESETS).map(([key, p]) => (
              <BgSwatch
                key={key}
                label={p.name}
                active={settings.background.type === 'preset' && settings.background.preset === key}
                style={{ background: `${p.css(theme.light)}, rgb(var(--bg))` }}
                onClick={() => patchSettings({ background: { ...settings.background, type: 'preset', preset: key } })}
              />
            ))}
            <BgSwatch
              label={bgImage ? 'Photo' : 'Upload'}
              active={settings.background.type === 'image'}
              style={bgImage ? { backgroundImage: `url(${bgImage})`, backgroundSize: 'cover' } : {}}
              onClick={() => (bgImage ? patchSettings({ background: { ...settings.background, type: 'image' } }) : imgRef.current?.click())}
            >
              {!bgImage && <ImagePlus size={16} className="text-muted" />}
            </BgSwatch>
          </div>
          <input ref={imgRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && void onImage(e.target.files[0])} />
          {bgImage && (
            <div className="mt-2 flex gap-2">
              <button type="button" className="btn-ghost h-8 text-xs" onClick={() => imgRef.current?.click()}>
                Replace photo
              </button>
              <button
                type="button"
                className="btn-ghost h-8 text-xs"
                onClick={() => setMany({ bgImage: null, settings: { ...getState().settings, background: { ...settings.background, type: 'none' } } })}
              >
                Remove photo
              </button>
            </div>
          )}
          {settings.background.type === 'image' && (
            <>
              <label className="mt-3 block text-xs text-muted">
                Blur: {settings.appearance.blur}px
                <input type="range" min={0} max={30} step={1} value={settings.appearance.blur} onChange={(e) => patchAppearance({ blur: Number(e.target.value) })} className="mt-1 w-full accent-[rgb(var(--accent))]" />
              </label>
              <label className="mt-3 block text-xs text-muted">
                Brightness: {Math.round(settings.appearance.brightness * 100)}%
                <input type="range" min={0.3} max={1.3} step={0.05} value={settings.appearance.brightness} onChange={(e) => patchAppearance({ brightness: Number(e.target.value) })} className="mt-1 w-full accent-[rgb(var(--accent))]" />
              </label>
            </>
          )}
          {settings.background.type === 'image' && (
            <label className="mt-3 block text-xs text-muted">
              Dim photo: {Math.round(settings.background.dim * 100)}%
              <input
                type="range"
                min={0}
                max={0.9}
                step={0.05}
                value={settings.background.dim}
                onChange={(e) => patchSettings({ background: { ...settings.background, dim: Number(e.target.value) } })}
                className="mt-1 w-full accent-[rgb(var(--accent))]"
              />
            </label>
          )}
        </div>
        <label className="block text-xs text-muted">
          Widget opacity: {Math.round(settings.appearance.widgetOpacity * 100)}%
          <input type="range" min={0.4} max={1} step={0.05} value={settings.appearance.widgetOpacity} onChange={(e) => patchAppearance({ widgetOpacity: Number(e.target.value) })} className="mt-1 w-full accent-[rgb(var(--accent))]" />
        </label>
        <div>
          <span className="label">Animations</span>
          <Segmented<Appearance['reducedMotion']>
            label="Reduced motion"
            value={settings.appearance.reducedMotion}
            onChange={(reducedMotion) => patchAppearance({ reducedMotion })}
            options={[
              { value: 'system', label: 'Follow system' },
              { value: 'off', label: 'On' },
              { value: 'on', label: 'Reduced' },
            ]}
          />
        </div>
      </Section>

      <Section id="widgets" title="Widgets & layout">
        <div className="divide-y divide-line rounded-xl border border-line px-4">
          {ALL_WIDGETS.map((w) => (
            <Switch key={w} label={widgetLabel(w)} checked={!settings.hiddenWidgets.includes(w)} onChange={(v) => toggleWidget(w, v)} />
          ))}
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost h-9 flex-1 text-sm" onClick={() => setUI({ arrangeMode: true, settingsOpen: false })}>
            <LayoutGrid size={15} /> Edit layout
          </button>
          <button type="button" className="btn-ghost h-9 text-sm" onClick={() => patchSettings({ grid: defaultGrid(), hiddenWidgets: [...DEFAULT_HIDDEN] })}>
            <RotateCcw size={15} /> Default
          </button>
        </div>
      </Section>

      <Section id="search" title="Search">
        <Field label="Search engine">
          <select className="input" value={settings.searchEngine} onChange={(e) => patchSettings({ searchEngine: e.target.value as SearchEngineId })}>
            {Object.entries(SEARCH_ENGINES).map(([k, v]) => (
              <option key={k} value={k}>
                {v.name}
              </option>
            ))}
            <option value="custom">Custom…</option>
          </select>
        </Field>
        {settings.searchEngine === 'custom' && (
          <Field label="Custom search URL" hint={<>Use %s where the query goes, e.g. https://example.com/search?q=%s</>}>
            <input
              className="input"
              value={customSearch}
              onChange={(e) => setCustomSearch(e.target.value)}
              onBlur={() => patchSettings({ customSearchUrl: customSearch.trim() })}
              placeholder="https://example.com/search?q=%s"
            />
            {customSearch && !isValidSearchTemplate(customSearch) && (
              <span className="mt-1 block text-xs text-high">Must start with http(s):// and include %s. Google is used until fixed.</span>
            )}
          </Field>
        )}
      </Section>

      <Section id="clock" title="Clock & timer">
        <Switch label="24-hour clock" checked={settings.clock24h} onChange={(v) => patchSettings({ clock24h: v })} />
        <button type="button" className="btn-ghost h-9 w-full text-sm" onClick={() => setTimerOpen(true)}>
          Pomodoro durations & notifications…
        </button>
        <PomodoroSettingsDialog open={timerOpen} onClose={() => setTimerOpen(false)} />
      </Section>

      <Section id="wellbeing" title="Digital wellbeing">
        <WellbeingSettingsSection />
        <a href="app.html#/wellbeing" className="btn-ghost h-9 w-full text-sm">
          <ExternalLink size={14} /> Reels limiter, history & more
        </a>
      </Section>

      <Section id="modules" title="Modules">
        <div className="divide-y divide-line rounded-xl border border-line px-4">
          <Switch label="Developer tools" description="DSA tracker, learning roadmaps and projects" checked={settings.modules.developer} onChange={(developer) => patchSettings({ modules: { ...settings.modules, developer } })} />
          <Switch label="Internship tracker" checked={settings.modules.internships} onChange={(internships) => patchSettings({ modules: { ...settings.modules, internships } })} />
          <Switch label="Speak & Reflect" description="Recorded speaking practice. Videos stay on this device and are deleted after 5 days" checked={settings.modules.speaking} onChange={(speaking) => patchSettings({ modules: { ...settings.modules, speaking } })} />
          <Switch label="Achievements & celebrations" checked={settings.modules.achievements} onChange={(achievements) => patchSettings({ modules: { ...settings.modules, achievements } })} />
          <Switch label="Reminder notifications" description="Interviews, follow-ups, deadlines and DSA revisions" checked={settings.modules.reminders} onChange={(reminders) => patchSettings({ modules: { ...settings.modules, reminders } })} />
        </div>
        <p className="text-xs text-faint">Turning a module off hides it; its data is kept.</p>
      </Section>

      <Section id="permissions" title="Site access">
        <PermissionsSection />
      </Section>

      <Section id="integrations" title="Google Calendar (optional)">
        <GoogleSection />
      </Section>

      <Section id="data" title="Your data">
        <p className="text-xs text-faint">Everything is stored locally in this browser. Export a backup to move it between devices.</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-ghost h-9 text-sm" onClick={() => void exportData()}>
            <Download size={15} /> Export JSON
          </button>
          <button type="button" className="btn-ghost h-9 text-sm" onClick={() => fileRef.current?.click()}>
            <Upload size={15} /> Import JSON
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void onImportFile(f);
          }}
        />
        <div className="grid grid-cols-2 gap-2 pt-2">
          <button type="button" className="btn-danger h-9 text-sm" onClick={() => setConfirm('settings')}>
            Reset settings
          </button>
          <button type="button" className="btn-danger h-9 text-sm" onClick={() => setConfirm('all')}>
            Erase all data
          </button>
        </div>
      </Section>

      <ConfirmDialog
        open={!!importText}
        onClose={() => setImportText(null)}
        title="Import backup?"
        message={
          importText?.data.ok ? (
            <>
              <strong className="text-ink">{importText.name}</strong> contains {importText.data.summary}. Importing replaces the matching data in this
              browser. Consider exporting a backup first.
            </>
          ) : null
        }
        confirmLabel="Replace & import"
        danger
        onConfirm={() => {
          if (importText?.data.ok) {
            const data = { ...importText.data.data };
            if (data.settings) data.settings = protectSettings(getState().settings, data.settings);
            setMany(data);
            const h = importText.data.history;
            if (h && isExtension) void chrome.runtime.sendMessage({ type: 'history:import', shorts: h.shorts, reels: h.reels, screentime: h.screentime }).catch(() => undefined);
            toast('Backup imported.');
          }
        }}
      />
      <ConfirmDialog
        open={confirm === 'settings'}
        onClose={() => setConfirm(null)}
        title="Reset settings?"
        message="Theme, appearance, layout, search, timer, focus, limit and wellbeing settings return to their defaults (strict-mode protections still apply). Your tasks, trackers, notes and history are kept."
        confirmLabel="Reset settings"
        danger
        onConfirm={() => {
          const fresh = protectSettings(settings, defaultSettings());
          setMany({ settings: { ...fresh, userName: settings.userName }, bgImage: null });
          toast('Settings reset.');
        }}
      />
      <ConfirmDialog
        open={confirm === 'all'}
        onClose={() => setConfirm(null)}
        title="Erase all data?"
        message="This permanently deletes all tasks, habits, events, notes, links, statistics, developer and internship data, speaking practice (including recordings), screen time, Shorts/Reels history and settings in this browser. Today's usage counts are kept and strict-mode protections still apply. This cannot be undone."
        confirmLabel="Erase everything"
        danger
        onConfirm={() => {
          const kept = protectSettings(settings, defaultSettings());
          resetAll();
          setKey('settings', (s) => ({ ...s, wellbeing: kept.wellbeing, reels: kept.reels, unlock: kept.unlock, limits: kept.limits }));
          void idbVideoStore.clear().catch(() => undefined);
          void clearShortsHistory().catch(() => undefined);
          void clearScreenTimeHistory().catch(() => undefined);
          if (isExtension) void disconnect();
          toast('All data erased.');
        }}
      />
    </>
  );
}

function BgSwatch({ label, active, style, onClick, children }: { label: string; active: boolean; style: React.CSSProperties; onClick: () => void; children?: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className="group text-center">
      <span
        className={`flex h-12 items-center justify-center rounded-lg border transition ${active ? 'border-accent ring-2 ring-accent/40' : 'border-line group-hover:border-faint'}`}
        style={style}
      >
        {children}
      </span>
      <span className="mt-1 block text-[11px] text-muted">{label}</span>
    </button>
  );
}

function GoogleSection() {
  const settings = useStore('settings');
  const [clientId, setClientId] = useState(settings.google.clientId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!isExtension) {
    return <p className="text-xs text-faint">Available once Dayframe is installed as a browser extension.</p>;
  }

  const redirect = redirectUrl();
  const connect = async () => {
    setError('');
    const id = clientId.trim();
    if (!/\.apps\.googleusercontent\.com$/.test(id)) return setError('Enter a valid OAuth Client ID (ends with .apps.googleusercontent.com).');
    setBusy(true);
    try {
      const granted = await requestIdentityPermission();
      if (!granted) throw new Error('Permission was not granted.');
      await authorize(id, true);
      patchSettings({ google: { clientId: id, connected: true } });
      toast('Google Calendar connected.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not connect.');
    } finally {
      setBusy(false);
    }
  };

  const disconnectNow = async () => {
    await disconnect();
    patchSettings({ google: { ...settings.google, connected: false } });
    toast('Google Calendar disconnected.');
  };

  return (
    <>
      <p className="text-xs leading-relaxed text-faint">
        Shows today’s events from your primary Google Calendar in the agenda (read-only). Requires your own OAuth Client ID (see README).
        Dayframe only contacts Google while this is connected.
      </p>
      <Field label="Authorized redirect URI (copy into Google Cloud)">
        <div className="flex gap-2">
          <input className="input font-mono text-xs" readOnly value={redirect} onFocus={(e) => e.target.select()} />
          <button
            type="button"
            className="btn-ghost h-10 w-10 shrink-0 px-0"
            aria-label="Copy redirect URI"
            onClick={() => navigator.clipboard.writeText(redirect).then(() => toast('Copied.'))}
          >
            <Copy size={15} />
          </button>
        </div>
      </Field>
      <Field label="OAuth Client ID">
        <input
          className="input font-mono text-xs"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          placeholder="1234-abc.apps.googleusercontent.com"
          disabled={settings.google.connected}
        />
      </Field>
      {error && <p className="text-xs text-high">{error}</p>}
      {settings.google.connected ? (
        <div className="flex items-center gap-2">
          <span className="flex-1 text-sm text-accent-ink">● Connected</span>
          <button type="button" className="btn-ghost h-9 text-sm" disabled={busy} onClick={() => void connect()}>
            <RefreshCw size={14} /> Reconnect
          </button>
          <button type="button" className="btn-ghost h-9 text-sm" onClick={() => void disconnectNow()}>
            <Link2Off size={14} /> Disconnect
          </button>
        </div>
      ) : (
        <button type="button" className="btn-primary h-9 w-full text-sm" disabled={busy} onClick={() => void connect()}>
          {busy ? 'Connecting…' : 'Connect Google Calendar'}
        </button>
      )}
    </>
  );
}

/** Downscales an uploaded photo so it fits comfortably in extension storage. */
function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 2560 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      let quality = 0.85;
      let out = canvas.toDataURL('image/jpeg', quality);
      while (out.length > 3_500_000 && quality > 0.4) {
        quality -= 0.1;
        out = canvas.toDataURL('image/jpeg', quality);
      }
      resolve(out);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('load failed'));
    };
    img.src = url;
  });
}
