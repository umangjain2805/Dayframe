/** Ephemeral (non-persisted) UI state shared across widgets: open dialogs, arrange mode. */
import { useSyncExternalStore } from 'react';

export interface UIState {
  editTaskId: string | null;
  /** 'new' or an event id; `newEventDate` pre-fills the date for new events. */
  editEventId: string | null;
  settingsOpen: boolean;
  settingsSection: string | null;
  analyticsOpen: boolean;
  habitId: string | 'new' | null;
  arrangeMode: boolean;
  toast: { id: number; message: string; tone: 'info' | 'error' } | null;
}

let ui: UIState = {
  editTaskId: null,
  editEventId: null,
  settingsOpen: false,
  settingsSection: null,
  analyticsOpen: false,
  habitId: null,
  arrangeMode: false,
  toast: null,
};
const listeners = new Set<() => void>();

export function setUI(patch: Partial<UIState>) {
  ui = { ...ui, ...patch };
  listeners.forEach((l) => l());
}

export function getUI(): UIState {
  return ui;
}

let toastTimer: number | undefined;
export function toast(message: string, tone: 'info' | 'error' = 'info') {
  setUI({ toast: { id: Date.now(), message, tone } });
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => setUI({ toast: null }), 3500);
}

export function useUI<T>(select: (s: UIState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => select(ui),
  );
}
