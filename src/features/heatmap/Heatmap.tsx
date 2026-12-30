import { useMemo, useState } from 'react';
import type { ActivityCategory } from '../../types';
import { setKey, useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { CATEGORY_LABEL, heatmapWeeks, type HeatCell } from '../../lib/activity';
import { useActivityMap } from '../../hooks/useActivityMap';
import { formatShortDate, parseDateKey } from '../../lib/date';
import { formatMinutes } from '../../lib/analytics';

/** Sequential single-hue scale: accent at increasing strength; level 0 is the empty track. */
const LEVEL_BG = ['rgb(var(--border) / 0.55)', 'rgb(var(--accent) / 0.28)', 'rgb(var(--accent) / 0.5)', 'rgb(var(--accent) / 0.75)', 'rgb(var(--accent))'];


function describe(c: HeatCell, cats: readonly ActivityCategory[]): string {
  const a = c.activity;
  const parts = cats.map((k) => (k === 'focus' ? `${a.focus} focus (${formatMinutes(a.focusMin)})` : `${a[k]} ${CATEGORY_LABEL[k].toLowerCase()}`));
  return `${formatShortDate(c.date)}: ${c.score ? parts.join(', ') : 'no activity'}`;
}

export function CategoryToggles() {
  const cats = useStore('settings').heatmapCategories;
  const all: ActivityCategory[] = ['tasks', 'coding', 'focus', 'habits'];
  const toggle = (c: ActivityCategory) =>
    setKey('settings', (s) => {
      const has = s.heatmapCategories.includes(c);
      const next = has ? s.heatmapCategories.filter((x) => x !== c) : all.filter((x) => x === c || s.heatmapCategories.includes(x));
      return { ...s, heatmapCategories: next.length ? next : s.heatmapCategories };
    });
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Activity categories">
      {all.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={cats.includes(c)}
          onClick={() => toggle(c)}
          className={`chip border ${cats.includes(c) ? 'border-accent/40 bg-accent/15 text-accent-ink' : 'border-line text-muted hover:text-ink'}`}
        >
          {CATEGORY_LABEL[c]}
        </button>
      ))}
    </div>
  );
}

/** GitHub-style grid: one column per week (Mon–Sun), colored by recorded activity. */
export function Heatmap({ weeks, cell = 12, gap = 3, showLabels = true }: { weeks: number; cell?: number; gap?: number; showLabels?: boolean }) {
  const map = useActivityMap();
  const cats = useStore('settings').heatmapCategories;
  const { today } = useClock();
  const cols = useMemo(() => heatmapWeeks(map, today, weeks, cats), [map, today, weeks, cats]);
  const [hover, setHover] = useState<{ cell: HeatCell; x: number; y: number } | null>(null);
  const step = cell + gap;
  const left = showLabels ? 26 : 0;
  const top = showLabels ? 16 : 0;
  const width = left + cols.length * step;
  const height = top + 7 * step;
  const active = cols.flat().filter((c) => !c.future && c.score > 0).length;

  return (
    <div className="relative">
      <svg width={width} height={height} role="img" aria-label={`Activity over the last ${weeks} weeks: ${active} active days`} className="max-w-full overflow-visible">
        {showLabels &&
          cols.map((col, i) => {
            const first = parseDateKey(col[0].date);
            const prev = i > 0 ? parseDateKey(cols[i - 1][0].date) : null;
            if (prev && prev.getMonth() === first.getMonth()) return null;
            // A partial first month gets no label when the next month starts right after it.
            const next = cols.findIndex((c, j) => j > i && parseDateKey(c[0].date).getMonth() !== first.getMonth());
            if (i === 0 && next !== -1 && next < 3) return null;
            return (
              <text key={col[0].date} x={left + i * step} y={10} style={{ fill: 'rgb(var(--faint))', fontSize: 10 }}>
                {first.toLocaleDateString('en-GB', { month: 'short' })}
              </text>
            );
          })}
        {showLabels &&
          (
            [
              ['Mon', 0],
              ['Wed', 2],
              ['Fri', 4],
            ] as const
          ).map(([d, row]) => (
            <text key={d} x={0} y={top + row * step + cell - 2} style={{ fill: 'rgb(var(--faint))', fontSize: 9 }}>
              {d}
            </text>
          ))}
        {cols.map((col, i) =>
          col.map((c, d) =>
            c.future ? null : (
              <rect
                key={c.date}
                x={left + i * step}
                y={top + d * step}
                width={cell}
                height={cell}
                rx={2.5}
                tabIndex={-1}
                style={{ fill: LEVEL_BG[c.level], outline: c.date === today ? '1.5px solid rgb(var(--text) / 0.5)' : undefined, outlineOffset: 1 }}
                onMouseEnter={() => setHover({ cell: c, x: left + i * step, y: top + d * step })}
                onMouseLeave={() => setHover(null)}
              >
                <title>{describe(c, cats)}</title>
              </rect>
            ),
          ),
        )}
      </svg>
      {hover && (
        <div
          className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs shadow-xl"
          style={{ left: Math.min(hover.x, width - 180), top: hover.y - 40 }}
          role="tooltip"
        >
          {describe(hover.cell, cats)}
        </div>
      )}
      {showLabels && (
        <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-faint" aria-hidden>
          Less
          {LEVEL_BG.map((bg) => (
            <span key={bg} className="inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: bg }} />
          ))}
          More
        </div>
      )}
    </div>
  );
}

/** This week, per category (the "weekly view"). */
export function WeekBreakdown() {
  const map = useActivityMap();
  const cats = useStore('settings').heatmapCategories;
  const { today } = useClock();
  const cols = heatmapWeeks(map, today, 1, cats)[0];
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-xs text-faint">
          <th className="pb-1 text-left font-medium">Day</th>
          {cats.map((c) => (
            <th key={c} className="pb-1 text-right font-medium">
              {CATEGORY_LABEL[c]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line/60">
        {cols.map((c) => (
          <tr key={c.date} className={c.date === today ? 'font-medium' : c.future ? 'text-faint' : ''}>
            <td className="py-1">{formatShortDate(c.date)}</td>
            {cats.map((k) => (
              <td key={k} className="py-1 text-right tabular-nums">
                {c.future ? '' : k === 'focus' ? formatMinutes(c.activity.focusMin) : c.activity[k]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
