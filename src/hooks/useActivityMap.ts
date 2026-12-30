import { useMemo } from 'react';
import { useStore } from '../storage/store';
import { activityByDate } from '../lib/activity';

/** Recorded activity per day across tasks, focus, coding and habits (memoized). */
export function useActivityMap() {
  const stats = useStore('stats');
  const dsa = useStore('dsa');
  const projects = useStore('projects');
  const learning = useStore('learning');
  const habits = useStore('habits');
  return useMemo(() => activityByDate({ stats, dsa, projects, learning, habits }), [stats, dsa, projects, learning, habits]);
}
