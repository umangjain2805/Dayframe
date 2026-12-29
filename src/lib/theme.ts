import type { ThemeMode } from '../types';
import { accentVars } from './color';

/** Theme tokens as RGB triplets; mirrored in index.css for the first paint. */
export const TOKENS = {
  dark: {
    '--bg': '13 15 16',
    '--surface': '21 24 26',
    '--surface-2': '29 33 36',
    '--border': '39 43 47',
    '--text': '236 238 239',
    '--muted': '160 166 171',
    '--faint': '104 111 117',
  },
  light: {
    '--bg': '242 244 245',
    '--surface': '255 255 255',
    '--surface-2': '243 245 246',
    '--border': '222 226 229',
    '--text': '20 23 26',
    '--muted': '88 95 101',
    '--faint': '140 147 153',
  },
} as const;

export type ResolvedTheme = keyof typeof TOKENS;

export function resolveTheme(mode: ThemeMode, prefersDark: boolean): ResolvedTheme {
  return mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;
}

export function applyTheme(theme: ResolvedTheme, accent: string) {
  const root = document.documentElement;
  root.classList.toggle('theme-dark', theme === 'dark');
  root.classList.toggle('theme-light', theme === 'light');
  const vars = { ...TOKENS[theme], ...accentVars(accent, theme === 'light') };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
}

export function chartColors(theme: ResolvedTheme, accent: string) {
  const t = TOKENS[theme];
  return {
    accent,
    grid: `rgb(${t['--border']})`,
    axis: `rgb(${t['--muted']})`,
    text: `rgb(${t['--text']})`,
    surface: `rgb(${t['--surface']})`,
    elev: `rgb(${t['--surface-2']})`,
  };
}

export const BACKGROUND_PRESETS: Record<string, { name: string; css: (theme: ResolvedTheme) => string }> = {
  aurora: {
    name: 'Aurora',
    css: (t) =>
      t === 'dark'
        ? 'radial-gradient(1200px 600px at 85% -10%, rgb(var(--accent) / 0.10), transparent 60%), radial-gradient(900px 500px at -10% 110%, rgb(var(--accent) / 0.06), transparent 60%)'
        : 'radial-gradient(1200px 600px at 85% -10%, rgb(var(--accent) / 0.18), transparent 60%), radial-gradient(900px 500px at -10% 110%, rgb(var(--accent) / 0.12), transparent 60%)',
  },
  dusk: {
    name: 'Dusk',
    css: (t) =>
      t === 'dark'
        ? 'linear-gradient(160deg, #17161f 0%, #0e1011 55%, #10161a 100%)'
        : 'linear-gradient(160deg, #eef0fa 0%, #f3f4f5 55%, #eaf3f6 100%)',
  },
  forest: {
    name: 'Forest',
    css: (t) =>
      t === 'dark'
        ? 'linear-gradient(170deg, #0f1a16 0%, #0d0f10 60%)'
        : 'linear-gradient(170deg, #e5f3ec 0%, #f2f4f5 60%)',
  },
  ocean: {
    name: 'Ocean',
    css: (t) =>
      t === 'dark'
        ? 'linear-gradient(170deg, #0e1620 0%, #0d0f10 60%)'
        : 'linear-gradient(170deg, #e4eef8 0%, #f2f4f5 60%)',
  },
  dots: {
    name: 'Dots',
    css: () => 'radial-gradient(rgb(var(--text) / 0.06) 1px, transparent 1px) 0 0 / 22px 22px',
  },
};
