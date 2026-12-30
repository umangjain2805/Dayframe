/** Domain parsing, matching and the built-in site classification used by screen time and blocking. */
import type { SiteCategory } from '../types';

const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/**
 * Normalizes user input ("https://www.YouTube.com/feed", "youtube.com", "*.reddit.com") to a
 * bare registrable host ("youtube.com"). A leading "www." is dropped. Returns null if invalid.
 */
export function normalizeDomain(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  let s = input.trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^\*\./, '');
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(s)) s = `https://${s}`;
  let host: string;
  try {
    host = new URL(s).hostname;
  } catch {
    return null;
  }
  host = host.replace(/^www\./, '').replace(/\.$/, '');
  return DOMAIN_RE.test(host) ? host : null;
}

/** Host of a page URL for tracking (http/https only), without "www.". */
export function domainOfUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  return host || null;
}

/** True when `host` is `domain` or one of its subdomains. */
export function matchesDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** The most specific entry of `domains` that `host` falls under, or null. */
export function matchDomainList(host: string, domains: readonly string[]): string | null {
  let best: string | null = null;
  for (const d of domains) if (matchesDomain(host, d) && (!best || d.length > best.length)) best = d;
  return best;
}

export function uniqueDomains(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const v of list) {
    const d = normalizeDomain(v);
    if (d) out.add(d);
  }
  return [...out].slice(0, 300);
}

/** Parses a textarea / comma separated list of domains, reporting rejects. */
export function parseDomainList(text: string): { domains: string[]; invalid: string[] } {
  const domains: string[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/[\s,]+/)) {
    if (!raw) continue;
    const d = normalizeDomain(raw);
    if (d) {
      if (!domains.includes(d)) domains.push(d);
    } else invalid.push(raw);
  }
  return { domains, invalid };
}

export const DEFAULT_DISTRACTING = [
  'youtube.com', 'instagram.com', 'facebook.com', 'x.com', 'twitter.com', 'reddit.com', 'tiktok.com', 'netflix.com',
  'primevideo.com', 'hotstar.com', 'twitch.tv', 'snapchat.com', 'pinterest.com', '9gag.com',
];

/** Built-in classification; user overrides in settings take precedence. */
export const BUILTIN_CATEGORIES: Record<string, SiteCategory> = {
  'github.com': 'productive',
  'gitlab.com': 'productive',
  'stackoverflow.com': 'productive',
  'stackexchange.com': 'productive',
  'leetcode.com': 'productive',
  'codeforces.com': 'productive',
  'codechef.com': 'productive',
  'hackerrank.com': 'productive',
  'geeksforgeeks.org': 'productive',
  'atcoder.jp': 'productive',
  'developer.mozilla.org': 'productive',
  'docs.python.org': 'productive',
  'react.dev': 'productive',
  'typescriptlang.org': 'productive',
  'w3schools.com': 'productive',
  'coursera.org': 'productive',
  'udemy.com': 'productive',
  'edx.org': 'productive',
  'khanacademy.org': 'productive',
  'notion.so': 'productive',
  'docs.google.com': 'productive',
  'drive.google.com': 'productive',
  'calendar.google.com': 'productive',
  'linkedin.com': 'neutral',
  'mail.google.com': 'neutral',
  'outlook.live.com': 'neutral',
  'google.com': 'neutral',
  'wikipedia.org': 'neutral',
  'chatgpt.com': 'productive',
  'claude.ai': 'productive',
  'figma.com': 'productive',
  'vercel.com': 'productive',
  'npmjs.com': 'productive',
  'medium.com': 'neutral',
  'amazon.in': 'neutral',
  'amazon.com': 'neutral',
  'whatsapp.com': 'neutral',
  'discord.com': 'neutral',
  ...Object.fromEntries(DEFAULT_DISTRACTING.map((d) => [d, 'distracting' as const])),
};

export function categoryOf(host: string, overrides: Record<string, SiteCategory>): SiteCategory {
  const user = matchDomainList(host, Object.keys(overrides));
  if (user) return overrides[user];
  const builtin = matchDomainList(host, Object.keys(BUILTIN_CATEGORIES));
  return builtin ? BUILTIN_CATEGORIES[builtin] : 'neutral';
}
