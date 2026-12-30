/** Speak & Reflect: sessions, notes, scores, streaks, progress and the 5-day video cleanup. */
import { describe, expect, it } from 'vitest';
import type { SpeakingState } from '../src/types';
import {
  addNote, addSession, createSession, downloadName, expiredSessions, markVideoDeleted, overallScore, removeNote, removeSession, setScore, speakingProgress,
  speakingStreak, timeUntilExpiry, VIDEO_TTL_MS,
} from '../src/lib/speaking';
import { cleanupExpiredVideos, type VideoRecord, type VideoStore } from '../src/lib/speakingVideo';
import { normalizeKey, normSpeaking } from '../src/lib/normalize';
import { buildExport, parseImport } from '../src/lib/importExport';
import { defaultData } from '../src/lib/defaults';
import { memoryAdapter } from './helpers';

const DAY = 86_400_000;
const at = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).getTime();
const empty = (): SpeakingState => ({ sessions: [] });

function memoryVideos(): VideoStore & { map: Map<string, VideoRecord> } {
  const map = new Map<string, VideoRecord>();
  return {
    map,
    put: async (r) => void map.set(r.id, r),
    get: async (id) => map.get(id) ?? null,
    delete: async (id) => void map.delete(id),
    list: async () => [...map.values()].map((r) => ({ id: r.id, createdAt: r.createdAt })),
    clear: async () => map.clear(),
  };
}
const rec = (id: string, createdAt: number): VideoRecord => ({ id, blob: new Blob(['x']), mime: 'video/webm', createdAt, size: 1 });

describe('sessions', () => {
  it('creates a session with topic, 5-day expiry and no scores', () => {
    const now = at('2026-12-30');
    const s = createSession('  Describe   my project ', 301.4, now, 'a');
    expect(s.topic).toBe('Describe my project');
    expect(s.date).toBe('2026-12-30');
    expect(s.videoExpiresAt).toBe(now + 5 * DAY);
    expect(s.hasVideo).toBe(true);
    expect(Object.values(s.scores).every((v) => v === 0)).toBe(true);
    expect(overallScore(s.scores)).toBeNull();
  });

  it('edits scores, notes (sorted by time) and removes them', () => {
    let st = addSession(empty(), createSession('t', 60, at('2026-12-30'), 'a'));
    st = setScore(st, 'a', 'fluency', 4);
    st = setScore(st, 'a', 'grammar', 9);
    st = setScore(st, 'a', 'clarity', 2);
    expect(st.sessions[0].scores).toMatchObject({ fluency: 4, grammar: 5, clarity: 2, confidence: 0 });
    expect(overallScore(st.sessions[0].scores)).toBeCloseTo(11 / 3);
    st = addNote(st, 'a', 40.04, 'mistake', 'Said "he go"', 'n2');
    st = addNote(st, 'a', 5, 'good', 'Strong opening', 'n1');
    st = addNote(st, 'a', 9, 'improve', '   ', 'n3');
    expect(st.sessions[0].notes.map((n) => n.id)).toEqual(['n1', 'n2']);
    expect(st.sessions[0].notes[1].at).toBe(40);
    st = removeNote(st, 'a', 'n1');
    expect(st.sessions[0].notes).toHaveLength(1);
    expect(removeSession(st, 'a').sessions).toHaveLength(0);
  });

  it('formats expiry and download names', () => {
    const now = at('2026-12-30');
    const s = createSession('Why I love C++!', 10, now, 'a');
    expect(timeUntilExpiry(s, now)).toBe('5d 0h');
    expect(timeUntilExpiry(s, now + 5 * DAY - 90 * 60_000)).toBe('1h 30m');
    expect(timeUntilExpiry({ ...s, hasVideo: false }, now)).toBeNull();
    expect(downloadName(s)).toBe('dayframe-2026-12-30-why-i-love-c.webm');
  });
});

describe('persisted shape', () => {
  it('normalizes corrupt data and keeps valid sessions', () => {
    const good = createSession('ok', 30, at('2026-12-30'), 'a');
    const st = normSpeaking({ sessions: [good, { id: 'x' }, null, { ...good, id: 'b', scores: { fluency: 99, grammar: -3, clarity: 'x' }, notes: [{ id: 'n', at: -5, kind: 'zzz', text: 'hi' }, { id: 'm', text: '' }] }] });
    expect(st.sessions.map((s) => s.id)).toEqual(['a', 'b']);
    expect(st.sessions[1].scores).toMatchObject({ fluency: 5, grammar: 0, clarity: 0 });
    expect(st.sessions[1].notes).toEqual([{ id: 'n', at: 0, kind: 'improve', text: 'hi' }]);
    expect(normalizeKey('speaking', 'garbage')).toEqual({ sessions: [] });
    expect(defaultData().speaking).toEqual({ sessions: [] });
  });

  it('a deleted video can never be marked as present', () => {
    const s = normSpeaking({ sessions: [{ ...createSession('t', 1, 1, 'a'), hasVideo: true, videoDeletedAt: 5 }] }).sessions[0];
    expect(s.hasVideo).toBe(false);
  });

  it('exports and imports speaking history', () => {
    const data = defaultData();
    data.speaking = addSession(empty(), createSession('t', 30, at('2026-12-30'), 'a'));
    const out = parseImport(JSON.stringify(buildExport(data)));
    expect(out.ok && out.data.speaking?.sessions[0].topic).toBe('t');
    expect(out.ok && out.summary).toContain('1 speaking sessions');
  });
});

describe('streaks and progress', () => {
  const mk = (days: string[]) => days.reduce((st, d, i) => addSession(st, createSession('t', 60, at(d), `s${i}`)), empty());

  it('counts consecutive days and keeps the streak alive until the day ends', () => {
    const st = mk(['2026-12-27', '2026-12-28', '2026-12-29']);
    expect(speakingStreak(st, '2026-12-29')).toEqual({ current: 3, best: 3, practicedToday: true });
    expect(speakingStreak(st, '2026-12-30')).toEqual({ current: 3, best: 3, practicedToday: false });
    expect(speakingStreak(st, '2026-12-31').current).toBe(0);
  });

  it('tracks the best streak across gaps and ignores same-day repeats', () => {
    const st = mk(['2026-12-01', '2026-12-02', '2026-12-02', '2026-12-03', '2026-12-10', '2026-12-11']);
    expect(speakingStreak(st, '2026-12-11')).toEqual({ current: 2, best: 3, practicedToday: true });
  });

  it('computes averages, trend and recent improvement', () => {
    let st = empty();
    for (let i = 0; i < 10; i++) {
      st = addSession(st, createSession('t', 60, at('2026-12-20', 8) + i * 3_600_000, `s${i}`));
      st = setScore(st, `s${i}`, 'fluency', i < 5 ? 2 : 4);
    }
    st = addSession(st, createSession('unrated', 120, at('2026-12-21'), 'u'));
    const p = speakingProgress(st, '2026-12-21');
    expect(p.sessions).toBe(11);
    expect(p.totalMinutes).toBe(12);
    expect(p.averages.fluency).toBe(3);
    expect(p.averages.grammar).toBeNull();
    expect(p.trend).toHaveLength(10);
    expect(p.improvement).toBe(2);
    expect(p.last7Days.at(-1)).toEqual({ date: '2026-12-21', count: 1 });
  });
});

describe('5-day video cleanup', () => {
  async function setup(now: number) {
    const videos = memoryVideos();
    let st = empty();
    const plan: [string, number][] = [['old', now - 5 * DAY - 1000], ['exact', now - 5 * DAY], ['fresh', now - 4 * DAY]];
    for (const [id, created] of plan) {
      await videos.put(rec(id, created));
      st = addSession(st, createSession(`topic ${id}`, 60, created, id));
      st = setScore(st, id, 'confidence', 4);
      st = addNote(st, id, 3, 'mistake', `note ${id}`);
    }
    const adapter = memoryAdapter({ speaking: st });
    return { videos, adapter };
  }

  it('deletes videos 5 days after creation but preserves topics, scores and notes', async () => {
    const now = at('2026-12-30');
    const { videos, adapter } = await setup(now);
    const res = await cleanupExpiredVideos(videos, adapter, now);
    expect(res).toEqual({ deletedVideos: 2, updatedSessions: 2 });
    expect([...videos.map.keys()]).toEqual(['fresh']);
    const st = normSpeaking(adapter.data.speaking);
    const by = Object.fromEntries(st.sessions.map((s) => [s.id, s]));
    expect(by.old).toMatchObject({ hasVideo: false, videoDeletedAt: now, topic: 'topic old', scores: { confidence: 4 } });
    expect(by.old.notes[0].text).toBe('note old');
    expect(by.exact.hasVideo).toBe(false);
    expect(by.fresh.hasVideo).toBe(true);
    expect(expiredSessions(st, now)).toHaveLength(0);
  });

  it('is idempotent, and expires the fresh video once its time comes', async () => {
    const now = at('2026-12-30');
    const { videos, adapter } = await setup(now);
    await cleanupExpiredVideos(videos, adapter, now);
    const writes = adapter.writes;
    expect(await cleanupExpiredVideos(videos, adapter, now + 1000)).toEqual({ deletedVideos: 0, updatedSessions: 0 });
    expect(adapter.writes).toBe(writes);
    expect(await cleanupExpiredVideos(videos, adapter, now + DAY + 1000)).toEqual({ deletedVideos: 1, updatedSessions: 1 });
    expect(videos.map.size).toBe(0);
  });

  it('marks sessions whose video vanished (cleared site data) and removes videos without metadata', async () => {
    const now = at('2026-12-30');
    const videos = memoryVideos();
    await videos.put(rec('stray', now - 6 * DAY));
    const st = addSession(empty(), createSession('lost', 30, now - DAY, 'lost'));
    const adapter = memoryAdapter({ speaking: st });
    const res = await cleanupExpiredVideos(videos, adapter, now);
    expect(res).toEqual({ deletedVideos: 1, updatedSessions: 1 });
    expect(normSpeaking(adapter.data.speaking).sessions[0]).toMatchObject({ hasVideo: false, topic: 'lost' });
  });

  it('keeps expiry anchored to the creation time even after manual deletion helpers', () => {
    const st = addSession(empty(), createSession('t', 1, 1000, 'a'));
    expect(st.sessions[0].videoExpiresAt).toBe(1000 + VIDEO_TTL_MS);
    expect(markVideoDeleted(markVideoDeleted(st, 'a', 5), 'a', 9).sessions[0].videoDeletedAt).toBe(5);
  });
});
