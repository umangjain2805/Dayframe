import { useCallback, useEffect, useRef, useState } from 'react';
import { Circle, Mic, Play, Square, Video, X } from 'lucide-react';
import { setKey } from '../../storage/store';
import { toast } from '../../storage/ui';
import { addSession, cleanTopic, createSession, formatClock, MAX_RECORD_SECONDS, PREP_SECONDS } from '../../lib/speaking';
import { idbVideoStore } from '../../lib/speakingVideo';
import { uid } from '../../lib/id';
import { Progress } from '../../components/ui/kit';

type Phase = 'topic' | 'starting' | 'prep' | 'rec' | 'saving';

const MIME_CANDIDATES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];

function pickMime(): string {
  return MIME_CANDIDATES.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? '';
}

function mediaError(e: unknown): string {
  const name = (e as DOMException | undefined)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera or microphone access was blocked. Allow it for Dayframe in the address bar (or browser site settings) and try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera or microphone was found. Connect one and try again.';
  if (name === 'NotReadableError') return 'The camera or microphone is in use by another app. Close it and try again.';
  return 'Could not start the camera and microphone.';
}

/** Topic → 30 s preparation → 5 min recording → saved locally. Everything stays in this browser. */
export function Recorder({ onSaved }: { onSaved: (id: string) => void }) {
  const [phase, setPhase] = useState<Phase>('topic');
  const [topic, setTopic] = useState('');
  const [activeTopic, setActiveTopic] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState(PREP_SECONDS);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const deadline = useRef(0);
  const recStartedAt = useRef(0);
  const discard = useRef(false);
  const topicRef = useRef('');

  const releaseMedia = useCallback(() => {
    window.clearInterval(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);

  // Leaving the page (or the component unmounting) always releases the camera and drops an unfinished take.
  useEffect(
    () => () => {
      discard.current = true;
      if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
      releaseMedia();
    },
    [releaseMedia],
  );

  useEffect(() => {
    if (video.current && stream.current && (phase === 'prep' || phase === 'rec')) video.current.srcObject = stream.current;
  }, [phase]);

  const finish = useCallback(async (blob: Blob, mime: string, durationSec: number) => {
    setPhase('saving');
    const now = Date.now();
    const id = uid('sp-');
    try {
      // Video first, metadata second: a session never points at a video that was not written.
      await idbVideoStore.put({ id, blob, mime, createdAt: now, size: blob.size });
      setKey('speaking', (s) => addSession(s, createSession(topicRef.current, durationSec, now, id)));
      toast('Recording saved on this device.');
      setTopic('');
      onSaved(id);
    } catch (e) {
      toast(`Could not save the recording: ${e instanceof Error ? e.message : 'storage error'}`, 'error');
    }
    setPhase('topic');
  }, [onSaved]);

  const startRecording = useCallback(() => {
    const s = stream.current;
    if (!s) return;
    window.clearInterval(timer.current);
    const mime = pickMime();
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(s, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 1_200_000, audioBitsPerSecond: 64_000 });
    } catch {
      setError('Recording is not supported in this browser.');
      releaseMedia();
      setPhase('topic');
      return;
    }
    chunks.current = [];
    discard.current = false;
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.current.push(e.data);
    };
    rec.onstop = () => {
      const type = rec.mimeType || mime || 'video/webm';
      const dur = Math.min(MAX_RECORD_SECONDS, (Date.now() - recStartedAt.current) / 1000);
      releaseMedia();
      if (discard.current || !chunks.current.length) {
        setPhase('topic');
        return;
      }
      void finish(new Blob(chunks.current, { type }), type, dur);
    };
    recorder.current = rec;
    recStartedAt.current = Date.now();
    rec.start(1000);
    deadline.current = recStartedAt.current + MAX_RECORD_SECONDS * 1000;
    setLeft(MAX_RECORD_SECONDS);
    setPhase('rec');
    timer.current = window.setInterval(() => {
      const remain = Math.ceil((deadline.current - Date.now()) / 1000);
      setLeft(Math.max(0, remain));
      if (remain <= 0 && rec.state !== 'inactive') rec.stop();
    }, 250);
  }, [finish, releaseMedia]);

  async function begin() {
    const t = cleanTopic(topic);
    if (!t) {
      setError('Enter what you will speak about first.');
      return;
    }
    setError(null);
    setPhase('starting');
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      stream.current = s;
    } catch (e) {
      setError(mediaError(e));
      setPhase('topic');
      return;
    }
    topicRef.current = t;
    setActiveTopic(t);
    deadline.current = Date.now() + PREP_SECONDS * 1000;
    setLeft(PREP_SECONDS);
    setPhase('prep');
    timer.current = window.setInterval(() => {
      const remain = Math.ceil((deadline.current - Date.now()) / 1000);
      setLeft(Math.max(0, remain));
      if (remain <= 0) startRecording();
    }, 250);
  }

  function cancel() {
    discard.current = true;
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
    else {
      releaseMedia();
      setPhase('topic');
    }
  }

  function stopAndSave() {
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
  }

  if (phase === 'topic' || phase === 'starting') {
    return (
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void begin();
        }}
      >
        <label className="block">
          <span className="label">What will you speak about?</span>
          <input
            className="input h-11 text-base"
            value={topic}
            maxLength={200}
            onChange={(e) => {
              setTopic(e.target.value);
              setError(null);
            }}
            placeholder="e.g. Describe a project you are proud of"
            aria-describedby="speak-hint"
            aria-invalid={error ? true : undefined}
          />
        </label>
        <p id="speak-hint" className="text-xs text-faint">
          You get {PREP_SECONDS} seconds to prepare, then up to {MAX_RECORD_SECONDS / 60} minutes of recording. Video and audio never leave this browser.
        </p>
        {error && (
          <p role="alert" className="rounded-lg border border-high/30 bg-high/10 px-3 py-2 text-sm text-high">
            {error}
          </p>
        )}
        <button type="submit" className="btn-primary h-11 px-5" disabled={phase === 'starting'}>
          <Video size={16} /> {phase === 'starting' ? 'Waiting for camera…' : 'Start preparing'}
        </button>
      </form>
    );
  }

  const recording = phase === 'rec';
  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl border border-line bg-black">
        <video ref={video} muted playsInline autoPlay className="aspect-video w-full -scale-x-100 object-cover" aria-label="Camera preview" />
        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent p-4 text-white">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-white/60">Topic</p>
            <p className="text-lg font-semibold leading-snug" data-testid="active-topic">
              {activeTopic}
            </p>
          </div>
          {recording && (
            <span className="chip shrink-0 bg-high/90 text-white">
              <Circle size={8} className="animate-pulse fill-current" /> REC
            </span>
          )}
        </div>
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/70 to-transparent p-4 text-white">
          <span className="text-xs text-white/70">{recording ? 'Recording' : 'Get ready'}</span>
          <span className="text-4xl font-semibold tabular-nums" data-testid="countdown" aria-live="off">
            {formatClock(left)}
          </span>
        </div>
      </div>
      <Progress
        value={recording ? MAX_RECORD_SECONDS - left : PREP_SECONDS - left}
        max={recording ? MAX_RECORD_SECONDS : PREP_SECONDS}
        label={recording ? 'Recording time elapsed' : 'Preparation time elapsed'}
        className="h-1.5"
      />
      <div className="flex flex-wrap items-center gap-2">
        {phase === 'prep' && (
          <>
            <button type="button" className="btn-primary" onClick={startRecording}>
              <Play size={16} /> Start recording now
            </button>
            <span className="text-sm text-muted">Recording starts automatically when the timer ends.</span>
          </>
        )}
        {recording && (
          <button type="button" className="btn-primary" onClick={stopAndSave}>
            <Square size={15} /> Stop &amp; save
          </button>
        )}
        {phase === 'saving' && <span className="text-sm text-muted">Saving…</span>}
        {phase !== 'saving' && (
          <button type="button" className="btn-ghost" onClick={cancel}>
            <X size={15} /> {recording ? 'Discard take' : 'Cancel'}
          </button>
        )}
        <span className="ml-auto flex items-center gap-1.5 text-xs text-faint">
          <Mic size={13} /> Camera and mic are on
        </span>
      </div>
    </div>
  );
}
