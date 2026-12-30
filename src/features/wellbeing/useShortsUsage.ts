/**
 * Read-only views of short-video usage and screen time for the pages. These keys are
 * written only by the service worker, so the page never writes them.
 */
import type { ShortsUsage } from '../../types';
import { isExtension } from '../../lib/env';
import { isReelId, isShortId, normShortsUsage, type Platform, REELS_KEY, SHORTS_KEY } from '../../lib/wellbeing';
import { normScreenTimeData, SCREENTIME_KEY, type ScreenTimeData } from '../../lib/screentime';
import { useStorageValue } from '../../hooks/useStorageValue';

const normShorts = (v: unknown) => normShortsUsage(v, isShortId);
const normReels = (v: unknown) => normShortsUsage(v, isReelId);

export function useShortsUsage(platform: Platform = 'youtube'): ShortsUsage {
  return useStorageValue(platform === 'youtube' ? SHORTS_KEY : REELS_KEY, platform === 'youtube' ? normShorts : normReels);
}

export function useScreenTime(): ScreenTimeData {
  return useStorageValue(SCREENTIME_KEY, normScreenTimeData);
}

/** Asks the service worker to drop Shorts/Reels history (today's counts are always kept). */
export async function clearShortsHistory(): Promise<void> {
  if (isExtension) await chrome.runtime.sendMessage({ type: 'shorts:clear-history' });
}

export async function clearScreenTimeHistory(): Promise<void> {
  if (isExtension) await chrome.runtime.sendMessage({ type: 'screentime:clear-history' });
}
