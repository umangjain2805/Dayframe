import { Trophy, X } from 'lucide-react';
import { setUI, useUI } from '../../storage/ui';


/** A small, dismissible card with a soft glow. No confetti, no sound, auto-hides. */
export function Celebration() {
  const c = useUI((s) => s.celebration);
  if (!c) return null;
  return (
    <div className="fixed bottom-6 right-6 z-50 animate-rise" role="status" aria-live="polite">
      <div className="animate-glow flex max-w-sm items-start gap-3 rounded-2xl border border-accent/40 bg-card px-4 py-3 shadow-2xl">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent-ink">
          <Trophy size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs uppercase tracking-wide text-accent-ink">Milestone reached</p>
          <p className="font-semibold">{c.title}</p>
          <p className="text-xs text-muted">{c.description}</p>
        </div>
        <button type="button" className="icon-btn h-7 w-7" aria-label="Dismiss" onClick={() => setUI({ celebration: null })}>
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
