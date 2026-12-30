/// <reference types="chrome" />
/**
 * Optional host permissions. Dayframe asks for site access only when a feature needs it:
 * - all sites: screen time, the personalized blocking page and redirecting open tabs;
 * - instagram.com: the Reels limiter.
 * Without access, restrictions still apply through a plain network block.
 */
export const ALL_SITES = ['https://*/*', 'http://*/*'];
export const INSTAGRAM = ['https://www.instagram.com/*'];

export async function hasAllSites(): Promise<boolean> {
  return chrome.permissions.contains({ origins: ALL_SITES }).catch(() => false);
}

/** Domains (from `domains`) the extension can redirect, i.e. has host access to. */
export async function hostAccess(domains: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!domains.length) return out;
  if (await hasAllSites()) return new Set(domains);
  await Promise.all(
    domains.map(async (d) => {
      const ok = await chrome.permissions.contains({ origins: [`*://${d}/*`, `*://*.${d}/*`] }).catch(() => false);
      if (ok) out.add(d);
    }),
  );
  return out;
}

const IG_SCRIPT = 'dayframe-instagram';

/** Registers the Reels content script when Instagram access is granted (and removes it otherwise). */
export async function syncContentScripts(): Promise<void> {
  if (!chrome.scripting?.registerContentScripts) return;
  const granted = await chrome.permissions.contains({ origins: INSTAGRAM }).catch(() => false);
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [IG_SCRIPT] }).catch(() => []);
  if (granted && !existing.length) {
    await chrome.scripting
      .registerContentScripts([
        { id: IG_SCRIPT, matches: INSTAGRAM, js: ['content-instagram.js'], runAt: 'document_start', allFrames: false, persistAcrossSessions: true },
      ])
      .catch((e: unknown) => console.warn('Dayframe: could not register Reels script', e));
  } else if (!granted && existing.length) {
    await chrome.scripting.unregisterContentScripts({ ids: [IG_SCRIPT] }).catch(() => undefined);
  }
}
