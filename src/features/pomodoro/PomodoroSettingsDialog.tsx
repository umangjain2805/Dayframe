import { useEffect, useState } from 'react';
import type { PomodoroSettings } from '../../types';
import { Modal } from '../../components/ui/Modal';
import { Field, Switch } from '../../components/ui/controls';
import { getState } from '../../storage/store';
import { normPomodoroSettings } from '../../lib/normalize';
import { savePomodoroSettings } from './actions';

const NUMBERS: { key: keyof PomodoroSettings; label: string; min: number; max: number }[] = [
  { key: 'focusMin', label: 'Focus (min)', min: 1, max: 180 },
  { key: 'shortBreakMin', label: 'Short break (min)', min: 1, max: 60 },
  { key: 'longBreakMin', label: 'Long break (min)', min: 1, max: 120 },
  { key: 'longBreakInterval', label: 'Long break every', min: 1, max: 12 },
];

export function PomodoroSettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [draft, setDraft] = useState<PomodoroSettings>(() => getState().settings.pomodoro);

  useEffect(() => {
    if (open) setDraft(getState().settings.pomodoro);
  }, [open]);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    savePomodoroSettings(normPomodoroSettings(draft));
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Timer settings"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="pomo-settings" className="btn-primary">
            Save
          </button>
        </>
      }
    >
      <form id="pomo-settings" onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          {NUMBERS.map((n) => (
            <Field key={n.key} label={n.label} hint={n.key === 'longBreakInterval' ? 'focus sessions' : undefined}>
              <input
                type="number"
                className="input"
                min={n.min}
                max={n.max}
                required
                value={draft[n.key] as number}
                onChange={(e) => setDraft({ ...draft, [n.key]: e.target.valueAsNumber || n.min })}
              />
            </Field>
          ))}
        </div>
        <div className="divide-y divide-line rounded-xl border border-line px-4">
          <Switch label="Auto-start breaks" checked={draft.autoStartBreaks} onChange={(v) => setDraft({ ...draft, autoStartBreaks: v })} />
          <Switch label="Auto-start focus after breaks" checked={draft.autoStartFocus} onChange={(v) => setDraft({ ...draft, autoStartFocus: v })} />
          <Switch
            label="Desktop notifications"
            description="Notify when a session ends, even if no tab is open"
            checked={draft.notifications}
            onChange={(v) => setDraft({ ...draft, notifications: v })}
          />
        </div>
        <p className="text-xs text-faint">Changes apply to the timer immediately when it isn’t running.</p>
      </form>
    </Modal>
  );
}
