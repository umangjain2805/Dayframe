import type { Appearance, ThemeMode } from '../types';
import { accentVars, hexToRgb, isHexColor, luminance, mix, rgbTriplet } from './color';

type Tokens = Record<'--bg' | '--surface' | '--surface-2' | '--border' | '--text' | '--muted' | '--faint', string>;

/** Theme tokens as RGB triplets; mirrored in index.css for the first paint. */
export const TOKENS: Record<'dark' | 'light' | 'amoled', Tokens> = {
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
  amoled: {
    '--bg': '0 0 0',
    '--surface': '10 11 12',
    '--surface-2': '20 22 24',
    '--border': '32 35 38',
    '--text': '236 238 239',
    '--muted': '150 156 161',
    '--faint': '98 104 110',
  },
};

export type ThemeName = 'dark' | 'light' | 'amoled' | 'custom';

export interface ResolvedTheme {
  name: ThemeName;
  light: boolean;
  tokens: Tokens;
}

function customTokens(a: Appearance): Tokens {
  const base = TOKENS[a.custom.base];
  const bg = isHexColor(a.custom.bg) ? hexToRgb(a.custom.bg) : hexToRgb('#0d0f10');
  const surface = isHexColor(a.custom.surface) ? hexToRgb(a.custom.surface) : hexToRgb('#15181a');
  const light = luminance(surface) > 0.45;
  const text: [number, number, number] = light ? [20, 23, 26] : [236, 238, 239];
  return {
    ...base,
    '--bg': rgbTriplet(bg),
    '--surface': rgbTriplet(surface),
    '--surface-2': rgbTriplet(mix(surface, text, 0.05)),
    '--border': rgbTriplet(mix(surface, text, 0.12)),
    '--text': rgbTriplet(text),
    '--muted': rgbTriplet(mix(surface, text, 0.62)),
    '--faint': rgbTriplet(mix(surface, text, 0.4)),
  };
}

export function resolveTheme(mode: ThemeMode, prefersDark: boolean, appearance: Appearance): ResolvedTheme {
  if (mode === 'custom') {
    const tokens = customTokens(appearance);
    const surface = tokens['--surface'].split(' ').map(Number) as [number, number, number];
    return { name: 'custom', light: luminance(surface) > 0.45, tokens };
  }
  const name = mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;
  return { name, light: name === 'light', tokens: TOKENS[name] };
}

export function prefersReducedMotion(setting: Appearance['reducedMotion']): boolean {
  if (setting === 'on') return true;
  if (setting === 'off') return false;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

export function applyTheme(theme: ResolvedTheme, accent: string, appearance: Appearance) {
  const root = document.documentElement;
  root.classList.toggle('theme-dark', !theme.light);
  root.classList.toggle('theme-light', theme.light);
  root.classList.toggle('reduce-motion', prefersReducedMotion(appearance.reducedMotion));
  root.classList.toggle('translucent', appearance.widgetOpacity < 0.999);
  const vars: Record<string, string> = { ...theme.tokens, ...accentVars(accent, theme.light), '--card-alpha': String(appearance.widgetOpacity) };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.style.colorScheme = theme.light ? 'light' : 'dark';
  try {
    // First-paint hint for the next page load (see index.html).
    localStorage.setItem('dayframe:paint', JSON.stringify({ light: theme.light, vars }));
  } catch {
    /* storage unavailable */
  }
}

export function chartColors(theme: ResolvedTheme, accent: string) {
  const t = theme.tokens;
  return {
    accent,
    grid: `rgb(${t['--border']})`,
    axis: `rgb(${t['--muted']})`,
    text: `rgb(${t['--text']})`,
    surface: `rgb(${t['--surface']})`,
    elev: `rgb(${t['--surface-2']})`,
    faint: `rgb(${t['--faint']})`,
  };
}

export const BACKGROUND_PRESETS: Record<string, { name: string; css: (light: boolean) => string }> = {
  aurora: {
    name: 'Aurora',
    css: (light) =>
      !light
        ? 'radial-gradient(1200px 600px at 85% -10%, rgb(var(--accent) / 0.10), transparent 60%), radial-gradient(900px 500px at -10% 110%, rgb(var(--accent) / 0.06), transparent 60%)'
        : 'radial-gradient(1200px 600px at 85% -10%, rgb(var(--accent) / 0.18), transparent 60%), radial-gradient(900px 500px at -10% 110%, rgb(var(--accent) / 0.12), transparent 60%)',
  },
  dusk: {
    name: 'Dusk',
    css: (light) =>
      !light ? 'linear-gradient(160deg, #17161f 0%, #0e1011 55%, #10161a 100%)' : 'linear-gradient(160deg, #eef0fa 0%, #f3f4f5 55%, #eaf3f6 100%)',
  },
  forest: {
    name: 'Forest',
    css: (light) => (!light ? 'linear-gradient(170deg, #0f1a16 0%, #0d0f10 60%)' : 'linear-gradient(170deg, #e5f3ec 0%, #f2f4f5 60%)'),
  },
  ocean: {
    name: 'Ocean',
    css: (light) => (!light ? 'linear-gradient(170deg, #0e1620 0%, #0d0f10 60%)' : 'linear-gradient(170deg, #e4eef8 0%, #f2f4f5 60%)'),
  },
  dots: {
    name: 'Dots',
    css: () => 'radial-gradient(rgb(var(--text) / 0.06) 1px, transparent 1px) 0 0 / 22px 22px',
  },
};

/**
 * Site-category colors (productive / neutral / distracting): a polarity encoding with a
 * neutral gray midpoint, validated for CVD separation and contrast on each theme surface.
 * Fixed per category, never derived from the accent, so meaning stays stable.
 */
export function categoryColors(light: boolean): Record<'productive' | 'neutral' | 'distracting', string> {
  return light
    ? { productive: '#168c5a', neutral: '#8c9399', distracting: '#c2551c' }
    : { productive: '#36a876', neutral: '#6b7379', distracting: '#d9733f' };
}
