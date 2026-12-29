import type { Priority } from '../../types';

const STYLES: Record<Priority, string> = {
  high: 'bg-high/15 text-high',
  medium: 'bg-med/15 text-med',
  low: 'bg-low/15 text-low',
};

const LABEL: Record<Priority, string> = { high: 'High', medium: 'Medium', low: 'Low' };

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`inline-flex h-[30px] min-w-[60px] items-center justify-center rounded-full px-3 text-[0.82rem] font-medium ${STYLES[priority]}`}>
      {LABEL[priority]}
    </span>
  );
}
