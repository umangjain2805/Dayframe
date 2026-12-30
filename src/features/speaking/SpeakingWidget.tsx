import { Flame, Maximize2, Mic } from 'lucide-react';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { useStore } from '../../storage/store';
import { useClock } from '../../hooks/useToday';
import { newestFirst, overallScore, speakingStreak } from '../../lib/speaking';

export default function SpeakingWidget() {
  const speaking = useStore('speaking');
  const { today } = useClock();
  const streak = speakingStreak(speaking, today);
  const last = newestFirst(speaking.sessions)[0];
  const lastScore = last ? overallScore(last.scores) : null;
  return (
    <WidgetCard
      title="Speak & Reflect"
      titleId="w-speaking"
      headerClassName="pt-4"
      right={
        <a href="app.html#/speak" className="icon-btn h-7 w-7" aria-label="Open Speak & Reflect" title="Speak & Reflect">
          <Maximize2 size={14} />
        </a>
      }
    >
      <div className="scroll-area flex-1 px-6 pb-4 pt-2">
        <p className="flex items-center gap-2 text-sm">
          <Flame size={16} className={streak.current ? 'text-accent-ink' : 'text-faint'} />
          <b className="tabular-nums">{streak.current}</b>
          <span className="text-muted">{streak.current === 1 ? 'day streak' : 'day streak'}</span>
        </p>
        <p className="mt-1 text-xs text-muted">{streak.practicedToday ? 'You practised today. Nice work.' : 'No speaking practice yet today.'}</p>
        {last && (
          <p className="mt-3 truncate text-xs text-faint">
            Last: {last.topic}
            {lastScore !== null && ` · ${lastScore.toFixed(1)}/5`}
          </p>
        )}
        <a href="app.html#/speak" className="btn-primary mt-3 h-9 text-sm">
          <Mic size={14} /> {streak.practicedToday ? 'Practise again' : 'Practise now'}
        </a>
      </div>
    </WidgetCard>
  );
}
