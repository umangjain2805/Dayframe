/**
 * Optional host permissions, requested only from a user click. Without them every feature
 * still works except: screen time, the personalized blocking page / redirecting open tabs
 * (plain network blocking is used instead) and the Instagram Reels limiter.
 */
import { useEffect, useState } from 'react';
import { isExtension } from '../lib/env';

export const ALL_SITES = ['https://*/*', 'http://*/*'];
export const INSTAGRAM = ['https://www.instagram.com/*'];

async function contains(origins: string[]): Promise<boolean> {
  if (!isExtension || !chrome.permissions) return false;
  return chrome.permissions.contains({ origins }).catch(() => false);
}

async function notifyWorker() {
  await chrome.runtime.sendMessage({ type: 'permissions:changed' }).catch(() => undefined);
}

/** Must be called from a click handler (browsers require a user gesture). */
export async function requestOrigins(origins: string[]): Promise<boolean> {
  if (!isExtension || !chrome.permissions) return false;
  const ok = await chrome.permissions.request({ origins }).catch(() => false);
  if (ok) await notifyWorker();
  return ok;
}

export async function revokeOrigins(origins: string[]): Promise<void> {
  if (!isExtension || !chrome.permissions) return;
  await chrome.permissions.remove({ origins }).catch(() => false);
  await notifyWorker();
}

export interface SiteAccess {
  /** null while unknown. */
  allSites: boolean | null;
  instagram: boolean | null;
  supported: boolean;
}

export function useSiteAccess(): SiteAccess {
  const [state, setState] = useState<SiteAccess>({ allSites: null, instagram: null, supported: isExtension });
  useEffect(() => {
    if (!isExtension || !chrome.permissions) {
      setState({ allSites: false, instagram: false, supported: false });
      return;
    }
    const refresh = () =>
      void Promise.all([contains(ALL_SITES), contains(INSTAGRAM)]).then(([allSites, instagram]) => setState({ allSites, instagram, supported: true }));
    refresh();
    chrome.permissions.onAdded.addListener(refresh);
    chrome.permissions.onRemoved.addListener(refresh);
    return () => {
      // @types/chrome omits removeListener on these events; it exists at runtime.
      (chrome.permissions.onAdded as unknown as chrome.events.Event<() => void>).removeListener(refresh);
      (chrome.permissions.onRemoved as unknown as chrome.events.Event<() => void>).removeListener(refresh);
    };
  }, []);
  return state;
}
