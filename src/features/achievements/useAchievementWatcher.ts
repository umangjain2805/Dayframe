import { useEffect, useMemo } from 'react';
import { getState, setKey, useStore } from '../../storage/store';
import { celebrate } from '../../storage/ui';
import { useClock } from '../../hooks/useToday';
import { ACH_INIT, ACHIEVEMENTS, buildContext, reachedAchievements } from '../../lib/streaks';

/**
 * Records newly reached achievements and celebrates at most one at a time, subtly.
 * The first scan after install/upgrade only records history (no burst of popups).
 */
export function useAchievementWatcher() {
  const enabled = useStore('settings').modules.achievements;
  const stats = useStore('stats');
  const dsa = useStore('dsa');
  const projects = useStore('projects');
  const learning = useStore('learning');
  const habits = useStore('habits');
  const internships = useStore('internships');
  const { today } = useClock();
  const reached = useMemo(
    () => (enabled ? reachedAchievements(buildContext({ stats, dsa, projects, learning, habits, internships }, today)) : []),
    [enabled, stats, dsa, projects, learning, habits, internships, today],
  );

  useEffect(() => {
    if (!enabled) return;
    const unlocked = getState().achievements.unlocked;
    const fresh = reached.filter((id) => !(id in unlocked));
    const first = !(ACH_INIT in unlocked);
    if (!fresh.length && !first) return;
    const now = Date.now();
    setKey('achievements', (a) => ({ unlocked: { ...a.unlocked, ...Object.fromEntries(fresh.map((id) => [id, now])), [ACH_INIT]: a.unlocked[ACH_INIT] ?? now } }));
    if (!first && fresh.length) {
      const a = ACHIEVEMENTS.find((x) => x.id === fresh[fresh.length - 1]);
      if (a) celebrate({ id: a.id, title: a.title, description: fresh.length > 1 ? `${a.description} (+${fresh.length - 1} more)` : a.description });
    }
  }, [reached, enabled]);
}
