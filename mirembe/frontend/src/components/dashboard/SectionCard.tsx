import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface SectionCardProps {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Remove body padding, e.g. for tables and lists that run edge to edge. */
  flush?: boolean;
}

export function SectionCard({ title, description, action, children, className, bodyClassName, flush }: SectionCardProps) {
  return (
    <section className={cn('overflow-hidden rounded-2xl border border-cream-300 bg-white shadow-card', className)}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-4 border-b border-cream-200 px-5 py-4 sm:px-6">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold text-forest-900">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-ink-muted">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className={cn(!flush && 'px-5 py-5 sm:px-6', bodyClassName)}>{children}</div>
    </section>
  );
}
