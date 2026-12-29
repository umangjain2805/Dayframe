/** True when running as an installed extension (vs. the Vite dev server / tests). */
export const isExtension: boolean =
  typeof chrome !== 'undefined' && !!chrome.runtime?.id && !!chrome.storage?.local;

/** Favicon served by the browser's local favicon cache (no network request). */
export function faviconUrl(pageUrl: string, size = 64): string | null {
  if (!isExtension) return null;
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', pageUrl);
  u.searchParams.set('size', String(size));
  return u.toString();
}
