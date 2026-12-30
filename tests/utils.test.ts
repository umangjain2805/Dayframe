import { describe, expect, it } from 'vitest';
import type { Stats } from '../src/types';
import { normalizeLinkUrl, resolveQuery, toUrl } from '../src/lib/search';
import { parseInline, parseMarkdown, prefixLines, toggleTodoLine, wrapSelection } from '../src/lib/markdown';
import { ALL_WIDGETS, DEFAULT_LAYOUT, findWidget, moveWidget, moveWidgetTo, normalizeLayout, nudgeWidget } from '../src/lib/layout';
import { formatMinutes, niceMax, weekSeries } from '../src/lib/analytics';
import { accentVars, hexToRgb } from '../src/lib/color';

describe('search', () => {
  it('detects URLs and navigates directly', () => {
    expect(toUrl('github.com')).toBe('https://github.com');
    expect(toUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(toUrl('localhost:5173')).toBe('http://localhost:5173');
    expect(toUrl('192.168.1.1/admin')).toBe('http://192.168.1.1/admin');
    expect(toUrl('docs.google.com/document/d/1')).toBe('https://docs.google.com/document/d/1');
  });

  it('treats everything else as a search', () => {
    expect(toUrl('react hooks')).toBeNull();
    expect(toUrl('node.js')).toBe('https://node.js'); // plausible domain
    expect(toUrl('hello')).toBeNull();
    expect(resolveQuery('react hooks', 'google', '')).toBe('https://www.google.com/search?q=react%20hooks');
    expect(resolveQuery('a&b', 'duckduckgo', '')).toBe('https://duckduckgo.com/?q=a%26b');
    expect(resolveQuery('x', 'custom', 'https://s.example/?q=%s')).toBe('https://s.example/?q=x');
    expect(resolveQuery('x', 'custom', 'not a template')).toBe('https://www.google.com/search?q=x');
    expect(resolveQuery('   ', 'google', '')).toBeNull();
  });

  it('normalizes and validates link URLs', () => {
    expect(normalizeLinkUrl('leetcode.com')).toBe('https://leetcode.com/');
    expect(normalizeLinkUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeLinkUrl('ftp://x.com')).toBeNull();
    expect(normalizeLinkUrl('nodot')).toBeNull();
  });
});

describe('markdown', () => {
  it('parses blocks', () => {
    const blocks = parseMarkdown('# Title\n- item\n- [x] done\n- [ ] todo\n1. first\n\nplain');
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'bullet', 'todo', 'todo', 'numbered', 'blank', 'paragraph']);
    expect(blocks[2]).toMatchObject({ checked: true });
  });

  it('parses inline formatting without HTML', () => {
    expect(parseInline('a **b** *c* `d` ~~e~~ https://x.io')).toEqual([
      { type: 'text', text: 'a ' },
      { type: 'bold', text: 'b' },
      { type: 'text', text: ' ' },
      { type: 'italic', text: 'c' },
      { type: 'text', text: ' ' },
      { type: 'code', text: 'd' },
      { type: 'text', text: ' ' },
      { type: 'strike', text: 'e' },
      { type: 'text', text: ' ' },
      { type: 'link', text: 'https://x.io', href: 'https://x.io' },
    ]);
    expect(parseInline('<img onerror=x>')).toEqual([{ type: 'text', text: '<img onerror=x>' }]);
  });

  it('toggles todo lines', () => {
    expect(toggleTodoLine('- [ ] a\n- [x] b', 0)).toBe('- [x] a\n- [x] b');
    expect(toggleTodoLine('- [ ] a\n- [x] b', 1)).toBe('- [ ] a\n- [ ] b');
  });

  it('wraps and unwraps selections, prefixes lines', () => {
    expect(wrapSelection('hello world', 6, 11, '**')).toEqual({ value: 'hello **world**', selStart: 8, selEnd: 13 });
    expect(wrapSelection('hello **world**', 6, 15, '**').value).toBe('hello world');
    expect(prefixLines('a\nb', 0, 3, '- ').value).toBe('- a\n- b');
    expect(prefixLines('- a\n- b', 0, 7, '- ').value).toBe('a\nb');
    expect(prefixLines('- a', 0, 3, '- [ ] ').value).toBe('- [ ] a');
  });
});

describe('layout', () => {
  it('normalizes broken layouts and restores missing widgets', () => {
    expect(normalizeLayout(null)).toEqual(DEFAULT_LAYOUT);
    const l = normalizeLayout([[['tasks', 'tasks', 'bogus'], [], []], [[], []]]);
    const all = l.flat(2);
    expect(all.filter((w) => w === 'tasks')).toHaveLength(1);
    expect(new Set(all).size).toBe(ALL_WIDGETS.length);
    expect(all).not.toContain('bogus');
  });

  it('moves widgets between columns and onto other widgets', () => {
    const moved = moveWidget(DEFAULT_LAYOUT, 'notes', 0, 0);
    expect(moved[0][0]).toEqual(['tasks', 'notes']);
    expect(moved[0][2]).toEqual(['agenda']);
    const swapped = moveWidgetTo(DEFAULT_LAYOUT, 'links', 'pomodoro');
    expect(swapped[0][1]).toEqual(['links', 'pomodoro', 'habits']);
    const down = moveWidgetTo(DEFAULT_LAYOUT, 'pomodoro', 'habits');
    expect(down[0][1]).toEqual(['habits', 'pomodoro']);
  });

  it('nudges with the keyboard', () => {
    expect(nudgeWidget(DEFAULT_LAYOUT, 'habits', 'up')[0][1]).toEqual(['habits', 'pomodoro']);
    expect(nudgeWidget(DEFAULT_LAYOUT, 'pomodoro', 'up')).toBe(DEFAULT_LAYOUT);
    expect(findWidget(nudgeWidget(DEFAULT_LAYOUT, 'agenda', 'right'), 'agenda')).toEqual({ row: 1, col: 0, index: 1 });
  });
});

describe('analytics', () => {
  it('builds a Monday–Sunday series from real activity', () => {
    const stats: Stats = {
      taskCompletions: { '2026-12-28': ['a', 'b'], '2026-12-29': ['c'], '2026-12-20': ['old'] },
      focusSessions: [
        { id: '1', completedAt: new Date(2026, 11, 29, 10).getTime(), minutes: 25 },
        { id: '2', completedAt: new Date(2026, 11, 29, 11).getTime(), minutes: 25 },
      ],
    };
    const week = weekSeries(stats, '2026-12-29');
    expect(week.map((p) => p.tasks)).toEqual([2, 1, 0, 0, 0, 0, 0]);
    expect(week[1]).toMatchObject({ label: 'Tue', focus: 50, sessions: 2 });
  });

  it('formats and scales', () => {
    expect(formatMinutes(45)).toBe('45m');
    expect(formatMinutes(125)).toBe('2h 5m');
    expect(niceMax([3, 5])).toBe(8);
    expect(niceMax([13])).toBe(16);
  });
});

describe('colors', () => {
  it('derives accent variables with readable foregrounds', () => {
    expect(hexToRgb('#74deb0')).toEqual([116, 222, 176]);
    expect(accentVars('#74deb0', false)['--accent-fg']).toBe('10 22 16');
    expect(accentVars('#1d4ed8', false)['--accent-fg']).toBe('255 255 255');
    // Light theme darkens the text accent for contrast.
    expect(accentVars('#74deb0', true)['--accent-ink']).not.toBe('116 222 176');
  });
});
