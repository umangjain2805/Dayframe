import { useUI } from '../../storage/ui';

export function Toast() {
  const toast = useUI((s) => s.toast);
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2">
      {toast && (
        <div
          key={toast.id}
          className={`rounded-xl border px-4 py-2.5 text-sm shadow-2xl ${
            toast.tone === 'error' ? 'border-high/40 bg-card text-high' : 'border-line bg-card text-ink'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
