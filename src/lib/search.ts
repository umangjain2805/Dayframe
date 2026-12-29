import type { SearchEngineId } from '../types';

export const SEARCH_ENGINES: Record<Exclude<SearchEngineId, 'custom'>, { name: string; url: string }> = {
  google: { name: 'Google', url: 'https://www.google.com/search?q=%s' },
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=%s' },
  brave: { name: 'Brave Search', url: 'https://search.brave.com/search?q=%s' },
  ecosia: { name: 'Ecosia', url: 'https://www.ecosia.org/search?q=%s' },
};

export function isValidSearchTemplate(t: string): boolean {
  return /^https?:\/\/\S+$/i.test(t.trim()) && t.includes('%s');
}

const DOMAIN_RE = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}(:\d{1,5})?([/?#]\S*)?$/i;
const LOCAL_RE = /^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d{1,5})?([/?#]\S*)?$/i;

/** Returns a navigable URL if the input looks like one, else null. */
export function toUrl(input: string): string | null {
  const q = input.trim();
  if (!q || /\s/.test(q)) return null;
  if (/^https?:\/\//i.test(q)) {
    try {
      return new URL(q).href;
    } catch {
      return null;
    }
  }
  if (LOCAL_RE.test(q)) return `http://${q}`;
  if (DOMAIN_RE.test(q)) return `https://${q}`;
  return null;
}

export function searchUrl(query: string, engine: SearchEngineId, customTemplate: string): string {
  const template =
    engine === 'custom' && isValidSearchTemplate(customTemplate)
      ? customTemplate.trim()
      : SEARCH_ENGINES[engine === 'custom' ? 'google' : engine].url;
  return template.replace('%s', encodeURIComponent(query.trim()));
}

export function resolveQuery(input: string, engine: SearchEngineId, customTemplate: string): string | null {
  if (!input.trim()) return null;
  return toUrl(input) ?? searchUrl(input, engine, customTemplate);
}

/** Normalizes user-entered link URLs ("github.com" -> "https://github.com"). */
export function normalizeLinkUrl(input: string): string | null {
  const q = input.trim();
  if (!q) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(q) ? q : `https://${q}`;
  try {
    const u = new URL(candidate);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    return u.href;
  } catch {
    return null;
  }
}
