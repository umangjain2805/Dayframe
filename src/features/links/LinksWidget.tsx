import { useEffect, useState } from 'react';
import { Link2, Pencil, Plus, Trash2 } from 'lucide-react';
import type { QuickLink } from '../../types';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { Modal } from '../../components/ui/Modal';
import { Field } from '../../components/ui/controls';
import { setKey, useStore } from '../../storage/store';
import { faviconUrl } from '../../lib/env';
import { normalizeLinkUrl } from '../../lib/search';
import { uid } from '../../lib/id';
import { brandFor, hasRealFavicon } from './favicon';

const DRAG_TYPE = 'application/x-dayframe-link';

function Favicon({ link }: { link: QuickLink }) {
  const src = faviconUrl(link.url, 64);
  const [real, setReal] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void hasRealFavicon(link.url).then((ok) => alive && setReal(ok));
    return () => {
      alive = false;
    };
  }, [link.url]);

  if (src && real) {
    return <img src={src} alt="" width={36} height={36} className="h-9 w-9 object-contain" onError={() => setReal(false)} draggable={false} />;
  }
  if (src && real === null) return <span aria-hidden className="h-9 w-9" />;
  const brand = brandFor(link.url);
  return (
    <span
      aria-hidden
      className="flex h-9 w-9 items-center justify-center rounded-[9px] text-[0.95rem] font-bold tracking-tight"
      style={brand ? { background: brand.bg, color: brand.fg } : undefined}
    >
      {brand ? brand.text : <span className="flex h-full w-full items-center justify-center rounded-[9px] bg-accent/15 text-accent-ink">{link.title.charAt(0).toUpperCase()}</span>}
    </span>
  );
}

function moveLink(links: QuickLink[], dragId: string, targetId: string): QuickLink[] {
  const from = links.findIndex((l) => l.id === dragId);
  const to = links.findIndex((l) => l.id === targetId);
  if (from === -1 || to === -1 || from === to) return links;
  const next = [...links];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function LinksWidget() {
  const links = useStore('links');
  const [editing, setEditing] = useState<QuickLink | 'new' | null>(null);
  const [over, setOver] = useState<string | null>(null);

  return (
    <WidgetCard
      title="Quick links"
      titleId="w-links"
      right={
        <button type="button" className="icon-btn h-7 w-7" aria-label="Add link" title="Add link" onClick={() => setEditing('new')}>
          <Plus size={16} />
        </button>
      }
    >
      <div className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden px-6 pb-5 pt-4">
        {links.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <Link2 size={24} className="text-faint" />
            <p className="text-sm text-muted">Pin the sites you visit every day.</p>
            <button type="button" className="btn-ghost h-8 text-xs" onClick={() => setEditing('new')}>
              <Plus size={14} /> Add a link
            </button>
          </div>
        ) : (
          <ul className="flex h-full max-h-[118px] min-h-[84px] gap-[14px]" aria-label="Quick links">
            {links.map((link) => (
              <li
                key={link.id}
                className={`group relative h-full min-w-[96px] max-w-[150px] flex-1 rounded-xl transition-shadow ${
                  over === link.id ? 'ring-2 ring-accent/60' : ''
                }`}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG_TYPE, link.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
                  e.preventDefault();
                  setOver(link.id);
                }}
                onDragLeave={() => setOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  const id = e.dataTransfer.getData(DRAG_TYPE);
                  if (id) setKey('links', (ls) => moveLink(ls, id, link.id));
                }}
                onKeyDown={(e) => {
                  if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
                  e.preventDefault();
                  const idx = links.findIndex((l) => l.id === link.id);
                  const target = links[idx + (e.key === 'ArrowLeft' ? -1 : 1)];
                  if (target) setKey('links', (ls) => moveLink(ls, link.id, target.id));
                }}
              >
                <a
                  href={link.url}
                  title={`${link.title} (Alt+←/→ to reorder)`}
                  className="flex h-full flex-col items-center justify-center gap-2.5 rounded-xl border border-line bg-elev/40 px-2 transition-colors hover:border-faint/60 hover:bg-elev"
                  draggable={false}
                >
                  <Favicon link={link} />
                  <span className="w-full truncate text-center text-[0.95rem] text-ink">{link.title}</span>
                </a>
                <button
                  type="button"
                  onClick={() => setEditing(link)}
                  aria-label={`Edit ${link.title}`}
                  className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-card/90 text-muted opacity-0 transition-opacity hover:text-ink focus:opacity-100 group-hover:opacity-100"
                >
                  <Pencil size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <LinkDialog link={editing} onClose={() => setEditing(null)} />
    </WidgetCard>
  );
}

function LinkDialog({ link, onClose }: { link: QuickLink | 'new' | null; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const existing = link && link !== 'new' ? link : null;

  useEffect(() => {
    setTitle(existing?.title ?? '');
    setUrl(existing?.url ?? '');
    setError('');
  }, [link, existing]);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeLinkUrl(url);
    if (!normalized) return setError('Please enter a valid web address, e.g. github.com');
    const name = title.trim() || new URL(normalized).hostname.replace(/^www\./, '');
    if (existing) setKey('links', (ls) => ls.map((l) => (l.id === existing.id ? { ...l, title: name, url: normalized } : l)));
    else setKey('links', (ls) => [...ls, { id: uid('l'), title: name, url: normalized }]);
    onClose();
  };

  return (
    <Modal
      open={!!link}
      onClose={onClose}
      title={existing ? 'Edit link' : 'Add link'}
      footer={
        <>
          {existing && (
            <button
              type="button"
              className="btn-danger mr-auto"
              onClick={() => {
                setKey('links', (ls) => ls.filter((l) => l.id !== existing.id));
                onClose();
              }}
            >
              <Trash2 size={16} /> Remove
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="link-form" className="btn-primary">
            Save
          </button>
        </>
      }
    >
      <form id="link-form" onSubmit={save} className="space-y-4">
        <Field label="URL">
          <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="github.com" inputMode="url" />
        </Field>
        <Field label="Name (optional)">
          <input className="input" value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} placeholder="GitHub" />
        </Field>
        {error && <p className="text-sm text-high">{error}</p>}
      </form>
    </Modal>
  );
}
