import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, MonitorSmartphone, Plus, Trash2 } from 'lucide-react';
import type { SiteCategory } from '../../types';
import { setKey, useStore } from '../../storage/store';
import { toast } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { useResolvedTheme } from '../../hooks/useTheme';
import { NumberStepper, PageHeader, Panel, Progress, Stat, StrictNotice } from '../../components/ui/kit';
import { Segmented, Switch } from '../../components/ui/controls';
import { ConfirmDialog } from '../../components/ui/Modal';
import { addDays, formatShortDate, parseDateKey, weekDates } from '../../lib/date';
import { byCategory, formatDuration, rangeUsage, topSites, totalMs, usageForDomain } from '../../lib/screentime';
import { categoryOf, normalizeDomain } from '../../lib/domains';
import { categoryColors } from '../../lib/theme';
import { effectiveBox } from '../../lib/strict';
import { clearScreenTimeHistory, useScreenTime } from '../wellbeing/useShortsUsage';
import { changeLimits, desiredValue } from '../restrictions/actions';
import { SiteAccessBanner } from '../settings/SiteAccess';
import { StackedBars } from '../charts/Charts';

type Range = 'day' | 'week' | 'month';
const CATS: SiteCategory[] = ['productive', 'neutral', 'distracting'];
const CAT_LABEL: Record<SiteCategory, string> = { productive: 'Productive', neutral: 'Neutral', distracting: 'Distracting' };

function datesFor(range: Range, today: string, offset: number): string[] {
  if (range === 'day') return [addDays(today, offset)];
  if (range === 'week') return weekDates(today, offset);
  return Array.from({ length: 30 }, (_, i) => addDays(today, offset * 30 + i - 29));
}

const hoursFmt = (v: number) => (v >= 60 ? `${Math.round((v / 60) * 10) / 10}h` : `${Math.round(v)}m`);

export function ScreenTimePage() {
  const data = useScreenTime();
  const settings = useStore('settings');
  const st = settings.screenTime;
  const { today } = useClock();
  const colors = categoryColors(useResolvedTheme().light);
  const [range, setRange] = useState<Range>('week');
  const [offset, setOffset] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);

  const dates = datesFor(range, today, offset);
  const usage = useMemo(() => rangeUsage(data, dates), [data, dates.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = totalMs(usage);
  const cats = byCategory(usage, st.categories);
  const tracked = dates.filter((d) => d <= today && data.days[d]).length || 1;
  const top = topSites(usage, 15);
  const chart = dates.map((d) => {
    const c = byCategory(data.days[d] ?? {}, st.categories);
    const p = parseDateKey(d);
    return {
      label: range === 'month' ? String(p.getDate()) : p.toLocaleDateString('en-GB', { weekday: 'short' }),
      productive: Math.round(c.productive / 60_000),
      neutral: Math.round(c.neutral / 60_000),
      distracting: Math.round(c.distracting / 60_000),
    };
  });
  const rangeLabel = range === 'day' ? (dates[0] === today ? 'Today' : formatShortDate(dates[0])) : `${formatShortDate(dates[0])} – ${formatShortDate(dates[dates.length - 1])}`;

  const setCategory = (host: string, c: SiteCategory) => setKey('settings', (s) => ({ ...s, screenTime: { ...s.screenTime, categories: { ...s.screenTime.categories, [host]: c } } }));
  const patch = (p: Partial<typeof st>) => setKey('settings', (s) => ({ ...s, screenTime: { ...s.screenTime, ...p } }));

  return (
    <>
      <PageHeader
        icon={<MonitorSmartphone size={26} />}
        title="Screen time"
        subtitle="Time in this browser only: the active tab of the focused window, while you're not idle and the screen isn't locked. Stored only on this device."
      />
      <SiteAccessBanner reason="measure which sites you spend time on" />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented<Range>
          label="Range"
          value={range}
          onChange={(r) => {
            setRange(r);
            setOffset(0);
          }}
          options={[
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'Week' },
            { value: 'month', label: '30 days' },
          ]}
        />
        <div className="flex items-center gap-1">
          <button type="button" className="icon-btn" aria-label="Previous period" onClick={() => setOffset((o) => o - 1)}>
            <ChevronLeft size={16} />
          </button>
          <span className="min-w-[170px] text-center text-sm tabular-nums">{rangeLabel}</span>
          <button type="button" className="icon-btn" aria-label="Next period" disabled={offset >= 0} onClick={() => setOffset((o) => Math.min(0, o + 1))}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Total" value={formatDuration(total)} />
        <Stat label="Daily average" value={formatDuration(total / tracked)} sub={`${tracked} tracked day${tracked > 1 ? 's' : ''}`} />
        {CATS.map((c) => (
          <Stat key={c} label={CAT_LABEL[c]} value={formatDuration(cats[c])} sub={total ? `${Math.round((cats[c] / total) * 100)}%` : '—'} />
        ))}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Panel title={range === 'day' ? 'Breakdown' : 'Minutes per day by category'}>
          {range === 'day' ? (
            <div className="space-y-3">
              {CATS.map((c) => (
                <div key={c}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-muted">
                      <span className="h-2 w-2 rounded-full" style={{ background: colors[c] }} aria-hidden /> {CAT_LABEL[c]}
                    </span>
                    <span className="tabular-nums">{formatDuration(cats[c])}</span>
                  </div>
                  <div className="h-2 rounded-full bg-line/70">
                    <div className="h-full rounded-full" style={{ width: `${total ? (cats[c] / total) * 100 : 0}%`, background: colors[c] }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <StackedBars data={chart} format={hoursFmt} series={CATS.map((c) => ({ key: c, label: CAT_LABEL[c], color: colors[c] }))} height={250} />
          )}
        </Panel>

        <Panel title="Most used sites">
          {top.length === 0 ? (
            <p className="text-sm text-faint">Nothing recorded in this period.</p>
          ) : (
            <ul className="space-y-2">
              {top.map((s) => {
                const c = categoryOf(s.host, st.categories);
                return (
                  <li key={s.host} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate">{s.host}</span>
                      <span className="mt-1 block h-1 rounded-full bg-line/60">
                        <span className="block h-full rounded-full" style={{ width: `${(s.ms / top[0].ms) * 100}%`, background: colors[c] }} />
                      </span>
                    </span>
                    <span className="tabular-nums text-muted">{formatDuration(s.ms)}</span>
                    <select className="input h-8 w-[118px] py-0 text-xs" aria-label={`Category of ${s.host}`} value={c} onChange={(e) => setCategory(s.host, e.target.value as SiteCategory)}>
                      {CATS.map((x) => (
                        <option key={x} value={x}>
                          {CAT_LABEL[x]}
                        </option>
                      ))}
                    </select>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <LimitsPanel />

        <Panel title="Tracking">
          <div className="divide-y divide-line rounded-xl border border-line px-4">
            <Switch label="Track screen time" checked={st.enabled} onChange={(enabled) => {
              if (!enabled && effectiveBox(settings.limits, today).value.enabled && effectiveBox(settings.limits, today).strict) return toast('Strict site limits need tracking; turn them off first (applies tomorrow).', 'error');
              patch({ enabled });
            }} />
            <Switch label="Count idle time while audio plays" description="For lectures and videos you watch without touching the keyboard." checked={st.audibleCountsAsActive} onChange={(audibleCountsAsActive) => patch({ audibleCountsAsActive })} />
            <div className="flex items-center justify-between gap-4 py-2">
              <span>
                <span className="block text-sm">Idle after</span>
                <span className="block text-xs text-faint">No keyboard or mouse input for this long</span>
              </span>
              <NumberStepper label="Idle seconds" value={st.idleSeconds} min={15} max={1800} step={15} suffix="s" onChange={(idleSeconds) => patch({ idleSeconds })} />
            </div>
          </div>
          <button type="button" className="btn-danger mt-4 h-9 text-sm" onClick={() => setConfirmClear(true)}>
            Clear screen-time history
          </button>
          <ConfirmDialog
            open={confirmClear}
            onClose={() => setConfirmClear(false)}
            title="Clear screen-time history?"
            message="Deletes all recorded browsing time except today's (today's usage still counts towards site limits)."
            confirmLabel="Clear history"
            danger
            onConfirm={() => void clearScreenTimeHistory().then(() => toast('Screen-time history cleared.'))}
          />
        </Panel>
      </div>
    </>
  );
}

function LimitsPanel() {
  const settings = useStore('settings');
  const data = useScreenTime();
  const { today } = useClock();
  const box = settings.limits;
  const want = desiredValue(box, today);
  const eff = effectiveBox(box, today);
  const wantStrict = box.pending && box.pending.effectiveDate > today ? box.pending.strict : eff.strict;
  const day = data.days[today] ?? {};
  const [domain, setDomain] = useState('');
  const [minutes, setMinutes] = useState(30);

  const pending = box.pending && box.pending.effectiveDate > today ? 'raised or removed limits' + (eff.strict !== box.pending.strict ? ', leaving strict mode' : '') : null;

  return (
    <Panel title="Daily site limits">
      <div className="divide-y divide-line rounded-xl border border-line px-4">
        <Switch label="Site time limits" description="Warn 5 minutes before, then block until midnight." checked={want.enabled} onChange={(enabled) => changeLimits({ value: { ...want, enabled } })} />
        <Switch label="Strict mode" description="Raising or removing limits applies tomorrow; no 5-minute extensions." checked={wantStrict} onChange={(strict) => changeLimits({ strict })} />
      </div>
      <div className="mt-3">
        <StrictNotice pending={pending} />
      </div>
      <ul className="mt-4 space-y-3">
        {want.sites.length === 0 && <li className="text-sm text-faint">No limits yet.</li>}
        {want.sites.map((s) => {
          const used = usageForDomain(day, s.domain);
          const active = eff.value.sites.find((x) => x.domain === s.domain);
          const limitMs = (active?.minutes ?? s.minutes) * 60_000;
          return (
            <li key={s.domain} className="text-sm">
              <div className="mb-1 flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{s.domain}</span>
                <span className="tabular-nums text-xs text-muted">
                  {formatDuration(used)} / {active?.minutes ?? s.minutes} min
                </span>
                <NumberStepper label={`Limit for ${s.domain}`} value={s.minutes} min={1} max={1440} step={5} onChange={(m) => changeLimits({ value: { ...want, sites: want.sites.map((x) => (x.domain === s.domain ? { ...x, minutes: m } : x)) } })} />
                <button type="button" className="icon-btn h-8 w-8 hover:text-high" aria-label={`Remove limit for ${s.domain}`} onClick={() => changeLimits({ value: { ...want, sites: want.sites.filter((x) => x.domain !== s.domain) } })}>
                  <Trash2 size={14} />
                </button>
              </div>
              <Progress value={used} max={limitMs} label={`Time on ${s.domain}`} tone={used >= limitMs ? 'bad' : undefined} />
            </li>
          );
        })}
      </ul>
      <form
        className="mt-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const d = normalizeDomain(domain);
          if (!d) return toast('Enter a valid domain, e.g. reddit.com', 'error');
          changeLimits({ value: { enabled: true, sites: [...want.sites.filter((x) => x.domain !== d), { domain: d, minutes }] } });
          setDomain('');
        }}
      >
        <input className="input h-9 min-w-[160px] flex-1 text-sm" placeholder="reddit.com" value={domain} onChange={(e) => setDomain(e.target.value)} aria-label="Site to limit" />
        <NumberStepper label="Minutes per day" value={minutes} min={1} max={1440} step={5} suffix="min/day" onChange={setMinutes} />
        <button type="submit" className="btn-ghost h-9 text-sm">
          <Plus size={14} /> Add limit
        </button>
      </form>
    </Panel>
  );
}
