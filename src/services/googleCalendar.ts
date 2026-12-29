/**
 * Optional, read-only Google Calendar integration.
 *
 * Uses chrome.identity.launchWebAuthFlow (works in Chrome, Edge and Brave, unlike
 * getAuthToken which is Chrome-only) with the OAuth implicit flow. The user supplies their
 * own OAuth Client ID (see README). The `identity` permission is optional and requested only
 * when the user clicks "Connect". Tokens live in chrome.storage.session (memory only).
 */
import type { DateKey } from '../types';
import { addDays, parseDateKey } from '../lib/date';
import { isExtension } from '../lib/env';

export interface GoogleEvent {
  id: string;
  title: string;
  date: DateKey;
  start: string | null; // HH:mm, null for all-day
  end: string | null;
  allDay: boolean;
}

const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
const TOKEN_KEY = 'googleToken';
const CACHE_KEY = 'googleEventsCache';
export const CACHE_TTL_MS = 10 * 60_000;

interface StoredToken {
  token: string;
  expiresAt: number;
}

function area(): chrome.storage.StorageArea {
  return chrome.storage.session ?? chrome.storage.local;
}

export function redirectUrl(): string {
  if (!isExtension) return '';
  return chrome.identity?.getRedirectURL?.() ?? `https://${chrome.runtime.id}.chromiumapp.org/`;
}

export async function hasIdentityPermission(): Promise<boolean> {
  if (!isExtension) return false;
  return chrome.permissions.contains({ permissions: ['identity'] });
}

/** Must be called from a user gesture (click). */
export async function requestIdentityPermission(): Promise<boolean> {
  if (!isExtension) return false;
  return chrome.permissions.request({ permissions: ['identity'] });
}

export async function authorize(clientId: string, interactive: boolean): Promise<string> {
  if (!chrome.identity?.launchWebAuthFlow) throw new Error('The identity permission has not been granted.');
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('response_type', 'token');
  url.searchParams.set('redirect_uri', redirectUrl());
  url.searchParams.set('scope', SCOPE);
  url.searchParams.set('include_granted_scopes', 'true');
  if (!interactive) url.searchParams.set('prompt', 'none');

  const result = await chrome.identity.launchWebAuthFlow({ url: url.toString(), interactive });
  if (!result) throw new Error('Authorization was cancelled.');
  const params = new URLSearchParams(new URL(result).hash.slice(1));
  const error = params.get('error');
  if (error) throw new Error(error === 'access_denied' ? 'Access was denied.' : `Google returned: ${error}`);
  const token = params.get('access_token');
  if (!token) throw new Error('No access token was returned.');
  const expiresIn = Number(params.get('expires_in') ?? '3600');
  await area().set({ [TOKEN_KEY]: { token, expiresAt: Date.now() + (expiresIn - 60) * 1000 } satisfies StoredToken });
  return token;
}

async function cachedToken(): Promise<string | null> {
  const raw = (await area().get(TOKEN_KEY))[TOKEN_KEY] as StoredToken | undefined;
  return raw && raw.expiresAt > Date.now() ? raw.token : null;
}

/** Returns a valid token, attempting a silent re-authorization if the cached one expired. */
export async function getToken(clientId: string): Promise<string | null> {
  const cached = await cachedToken();
  if (cached) return cached;
  if (!(await hasIdentityPermission())) return null;
  try {
    return await authorize(clientId, false);
  } catch {
    return null;
  }
}

function hhmm(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export async function fetchEventsForDate(token: string, date: DateKey): Promise<GoogleEvent[]> {
  const start = parseDateKey(date);
  const end = parseDateKey(addDays(date, 1));
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.searchParams.set('timeMin', start.toISOString());
  url.searchParams.set('timeMax', end.toISOString());
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('orderBy', 'startTime');
  url.searchParams.set('maxResults', '50');
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) {
    await area().remove(TOKEN_KEY);
    throw new Error('Google session expired. Please reconnect.');
  }
  if (!res.ok) throw new Error(`Google Calendar request failed (${res.status}).`);
  const body = (await res.json()) as {
    items?: { id: string; summary?: string; status?: string; start?: { dateTime?: string; date?: string }; end?: { dateTime?: string } }[];
  };
  return (body.items ?? [])
    .filter((e) => e.status !== 'cancelled')
    .map((e) => {
      const allDay = !e.start?.dateTime;
      return {
        id: e.id,
        title: e.summary?.trim() || '(No title)',
        date,
        allDay,
        start: allDay ? null : hhmm(e.start!.dateTime!),
        end: e.end?.dateTime ? hhmm(e.end.dateTime) : null,
      };
    });
}

export async function readCache(date: DateKey): Promise<{ events: GoogleEvent[]; fetchedAt: number } | null> {
  const raw = (await area().get(CACHE_KEY))[CACHE_KEY] as { date: DateKey; events: GoogleEvent[]; fetchedAt: number } | undefined;
  return raw && raw.date === date ? raw : null;
}

export async function writeCache(date: DateKey, events: GoogleEvent[]): Promise<void> {
  await area().set({ [CACHE_KEY]: { date, events, fetchedAt: Date.now() } });
}

export async function disconnect(): Promise<void> {
  const token = await cachedToken();
  await area().remove([TOKEN_KEY, CACHE_KEY]);
  if (token) {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST' }).catch(() => undefined);
  }
}
