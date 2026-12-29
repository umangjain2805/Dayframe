import { useCallback, useEffect, useState } from 'react';
import type { DateKey } from '../../types';
import { useStore } from '../../storage/store';
import { isExtension } from '../../lib/env';
import { CACHE_TTL_MS, fetchEventsForDate, getToken, readCache, writeCache, type GoogleEvent } from '../../services/googleCalendar';

export interface GoogleEventsState {
  events: GoogleEvent[];
  status: 'off' | 'loading' | 'ready' | 'error';
  error: string | null;
  refresh: () => void;
}

/** Today's Google Calendar events (cached for 10 minutes; no requests when disconnected). */
export function useGoogleEvents(today: DateKey): GoogleEventsState {
  const google = useStore('settings').google;
  const enabled = isExtension && google.connected && !!google.clientId;
  const [events, setEvents] = useState<GoogleEvent[]>([]);
  const [status, setStatus] = useState<GoogleEventsState['status']>('off');
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!enabled) {
      setEvents([]);
      setStatus('off');
      return;
    }
    let cancelled = false;
    (async () => {
      const cache = await readCache(today);
      if (cache && !cancelled) setEvents(cache.events);
      if (cache && nonce === 0 && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
        if (!cancelled) setStatus('ready');
        return;
      }
      if (!cancelled) setStatus('loading');
      try {
        const token = await getToken(google.clientId);
        if (!token) throw new Error('Google Calendar needs to be reconnected.');
        const fresh = await fetchEventsForDate(token, today);
        await writeCache(today, fresh);
        if (!cancelled) {
          setEvents(fresh);
          setStatus('ready');
          setError(null);
        }
      } catch (e) {
        if (!cancelled) {
          setStatus('error');
          setError(e instanceof Error ? e.message : 'Could not load Google Calendar.');
        }
      }
    })();
    const interval = window.setInterval(() => setNonce((n) => n + 1), CACHE_TTL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [enabled, google.clientId, today, nonce]);

  return { events, status, error, refresh };
}
