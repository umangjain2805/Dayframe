/** Strict-mode aware updates for Task-to-Unlock, site limits and temporary allowances. */
import type { DateKey, SiteLimitRules, StrictBox, UnlockRules } from '../../types';
import { getState, setKey } from '../../storage/store';
import { toast } from '../../storage/ui';
import { changeBox, effectiveBox, type Effective } from '../../lib/strict';
import { tightenLimits, tightenUnlock } from '../../lib/unlock';
import { toDateKey } from '../../lib/date';

const today = () => toDateKey(new Date());

export function changeUnlock(desired: Partial<Effective<UnlockRules>>) {
  let deferred = false;
  setKey('settings', (s) => {
    const r = changeBox(s.unlock, desired, today(), tightenUnlock);
    deferred = r.deferred;
    return { ...s, unlock: r.box };
  });
  if (deferred) toast('Strict mode: changes that loosen Task-to-Unlock take effect tomorrow.');
}

export function changeLimits(desired: Partial<Effective<SiteLimitRules>>) {
  let deferred = false;
  setKey('settings', (s) => {
    const r = changeBox(s.limits, desired, today(), tightenLimits);
    deferred = r.deferred;
    return { ...s, limits: r.box };
  });
  if (deferred) toast('Strict mode: raising or removing limits takes effect tomorrow.');
}

/** The value the user will have once pending changes apply (what the editor should show). */
export function desiredValue<T>(box: StrictBox<T>, day: DateKey): T {
  return box.pending && box.pending.effectiveDate > day ? box.pending.value : effectiveBox(box, day).value;
}

/** Temporarily lifts non-strict blocks for one domain. */
export function allowFor(domain: string, minutes: number) {
  const until = Date.now() + minutes * 60_000;
  setKey('allowances', (list) => [...list.filter((a) => a.domain !== domain && a.until > Date.now()), { domain, until }]);
}

export function syncEnforcement() {
  if (typeof chrome !== 'undefined' && chrome.runtime?.id) void chrome.runtime.sendMessage({ type: 'enforce:sync' }).catch(() => undefined);
}

export function currentSettings() {
  return getState().settings;
}
