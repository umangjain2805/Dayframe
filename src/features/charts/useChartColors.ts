import { useStore } from '../../storage/store';
import { useResolvedTheme } from '../../hooks/useTheme';
import { chartColors } from '../../lib/theme';

export function useChartColors() {
  const accent = useStore('settings').accent;
  const theme = useResolvedTheme();
  const c = chartColors(theme, accent);
  return { ...c, high: theme.light ? '#dc2626' : '#f87171', med: theme.light ? '#b46e0a' : '#f0b450' };
}
