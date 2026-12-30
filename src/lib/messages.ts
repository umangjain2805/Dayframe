/** Messages exchanged between the YouTube content script, dashboard and service worker. */
export type ShortsMessage =
  | { type: 'shorts:count'; id: string }
  | { type: 'shorts:time'; date: string; ms: number }
  | { type: 'shorts:clear-history' }
  | { type: 'dayframe:open' };

export function isShortsMessage(msg: unknown): msg is ShortsMessage {
  if (typeof msg !== 'object' || msg === null) return false;
  const m = msg as Record<string, unknown>;
  switch (m.type) {
    case 'shorts:count':
      return typeof m.id === 'string';
    case 'shorts:time':
      return typeof m.date === 'string' && typeof m.ms === 'number' && Number.isFinite(m.ms);
    case 'shorts:clear-history':
    case 'dayframe:open':
      return true;
    default:
      return false;
  }
}
