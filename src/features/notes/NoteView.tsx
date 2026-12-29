import { Fragment } from 'react';
import type { Block, Inline } from '../../lib/markdown';

function InlineView({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) => {
        switch (p.type) {
          case 'bold':
            return <strong key={i} className="font-semibold text-ink">{p.text}</strong>;
          case 'italic':
            return <em key={i}>{p.text}</em>;
          case 'strike':
            return <s key={i} className="text-muted">{p.text}</s>;
          case 'code':
            return <code key={i} className="rounded bg-elev px-1 py-px font-mono text-[0.85em]">{p.text}</code>;
          case 'link':
            return (
              <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className="text-accent-ink underline underline-offset-2" onClick={(e) => e.stopPropagation()}>
                {p.text}
              </a>
            );
          default:
            return <Fragment key={i}>{p.text}</Fragment>;
        }
      })}
    </>
  );
}

export function NoteView({ blocks, onToggle }: { blocks: Block[]; onToggle: (line: number) => void }) {
  return (
    <div className="space-y-[3px] text-[0.95rem] leading-[1.55] text-ink/90">
      {blocks.map((b) => {
        switch (b.type) {
          case 'blank':
            return <div key={b.line} className="h-2" />;
          case 'heading':
            return (
              <p key={b.line} className={`font-semibold text-ink ${b.level === 1 ? 'text-lg' : 'text-base'}`}>
                <InlineView parts={b.inline} />
              </p>
            );
          case 'bullet':
            return (
              <p key={b.line} className="flex gap-2.5 pl-1">
                <span aria-hidden className="select-none">•</span>
                <span className="min-w-0 break-words">
                  <InlineView parts={b.inline} />
                </span>
              </p>
            );
          case 'numbered':
            return (
              <p key={b.line} className="flex gap-2 pl-1">
                <span className="select-none tabular-nums text-muted">{b.n}.</span>
                <span className="min-w-0 break-words">
                  <InlineView parts={b.inline} />
                </span>
              </p>
            );
          case 'todo':
            return (
              <p key={b.line} className="flex items-start gap-2.5 pl-0.5">
                <input
                  type="checkbox"
                  checked={b.checked}
                  onChange={() => onToggle(b.line)}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-[5px] h-[14px] w-[14px] shrink-0 cursor-pointer accent-[rgb(var(--accent))]"
                  aria-label="Toggle checklist item"
                />
                <span className={`min-w-0 break-words ${b.checked ? 'text-muted line-through' : ''}`}>
                  <InlineView parts={b.inline} />
                </span>
              </p>
            );
          default:
            return (
              <p key={b.line} className="break-words">
                <InlineView parts={b.inline} />
              </p>
            );
        }
      })}
    </div>
  );
}
