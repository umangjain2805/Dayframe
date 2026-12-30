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
  /** Dashboard edit-layout mode. */
  arrangeMode: boolean;
  zenMode: boolean;
  toast: { id: number; message: string; tone: 'info' | 'error' } | null;
  /** A milestone being celebrated (subtle, auto-dismissed). */
  celebration: { id: string; title: string; description: string } | null;
}

let ui: UIState = {
  editTaskId: null,
  editEventId: null,
  settingsOpen: false,
  settingsSection: null,
  analyticsOpen: false,
  habitId: null,
  arrangeMode: false,
  zenMode: false,
  toast: null,
  celebration: null,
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

let celebrateTimer: number | undefined;
export function celebrate(c: NonNullable<UIState['celebration']>) {
  setUI({ celebration: c });
  window.clearTimeout(celebrateTimer);
  celebrateTimer = window.setTimeout(() => setUI({ celebration: null }), 6000);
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
