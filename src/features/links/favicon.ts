import { faviconUrl } from '../../lib/env';

/** Monogram tiles used when the browser has no cached favicon for a site yet. */
const BRANDS: Record<string, { bg: string; fg: string; text: string }> = {
  'github.com': { bg: '#24292f', fg: '#ffffff', text: 'GH' },
  'linkedin.com': { bg: '#0a66c2', fg: '#ffffff', text: 'in' },
  'leetcode.com': { bg: '#1a1a1a', fg: '#ffa116', text: 'LC' },
  'youtube.com': { bg: '#ff0033', fg: '#ffffff', text: '▶' },
  'calendar.google.com': { bg: '#1a73e8', fg: '#ffffff', text: '31' },
  'mail.google.com': { bg: '#ea4335', fg: '#ffffff', text: 'M' },
  'google.com': { bg: '#4285f4', fg: '#ffffff', text: 'G' },
  'x.com': { bg: '#000000', fg: '#ffffff', text: '𝕏' },
  'reddit.com': { bg: '#ff4500', fg: '#ffffff', text: 'r/' },
  'stackoverflow.com': { bg: '#f48024', fg: '#ffffff', text: 'SO' },
  'notion.so': { bg: '#ffffff', fg: '#000000', text: 'N' },
  'chatgpt.com': { bg: '#10a37f', fg: '#ffffff', text: 'AI' },
  'claude.ai': { bg: '#d97757', fg: '#ffffff', text: 'C' },
};

export function brandFor(url: string): { bg: string; fg: string; text: string } | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return BRANDS[host] ?? null;
  } catch {
    return null;
  }
}

async function bytes(src: string): Promise<Uint8Array | null> {
  try {
    const res = await fetch(src);
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

let defaultIcon: Promise<Uint8Array | null> | null = null;
const cache = new Map<string, Promise<boolean>>();

/**
 * True when the browser has a real cached favicon for the page. The browser returns a
 * generic globe for unknown sites; we detect it by comparing with a known-unknown URL.
 * Everything here is served locally by the browser (no network).
 */
export function hasRealFavicon(pageUrl: string): Promise<boolean> {
  const src = faviconUrl(pageUrl, 64);
  if (!src) return Promise.resolve(false);
  let p = cache.get(src);
  if (!p) {
    defaultIcon ??= bytes(faviconUrl('https://dayframe-no-favicon.invalid/', 64)!);
    p = Promise.all([bytes(src), defaultIcon]).then(([a, d]) => {
      if (!a) return false;
      if (!d || a.length !== d.length) return true;
      return a.some((v, i) => v !== d[i]);
    });
    cache.set(src, p);
  }
  return p;
}
