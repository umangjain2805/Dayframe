import { useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { effectiveBox } from '../../lib/strict';
import { unlockStatus, type UnlockStatus } from '../../lib/unlock';

/** Today's Task-to-Unlock status under the rules currently in force. */
export function useUnlockStatus(): UnlockStatus & { strict: boolean; sites: string[] } {
  const settings = useStore('settings');
  const tasks = useStore('tasks');
  const templates = useStore('templates');
  const habits = useStore('habits');
  const stats = useStore('stats');
  const { today } = useClock();
  const eff = effectiveBox(settings.unlock, today);
  return { ...unlockStatus(eff.value, tasks, stats, today, templates, habits), strict: eff.strict, sites: eff.value.sites };
}
