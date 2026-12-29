import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bold, Check, ChevronDown, Italic, List, ListChecks, Pencil, Plus, Trash2 } from 'lucide-react';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { Menu } from '../../components/ui/Menu';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { Field } from '../../components/ui/controls';
import { getState, setKey, useStore } from '../../storage/store';
import { parseMarkdown, prefixLines, toggleTodoLine, wrapSelection, type EditResult } from '../../lib/markdown';
import { uid } from '../../lib/id';
import { NoteView } from './NoteView';

const SAVE_DELAY = 400;

function writeContent(id: string, content: string) {
  setKey('notes', (n) => ({
    ...n,
    items: n.items.map((it) => (it.id === id && it.content !== content ? { ...it, content, updatedAt: Date.now() } : it)),
  }));
}

export function NotesWidget() {
  const notes = useStore('notes');
  const active = notes.items.find((n) => n.id === notes.activeId) ?? notes.items[0];
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(active?.content ?? '');
  const [saved, setSaved] = useState(true);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<number>();
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    if (active) writeContent(active.id, draftRef.current);
    setSaved(true);
  }, [active]);

  // Adopt external changes (other tabs, switching notes) when not actively typing.
  useEffect(() => {
    if (!editing) setDraft(active?.content ?? '');
  }, [active?.id, active?.content, editing]);

  // Save pending text when switching notes or leaving the page.
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', flush);
    };
  }, [flush]);

  const update = (value: string) => {
    setDraft(value);
    setSaved(false);
    window.clearTimeout(timer.current);
    const id = active?.id;
    timer.current = window.setTimeout(() => {
      if (id) writeContent(id, value);
      setSaved(true);
    }, SAVE_DELAY);
  };

  const applyEdit = (fn: (v: string, s: number, e: number) => EditResult) => {
    const ta = textRef.current;
    if (!ta) return;
    const r = fn(ta.value, ta.selectionStart, ta.selectionEnd);
    update(r.value);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(r.selStart, r.selEnd);
    });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      applyEdit((v, s, en) => wrapSelection(v, s, en, '**'));
    } else if (mod && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      applyEdit((v, s, en) => wrapSelection(v, s, en, '*'));
    } else if (e.key === 'Escape') {
      textRef.current?.blur();
    } else if (e.key === 'Enter' && !e.shiftKey) {
      // Continue bullet / checklist lists automatically.
      const ta = e.currentTarget;
      const before = ta.value.slice(0, ta.selectionStart);
      const line = before.slice(before.lastIndexOf('\n') + 1);
      const m = line.match(/^(\s*)([-*•]\s+(\[[ xX]\]\s+)?|(\d+)[.)]\s+)/);
      if (!m) return;
      e.preventDefault();
      const content = line.slice(m[0].length);
      if (!content.trim()) {
        // Empty list item: end the list.
        const start = ta.selectionStart - line.length;
        const next = ta.value.slice(0, start) + ta.value.slice(ta.selectionStart);
        update(next);
        requestAnimationFrame(() => ta.setSelectionRange(start, start));
        return;
      }
      let marker = m[0];
      if (m[3]) marker = `${m[1]}- [ ] `;
      else if (m[4]) marker = `${m[1]}${Number(m[4]) + 1}. `;
      const pos = ta.selectionStart;
      const next = ta.value.slice(0, pos) + '\n' + marker + ta.value.slice(ta.selectionEnd);
      update(next);
      const caret = pos + 1 + marker.length;
      requestAnimationFrame(() => ta.setSelectionRange(caret, caret));
    }
  };

  const blocks = useMemo(() => parseMarkdown(draft), [draft]);

  const switchTo = (id: string) => {
    flush();
    setEditing(false);
    setKey('notes', (n) => ({ ...n, activeId: id }));
  };

  const createNote = () => {
    flush();
    const now = Date.now();
    const note = { id: uid('n'), title: `Note ${notes.items.length + 1}`, content: '', createdAt: now, updatedAt: now };
    setKey('notes', (n) => ({ items: [...n.items, note], activeId: note.id }));
    setEditing(true);
    requestAnimationFrame(() => textRef.current?.focus());
  };

  const deleteNote = () => {
    if (!active) return;
    window.clearTimeout(timer.current);
    setEditing(false);
    setKey('notes', (n) => {
      const items = n.items.filter((it) => it.id !== active.id);
      if (items.length === 0) {
        const now = Date.now();
        items.push({ id: uid('n'), title: 'Notes', content: '', createdAt: now, updatedAt: now });
      }
      return { items, activeId: items[0].id };
    });
  };

  const tool = (label: string, icon: React.ReactNode, fn: (v: string, s: number, e: number) => EditResult) => (
    <button
      type="button"
      className="icon-btn h-7 w-7"
      aria-label={label}
      title={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => applyEdit(fn)}
    >
      {icon}
    </button>
  );

  return (
    <WidgetCard
      title="Quick notes"
      titleId="w-notes"
      headerClassName="pt-5"
      right={
        <>
          <span className="text-xs text-faint" aria-live="polite">
            {saved ? (editing ? 'Saved' : '') : 'Saving…'}
          </span>
          <Menu
            label="Notes"
            items={[
              ...notes.items.map((n) => ({
                key: n.id,
                label: n.title,
                active: n.id === active?.id,
                icon: n.id === active?.id ? <Check size={14} /> : <span className="w-[14px]" />,
                onSelect: () => switchTo(n.id),
              })),
              { key: '__new', label: 'New note', icon: <Plus size={14} />, onSelect: createNote },
              { key: '__rename', label: 'Rename note', icon: <Pencil size={14} />, onSelect: () => setRenameOpen(true) },
              { key: '__delete', label: 'Delete note', icon: <Trash2 size={14} />, danger: true, onSelect: () => setDeleteOpen(true) },
            ]}
            trigger={({ open, toggle, id }) => (
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={id}
                onClick={toggle}
                className="flex max-w-[150px] items-center gap-1 rounded-lg px-2 py-1 text-[0.85rem] text-muted hover:bg-elev hover:text-ink"
                title="Switch, add or manage notes"
              >
                <span className="truncate">{notes.items.length > 1 ? active?.title : 'Notes'}</span>
                <ChevronDown size={15} />
              </button>
            )}
          />
        </>
      }
    >
      <div className="flex min-h-0 flex-1 px-6 pb-6 pt-4">
        <div
          className={`relative flex min-h-0 flex-1 flex-col rounded-xl border transition-colors ${
            editing ? 'border-accent/50' : 'border-line hover:border-faint/60'
          }`}
        >
          {editing ? (
            <>
              <textarea
                ref={textRef}
                value={draft}
                autoFocus
                onChange={(e) => update(e.target.value)}
                onKeyDown={onKeyDown}
                onBlur={() => {
                  flush();
                  setEditing(false);
                }}
                aria-label={`Note: ${active?.title ?? ''}`}
                placeholder="- Bullet point&#10;- [ ] Checklist item&#10;**bold**, *italic*"
                className="min-h-0 flex-1 resize-none bg-transparent px-4 pb-10 pt-3 text-[0.95rem] leading-[1.55] text-ink placeholder:text-faint focus:outline-none"
              />
              <div className="absolute bottom-1.5 right-1.5 flex items-center gap-0.5 rounded-lg border border-line bg-card/95 p-0.5">
                {tool('Bold (Ctrl+B)', <Bold size={14} />, (v, s, e) => wrapSelection(v, s, e, '**'))}
                {tool('Italic (Ctrl+I)', <Italic size={14} />, (v, s, e) => wrapSelection(v, s, e, '*'))}
                {tool('Bulleted list', <List size={14} />, (v, s, e) => prefixLines(v, s, e, '- '))}
                {tool('Checklist', <ListChecks size={14} />, (v, s, e) => prefixLines(v, s, e, '- [ ] '))}
              </div>
            </>
          ) : (
            <div
              role="button"
              tabIndex={0}
              aria-label="Edit note"
              onClick={() => setEditing(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setEditing(true);
                }
              }}
              className="scroll-area flex-1 cursor-text px-4 py-3"
            >
              {draft.trim() ? (
                <NoteView
                  blocks={blocks}
                  onToggle={(line) => {
                    const next = toggleTodoLine(draft, line);
                    setDraft(next);
                    if (active) writeContent(active.id, next);
                  }}
                />
              ) : (
                <p className="text-[0.95rem] text-faint">Click to jot something down… Use “- ” for bullets and “- [ ] ” for checklists.</p>
              )}
            </div>
          )}
        </div>
      </div>
      <RenameDialog open={renameOpen} onClose={() => setRenameOpen(false)} noteId={active?.id ?? null} />
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete note?"
        message={`"${active?.title}" will be permanently deleted.`}
        confirmLabel="Delete note"
        danger
        onConfirm={deleteNote}
      />
    </WidgetCard>
  );
}

function RenameDialog({ open, onClose, noteId }: { open: boolean; onClose: () => void; noteId: string | null }) {
  const [title, setTitle] = useState('');
  useEffect(() => {
    if (open) setTitle(getState().notes.items.find((n) => n.id === noteId)?.title ?? '');
  }, [open, noteId]);
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !noteId) return;
    setKey('notes', (n) => ({ ...n, items: n.items.map((it) => (it.id === noteId ? { ...it, title: title.trim().slice(0, 80) } : it)) }));
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Rename note"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="rename-note" className="btn-primary" disabled={!title.trim()}>
            Save
          </button>
        </>
      }
    >
      <form id="rename-note" onSubmit={save}>
        <Field label="Title">
          <input className="input" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}
