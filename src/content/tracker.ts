/**
 * DOM-free playback tracker for the Shorts content script. It is fed one sample per tick
 * (which Short is on screen, whether it is actively playing) and decides when to report a
 * Short as watched and when to flush accumulated watch time. Kept pure for unit testing.
 */
import { COUNT_AFTER_MS } from '../lib/wellbeing';

export interface TrackerSample {
  now: number;
  /** Shorts video id in the URL, or null when not on a Short. */
  id: string | null;
  /** A Shorts video is playing, visible and not blocked. */
  playing: boolean;
  /** Local date key of `now`. */
  date: string;
}

export interface TrackerEffects {
  count(id: string): void;
  flushTime(date: string, ms: number): void;
}

/** Ignore gaps longer than this between samples (sleep, throttled background timers). */
const MAX_STEP_MS = 1500;
const FLUSH_EVERY_MS = 15_000;

export class PlaybackTracker {
  private id: string | null = null;
  private watchedMs = 0;
  private reported = new Set<string>();
  private lastAt: number | null = null;
  private unflushedMs = 0;
  private unflushedDate = '';

  constructor(private readonly fx: TrackerEffects) {}

  /** Ids that were already counted (from storage) never need reporting again. */
  markCounted(ids: Iterable<string>) {
    for (const id of ids) this.reported.add(id);
  }

  /** Called when the day changes so yesterday's report memory doesn't suppress today's counts. */
  resetDay() {
    this.reported.clear();
  }

  sample(s: TrackerSample) {
    if (s.id !== this.id) {
      this.id = s.id;
      this.watchedMs = 0;
    }
    if (s.date !== this.unflushedDate) this.flush();
    this.unflushedDate = s.date;

    const step = this.lastAt === null ? 0 : Math.min(MAX_STEP_MS, Math.max(0, s.now - this.lastAt));
    this.lastAt = s.now;
    if (!s.id || !s.playing) return;

    this.watchedMs += step;
    this.unflushedMs += step;
    if (this.watchedMs >= COUNT_AFTER_MS && !this.reported.has(s.id)) {
      this.reported.add(s.id);
      this.fx.count(s.id);
    }
    if (this.unflushedMs >= FLUSH_EVERY_MS) this.flush();
  }

  /** Allows a rejected id to be reported again later (e.g. after the limit is raised). */
  forget(id: string) {
    this.reported.delete(id);
  }

  /** Stops measuring the gap until the next sample (tab hidden, ticking paused). */
  pause() {
    this.lastAt = null;
    this.flush();
  }

  flush() {
    if (this.unflushedMs > 0 && this.unflushedDate) this.fx.flushTime(this.unflushedDate, Math.round(this.unflushedMs));
    this.unflushedMs = 0;
  }
}
