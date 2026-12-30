/** Messages exchanged between the content scripts, extension pages and the service worker. */
import type { Platform } from './wellbeing';

export type ShortsMessage =
  | { type: 'shorts:count'; id: string; platform?: Platform }
  | { type: 'shorts:time'; date: string; ms: number; platform?: Platform }
  | { type: 'shorts:clear-history' }
  | { type: 'dayframe:open'; path?: string };

export type AppMessage =
  | { type: 'pomodoro:check' }
  /** Recompute website restrictions now (e.g. after permissions changed). */
  | { type: 'enforce:sync' }
  /** Permissions changed: (re)register optional content scripts and restart tracking. */
  | { type: 'permissions:changed' }
  | { type: 'screentime:clear-history' }
  /** Merge imported usage history (normalized again by the worker). */
  | { type: 'history:import'; shorts: unknown; reels: unknown; screentime: unknown };

const PLATFORMS = ['youtube', 'instagram'];
const okPlatform = (p: unknown) => p === undefined || PLATFORMS.includes(p as string);

export function isShortsMessage(msg: unknown): msg is ShortsMessage {
  if (typeof msg !== 'object' || msg === null) return false;
  const m = msg as Record<string, unknown>;
  switch (m.type) {
    case 'shorts:count':
      return typeof m.id === 'string' && okPlatform(m.platform);
    case 'shorts:time':
      return typeof m.date === 'string' && typeof m.ms === 'number' && Number.isFinite(m.ms) && okPlatform(m.platform);
    case 'shorts:clear-history':
      return true;
    case 'dayframe:open':
      return m.path === undefined || (typeof m.path === 'string' && /^[a-z0-9.#/_-]{0,80}$/i.test(m.path));
    default:
      return false;
  }
}

export function isAppMessage(msg: unknown): msg is AppMessage {
  if (typeof msg !== 'object' || msg === null) return false;
  const t = (msg as { type?: unknown }).type;
  return t === 'pomodoro:check' || t === 'enforce:sync' || t === 'permissions:changed' || t === 'screentime:clear-history' || t === 'history:import';
}
