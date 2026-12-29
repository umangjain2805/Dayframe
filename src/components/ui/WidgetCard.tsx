import type { ReactNode } from 'react';

interface WidgetCardProps {
  title: ReactNode;
  titleId: string;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  headerClassName?: string;
}

/** Common card shell used by every dashboard widget. */
export function WidgetCard({ title, titleId, right, children, className = '', headerClassName = '' }: WidgetCardProps) {
  return (
    <section aria-labelledby={titleId} className={`card h-full min-h-0 ${className}`}>
      <header className={`flex shrink-0 items-center justify-between gap-3 px-6 pt-5 ${headerClassName}`}>
        <h2 id={titleId} className="card-title truncate">
          {title}
        </h2>
        {right && <div className="flex shrink-0 items-center gap-1.5">{right}</div>}
      </header>
      {children}
    </section>
  );
}
