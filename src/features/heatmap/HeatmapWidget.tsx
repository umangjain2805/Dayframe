import { useLayoutEffect, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { CategoryToggles, Heatmap } from './Heatmap';

export default function HeatmapWidget() {
  const ref = useRef<HTMLDivElement>(null);
  const [weeks, setWeeks] = useState(26);
  // Show as many weeks as fit the card.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWeeks(Math.max(8, Math.min(53, Math.floor((el.clientWidth - 30) / 15)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <WidgetCard
      title="Activity"
      titleId="w-heatmap"
      headerClassName="pt-4"
      right={
        <>
          <CategoryToggles />
          <a href="app.html#/achievements" className="icon-btn h-7 w-7" aria-label="Open activity and streaks" title="Activity & streaks">
            <Maximize2 size={14} />
          </a>
        </>
      }
    >
      <div ref={ref} className="min-h-0 flex-1 overflow-hidden px-6 pb-3 pt-3">
        <Heatmap weeks={weeks} />
      </div>
    </WidgetCard>
  );
}
