/**
 * A tiny, safe markdown subset for Quick Notes. Produces a plain AST that React renders,
 * so user content is never injected as HTML.
 */
export type Inline =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'strike'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string };

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3; inline: Inline[]; line: number }
  | { type: 'bullet'; inline: Inline[]; line: number }
  | { type: 'numbered'; n: number; inline: Inline[]; line: number }
  | { type: 'todo'; checked: boolean; inline: Inline[]; line: number }
  | { type: 'paragraph'; inline: Inline[]; line: number }
  | { type: 'blank'; line: number };

const INLINE_RE = /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_|https?:\/\/[^\s)]+)/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE_RE)) {
    const tok = m[0];
    const idx = m.index ?? 0;
    if (idx > last) out.push({ type: 'text', text: text.slice(last, idx) });
    if (tok.startsWith('**')) out.push({ type: 'bold', text: tok.slice(2, -2) });
    else if (tok.startsWith('~~')) out.push({ type: 'strike', text: tok.slice(2, -2) });
    else if (tok.startsWith('`')) out.push({ type: 'code', text: tok.slice(1, -1) });
    else if (tok.startsWith('*') || tok.startsWith('_')) out.push({ type: 'italic', text: tok.slice(1, -1) });
    else out.push({ type: 'link', text: tok, href: tok });
    last = idx + tok.length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out;
}

export function parseMarkdown(src: string): Block[] {
  return src.split('\n').map((raw, line): Block => {
    const l = raw.trimEnd();
    let m: RegExpMatchArray | null;
    if (!l.trim()) return { type: 'blank', line };
    if ((m = l.match(/^\s*[-*]\s+\[([ xX])\]\s?(.*)$/))) return { type: 'todo', checked: m[1] !== ' ', inline: parseInline(m[2]), line };
    if ((m = l.match(/^(#{1,3})\s+(.*)$/))) return { type: 'heading', level: m[1].length as 1 | 2 | 3, inline: parseInline(m[2]), line };
    if ((m = l.match(/^\s*[-*•]\s+(.*)$/))) return { type: 'bullet', inline: parseInline(m[1]), line };
    if ((m = l.match(/^\s*(\d+)[.)]\s+(.*)$/))) return { type: 'numbered', n: Number(m[1]), inline: parseInline(m[2]), line };
    return { type: 'paragraph', inline: parseInline(l), line };
  });
}

/** Toggles the checkbox on a given source line. */
export function toggleTodoLine(src: string, line: number): string {
  const lines = src.split('\n');
  const l = lines[line];
  if (l === undefined) return src;
  lines[line] = l.replace(/^(\s*[-*]\s+\[)([ xX])(\])/, (_, a: string, c: string, b: string) => `${a}${c === ' ' ? 'x' : ' '}${b}`);
  return lines.join('\n');
}

export interface EditResult {
  value: string;
  selStart: number;
  selEnd: number;
}

/** Wraps the selection in a marker (e.g. ** for bold). */
export function wrapSelection(value: string, start: number, end: number, marker: string): EditResult {
  const selected = value.slice(start, end);
  if (selected.startsWith(marker) && selected.endsWith(marker) && selected.length >= marker.length * 2) {
    const inner = selected.slice(marker.length, -marker.length);
    return { value: value.slice(0, start) + inner + value.slice(end), selStart: start, selEnd: start + inner.length };
  }
  const next = value.slice(0, start) + marker + selected + marker + value.slice(end);
  return { value: next, selStart: start + marker.length, selEnd: end + marker.length };
}

/** Adds or removes a line prefix (e.g. "- ") on every line touched by the selection. */
export function prefixLines(value: string, start: number, end: number, prefix: string): EditResult {
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  const lineEndIdx = value.indexOf('\n', end);
  const lineEnd = lineEndIdx === -1 ? value.length : lineEndIdx;
  const lines = value.slice(lineStart, lineEnd).split('\n');
  const allHave = lines.every((l) => l.startsWith(prefix));
  const changed = lines
    .map((l) => (allHave ? l.slice(prefix.length) : l.replace(/^(\s*([-*•]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+))?/, prefix)))
    .join('\n');
  const next = value.slice(0, lineStart) + changed + value.slice(lineEnd);
  return { value: next, selStart: lineStart, selEnd: lineStart + changed.length };
}
