/** Small shared building blocks for the internal pages, styled with Dayframe's tokens. */
import { useState, type ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import { parseDomainList } from '../../lib/domains';

export function PageHeader({ title, subtitle, actions, icon }: { title: string; subtitle?: ReactNode; actions?: ReactNode; icon?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="flex items-center gap-3 text-[1.75rem] font-semibold tracking-[-0.02em]">
          {icon && <span className="text-accent-ink">{icon}</span>}
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ title, right, children, className = '', id }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`card animate-rise p-5 ${className}`} aria-label={typeof title === 'string' ? title : undefined}>
      {(title || right) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-[1.02rem] font-semibold">{title}</h2>}
          {right && <div className="flex items-center gap-2">{right}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' }) {
  return (
    <div className="panel px-4 py-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone === 'good' ? 'text-accent-ink' : tone === 'bad' ? 'text-high' : ''}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-faint">{sub}</div>}
    </div>
  );
}

export function Progress({ value, max, label, tone, className = 'h-2' }: { value: number; max: number; label: string; tone?: 'bad'; className?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className={`overflow-hidden rounded-full bg-line/70 ${className}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)}>
      <div className={`h-full rounded-full transition-[width] duration-500 ${tone === 'bad' ? 'bg-high' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      {icon && <span className="text-faint">{icon}</span>}
      <p className="text-sm font-medium text-ink/90">{title}</p>
      {children && <div className="max-w-md text-xs text-faint">{children}</div>}
    </div>
  );
}

/** Editable list of domains shown as chips. `canRemove` lets strict mode prevent removals. */
export function DomainList({
  domains,
  onChange,
  label,
  placeholder = 'example.com',
  canRemove = () => true,
  removeHint,
}: {
  domains: string[];
  onChange: (next: string[]) => void;
  label: string;
  placeholder?: string;
  canRemove?: (d: string) => boolean;
  removeHint?: string;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const add = () => {
    const { domains: parsed, invalid } = parseDomainList(text);
    if (invalid.length) setError(`Not a valid domain: ${invalid.join(', ')}`);
    else setError('');
    const next = Array.from(new Set([...domains, ...parsed]));
    if (next.length !== domains.length) onChange(next);
    if (!invalid.length) setText('');
  };
  return (
    <div>
      <ul className="flex flex-wrap gap-1.5" aria-label={label}>
        {domains.length === 0 && <li className="text-xs text-faint">No sites yet.</li>}
        {domains.map((d) => {
          const removable = canRemove(d);
          return (
            <li key={d} className="chip border border-line bg-elev/60 py-1 pl-2.5 pr-1 text-xs text-ink">
              {d}
              <button
                type="button"
                className="rounded p-0.5 text-faint hover:text-high disabled:opacity-40 disabled:hover:text-faint"
                onClick={() => onChange(domains.filter((x) => x !== d))}
                disabled={!removable}
                title={removable ? `Remove ${d}` : removeHint}
                aria-label={`Remove ${d}`}
              >
                <X size={12} />
              </button>
            </li>
          );
        })}
      </ul>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input className="input h-9 text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={`Add to ${label}`} />
        <button type="submit" className="btn-ghost h-9 shrink-0 text-sm">
          <Plus size={14} /> Add
        </button>
      </form>
      {error && <p className="mt-1 text-xs text-high">{error}</p>}
    </div>
  );
}

export function NumberStepper({ value, onChange, min, max, label, step = 1, suffix }: { value: number; onChange: (n: number) => void; min: number; max: number; label: string; step?: number; suffix?: string }) {
  const [text, setText] = useState<string | null>(null);
  const commit = (n: number) => {
    setText(null);
    if (!Number.isFinite(n)) return;
    const v = Math.round(Math.min(max, Math.max(min, n)));
    if (v !== value) onChange(v);
  };
  return (
    <div className="flex items-center gap-1">
      <button type="button" className="icon-btn h-8 w-8 border border-line" aria-label={`Decrease ${label}`} onClick={() => commit(value - step)} disabled={value <= min}>
        −
      </button>
      <input
        className="input h-8 w-16 px-1 text-center tabular-nums"
        inputMode="numeric"
        aria-label={label}
        value={text ?? String(value)}
        onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 4))}
        onBlur={() => text !== null && commit(Number(text))}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <button type="button" className="icon-btn h-8 w-8 border border-line" aria-label={`Increase ${label}`} onClick={() => commit(value + step)} disabled={value >= max}>
        +
      </button>
      {suffix && <span className="ml-1 text-xs text-muted">{suffix}</span>}
    </div>
  );
}

export function StrictNotice({ pending }: { pending: string | null }) {
  if (!pending) return null;
  return (
    <p className="rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-ink" role="status">
      🔒 Strict mode: {pending} takes effect tomorrow.
    </p>
  );
}
