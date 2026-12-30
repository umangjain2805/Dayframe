import { describe, expect, it } from 'vitest';
import { buildExport, parseImport } from '../src/lib/importExport';
import { defaultData } from '../src/lib/defaults';
import { normalizeKey } from '../src/lib/normalize';
import { getState, initStore, setKey } from '../src/storage/store';
import { memoryAdapter } from './helpers';

describe('normalization', () => {
  it('fills defaults for missing data and keeps the default name', () => {
    const s = normalizeKey('settings', undefined);
    expect(s.userName).toBe('Umang');
    expect(normalizeKey('links', undefined).map((l) => l.title)).toEqual(['GitHub', 'LinkedIn', 'LeetCode', 'YouTube', 'Calendar', 'Gmail']);
    expect(normalizeKey('habits', undefined).map((h) => h.name)).toEqual(['Coding', 'Reading', 'Exercise']);
  });

  it('drops invalid items and clamps values', () => {
    const tasks = normalizeKey('tasks', [
      { id: 'a', title: 'ok', dueDate: '2026-12-29', priority: 'urgent', dueTime: '25:00' },
      { id: 'b', title: '', dueDate: '2026-12-29' },
      { id: 'a', title: 'dupe', dueDate: '2026-12-29' },
      'garbage',
    ]);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ priority: 'medium', dueTime: null });
    const settings = normalizeKey('settings', { accent: 'red', pomodoro: { focusMin: 999 }, theme: 'neon' });
    expect(settings.accent).toBe('#74deb0');
    expect(settings.pomodoro.focusMin).toBe(180);
    expect(settings.theme).toBe('dark');
    expect(normalizeKey('bgImage', 'javascript:alert(1)')).toBeNull();
    expect(normalizeKey('links', [{ id: 'x', title: 'Bad', url: 'javascript:alert(1)' }])).toEqual([]);
  });

  it('recovers a running timer with no end time as idle', () => {
    const p = normalizeKey('pomodoro', { status: 'running', endsAt: null, durationMs: 1500000, remainingMs: 1500000 });
    expect(p.status).toBe('idle');
  });
});

describe('import / export', () => {
  it('round-trips data and excludes the device-local timer', () => {
    const data = defaultData();
    data.tasks = [{ id: 't', title: 'Task', priority: 'high', dueDate: '2026-12-29', dueTime: '22:00', completed: false, completedAt: null, order: 0, createdAt: 1, templateId: null, carriedFrom: null, carryDismissed: false, mandatory: true, link: null }];
    data.settings.userName = 'Someone';
    const file = buildExport(data, new Date('2026-12-29T00:00:00Z'));
    expect(file.data).not.toHaveProperty('pomodoro');
    const res = parseImport(JSON.stringify(file));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.tasks).toEqual(data.tasks);
      expect(res.data.settings?.userName).toBe('Someone');
      expect(res.data.pomodoro?.status).toBe('idle');
      expect(res.summary).toContain('1 tasks');
    }
  });

  it('rejects invalid files with helpful errors', () => {
    expect(parseImport('{nope')).toEqual({ ok: false, error: 'This file is not valid JSON.' });
    expect(parseImport('{"app":"other","data":{}}').ok).toBe(false);
    expect(parseImport('{"app":"dayframe","schemaVersion":99,"data":{}}')).toMatchObject({ ok: false });
  });
});

describe('store sync', () => {
  it('persists first-run defaults, applies external changes and ignores its own echoes', async () => {
    const adapter = memoryAdapter({});
    await initStore(adapter);
    expect(adapter.data.settings).toBeDefined();
    expect(adapter.data.schemaVersion).toBe(2);

    // Local write: in-memory state updates immediately and the echo is ignored.
    setKey('settings', (s) => ({ ...s, userName: 'A' }));
    await Promise.resolve();
    expect(getState().settings.userName).toBe('A');
    expect((adapter.data.settings as { userName: string }).userName).toBe('A');

    // Change from another tab: arrives via the adapter and is applied (normalized).
    await adapter.set({ links: [{ id: 'x', title: 'X', url: 'x.com' }] });
    // memoryAdapter.set emits the change; it wasn't written by the store, so it applies.
    expect(getState().links).toEqual([{ id: 'x', title: 'X', url: 'https://x.com/' }]);
  });
});
