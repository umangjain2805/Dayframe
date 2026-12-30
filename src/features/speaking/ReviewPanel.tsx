import { useEffect, useRef, useState } from 'react';
import { Download, Flag, Hourglass, Plus, Trash2, VideoOff } from 'lucide-react';
import type { NoteKind, SpeakingDimension, SpeakingSession } from '../../types';
import { setKey } from '../../storage/store';
import { toast } from '../../storage/ui';
import { ConfirmDialog } from '../../components/ui/Modal';
import { Segmented } from '../../components/ui/controls';
import {
  addNote, DIMENSION_LABEL, downloadName, formatClock, markVideoDeleted, NOTE_LABEL, overallScore, removeNote, removeSession, setScore, setSummary,
  SPEAKING_DIMENSIONS, timeUntilExpiry,
} from '../../lib/speaking';
import { idbVideoStore } from '../../lib/speakingVideo';
import { formatShortDate, toDateKey } from '../../lib/date';

const KIND_STYLE: Record<NoteKind, string> = {
  mistake: 'bg-high/15 text-high',
  improve: 'bg-med/15 text-med',
  good: 'bg-low/15 text-low',
};

type Load = { state: 'loading' } | { state: 'ready'; url: string; mime: string } | { state: 'gone' };

/** Playback, timestamped notes, self-assessment and download/delete for one session. */
export function ReviewPanel({ session, now, onDeleted }: { session: SpeakingSession; now: number; onDeleted: () => void }) {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [kind, setKind] = useState<NoteKind>('mistake');
  const [text, setText] = useState('');
  const [summary, setSummaryText] = useState(session.summary);
  const [confirm, setConfirm] = useState<'video' | 'session' | null>(null);
  const player = useRef<HTMLVideoElement>(null);
  const hasVideo = session.hasVideo;

  useEffect(() => {
    setSummaryText(session.summary);
  }, [session.id, session.summary]);

  // Load the recording from IndexedDB into an object URL for this session only.
  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    setLoad(hasVideo ? { state: 'loading' } : { state: 'gone' });
    if (hasVideo) {
      idbVideoStore
        .get(session.id)
        .then((rec) => {
          if (cancelled) return;
          if (!rec) return setLoad({ state: 'gone' });
          url = URL.createObjectURL(rec.blob);
          setLoad({ state: 'ready', url, mime: rec.mime });
        })
        .catch(() => !cancelled && setLoad({ state: 'gone' }));
    }
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [session.id, hasVideo]);

  /** MediaRecorder files report an infinite duration until seeked to the end once; this makes seeking work. */
  function fixDuration() {
    const v = player.current;
    if (!v || v.duration !== Infinity) return;
    const reset = () => {
      v.removeEventListener('timeupdate', reset);
      v.currentTime = 0;
    };
    v.addEventListener('timeupdate', reset);
    v.currentTime = 1e101;
  }

  function seek(at: number) {
    const v = player.current;
    if (!v) return;
    v.currentTime = at;
    void v.play().catch(() => undefined);
  }

  function addCurrentNote() {
    const t = text.trim();
    if (!t) return;
    setKey('speaking', (s) => addNote(s, session.id, player.current?.currentTime ?? 0, kind, t));
    setText('');
  }

  function download() {
    void idbVideoStore.get(session.id).then((rec) => {
      if (!rec) return toast('This video is no longer stored.', 'error');
      const ext = rec.mime.includes('mp4') ? 'mp4' : 'webm';
      const url = URL.createObjectURL(rec.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = downloadName(session, ext);
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    });
  }

  async function deleteVideo() {
    try {
      await idbVideoStore.delete(session.id);
      setKey('speaking', (s) => markVideoDeleted(s, session.id, Date.now()));
      toast('Video deleted. Your scores and notes are kept.');
    } catch {
      toast('Could not delete the video.', 'error');
    }
  }

  async function deleteSession() {
    try {
      await idbVideoStore.delete(session.id);
    } catch {
      /* nothing stored */
    }
    setKey('speaking', (s) => removeSession(s, session.id));
    onDeleted();
    toast('Session deleted.');
  }

  const overall = overallScore(session.scores);
  const expiry = timeUntilExpiry(session, now);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold leading-snug">{session.topic}</h3>
          <p className="mt-0.5 text-xs text-muted">
            {formatShortDate(session.date)} · {formatClock(session.durationSec)} min{overall !== null && ` · overall ${overall.toFixed(1)}/5`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasVideo && (
            <>
              <button type="button" className="btn-ghost h-9 text-sm" onClick={download}>
                <Download size={15} /> Download
              </button>
              <button type="button" className="btn-ghost h-9 text-sm" onClick={() => setConfirm('video')}>
                <VideoOff size={15} /> Delete video
              </button>
            </>
          )}
          <button type="button" className="btn-ghost h-9 text-sm text-high" onClick={() => setConfirm('session')}>
            <Trash2 size={15} /> Delete session
          </button>
        </div>
      </div>

      {load.state === 'ready' && (
        <video
          ref={player}
          src={load.url}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={fixDuration}
          className="aspect-video w-full rounded-2xl border border-line bg-black"
          aria-label={`Recording: ${session.topic}`}
        />
      )}
      {load.state === 'loading' && <div className="aspect-video w-full animate-pulse rounded-2xl bg-elev/50" aria-busy="true" />}
      {load.state === 'gone' && (
        <div className="panel flex items-center gap-3 px-4 py-4 text-sm text-muted">
          <VideoOff size={20} className="shrink-0 text-faint" />
          <span>
            {session.videoDeletedAt
              ? `The video was deleted on ${formatShortDate(toDateKey(new Date(session.videoDeletedAt)))}.`
              : 'The video is no longer stored on this device.'}{' '}
            Your topic, scores and notes are kept.
          </span>
        </div>
      )}
      {expiry && (
        <p className="flex items-center gap-1.5 text-xs text-faint">
          <Hourglass size={12} /> Video is deleted automatically in {expiry}. Download it to keep a copy.
        </p>
      )}

      <section aria-label="Timestamped notes">
        <h4 className="mb-2 text-sm font-semibold">Notes by timestamp</h4>
        {hasVideo && load.state === 'ready' ? (
          <form
            className="mb-3 flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addCurrentNote();
            }}
          >
            <Segmented
              label="Note type"
              size="sm"
              value={kind}
              onChange={setKind}
              options={(['mistake', 'improve', 'good'] as NoteKind[]).map((k) => ({ value: k, label: NOTE_LABEL[k] }))}
            />
            <input
              className="input h-9 min-w-[12rem] flex-1"
              value={text}
              maxLength={1000}
              onChange={(e) => setText(e.target.value)}
              placeholder="Pause the video, then note what to fix…"
              aria-label="Note text"
            />
            <button type="submit" className="btn-primary h-9 text-sm" disabled={!text.trim()}>
              <Plus size={15} /> Add at current time
            </button>
          </form>
        ) : (
          <p className="mb-3 text-xs text-faint">Notes can only be added at a point in the video while it is available.</p>
        )}
        {session.notes.length === 0 ? (
          <p className="text-sm text-faint">No notes yet.</p>
        ) : (
          <ul className="space-y-1.5">
            {session.notes.map((n) => (
              <li key={n.id} className="panel flex items-start gap-3 px-3 py-2 text-sm">
                <button
                  type="button"
                  className="mt-0.5 shrink-0 rounded-md bg-elev px-2 py-0.5 text-xs font-medium tabular-nums hover:text-accent-ink disabled:cursor-default disabled:hover:text-inherit"
                  disabled={load.state !== 'ready'}
                  onClick={() => seek(n.at)}
                  aria-label={`Jump to ${formatClock(n.at)}`}
                >
                  {formatClock(n.at)}
                </button>
                <span className={`chip shrink-0 ${KIND_STYLE[n.kind]}`}>
                  <Flag size={10} /> {NOTE_LABEL[n.kind]}
                </span>
                <span className="min-w-0 flex-1 break-words">{n.text}</span>
                <button
                  type="button"
                  className="icon-btn h-6 w-6 shrink-0"
                  aria-label={`Delete note at ${formatClock(n.at)}`}
                  onClick={() => setKey('speaking', (s) => removeNote(s, session.id, n.id))}
                >
                  <Trash2 size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Self-assessment">
        <h4 className="mb-2 text-sm font-semibold">Self-assessment</h4>
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {SPEAKING_DIMENSIONS.map((d) => (
            <ScoreRow key={d} dim={d} value={session.scores[d]} onChange={(v) => setKey('speaking', (s) => setScore(s, session.id, d, v))} />
          ))}
        </div>
      </section>

      <label className="block">
        <span className="label">What to improve next time</span>
        <textarea
          className="input h-24 resize-y py-2"
          value={summary}
          maxLength={5000}
          onChange={(e) => setSummaryText(e.target.value)}
          onBlur={() => summary !== session.summary && setKey('speaking', (s) => setSummary(s, session.id, summary))}
          placeholder="Fewer filler words, slow down at the start, look at the camera…"
        />
      </label>

      <ConfirmDialog
        open={confirm === 'video'}
        onClose={() => setConfirm(null)}
        title="Delete this video?"
        message="The recording is removed from this device and cannot be recovered. The topic, scores and notes stay in your history."
        confirmLabel="Delete video"
        danger
        onConfirm={() => void deleteVideo()}
      />
      <ConfirmDialog
        open={confirm === 'session'}
        onClose={() => setConfirm(null)}
        title="Delete this session?"
        message="The video, scores and notes for this session are removed and no longer count toward your progress or streak."
        confirmLabel="Delete session"
        danger
        onConfirm={() => void deleteSession()}
      />
    </div>
  );
}

function ScoreRow({ dim, value, onChange }: { dim: SpeakingDimension; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span id={`score-${dim}`} className="text-sm">
        {DIMENSION_LABEL[dim]}
      </span>
      <div role="radiogroup" aria-labelledby={`score-${dim}`} className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} of 5`}
            title={value === n ? 'Click again to clear' : `${n} of 5`}
            onClick={() => onChange(value === n ? 0 : n)}
            className={`h-8 w-8 rounded-lg border text-sm font-medium tabular-nums transition-colors ${
              value === n ? 'border-accent bg-accent text-accent-fg' : value >= n ? 'border-accent/40 bg-accent/15 text-accent-ink' : 'border-line text-muted hover:border-accent/50 hover:text-ink'
            }`}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}
