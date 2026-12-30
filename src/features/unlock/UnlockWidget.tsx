import { Settings2 } from 'lucide-react';
import { WidgetCard } from '../../components/ui/WidgetCard';
import { UnlockBadge, UnlockRequirements } from './UnlockStatusView';
import { useUnlockStatus } from './useUnlockStatus';

export default function UnlockWidget() {
  const status = useUnlockStatus();
  return (
    <WidgetCard
      title="Task-to-Unlock"
      titleId="w-unlock"
      headerClassName="pt-4"
      right={
        <>
          <UnlockBadge status={status} />
          <a href="app.html#/unlock" className="icon-btn h-7 w-7" aria-label="Task-to-Unlock settings" title="Settings">
            <Settings2 size={14} />
          </a>
        </>
      }
    >
      <div className="scroll-area flex-1 px-6 pb-4 pt-3">
        {status.active ? (
          <>
            <p className="mb-3 truncate text-xs text-faint" title={status.sites.join(', ')}>
              {status.unlocked ? 'Unlocked today: ' : 'Locked until done: '}
              {status.sites.slice(0, 4).join(', ')}
              {status.sites.length > 4 ? ` +${status.sites.length - 4}` : ''}
            </p>
            <UnlockRequirements status={status} compact />
          </>
        ) : (
          <p className="text-sm text-muted">
            Lock entertainment sites until your mandatory tasks are done.{' '}
            <a className="text-accent-ink hover:underline" href="app.html#/unlock">
              Set it up
            </a>
          </p>
        )}
      </div>
    </WidgetCard>
  );
}
