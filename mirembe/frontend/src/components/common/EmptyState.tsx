import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Inbox } from 'lucide-react';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}

export function EmptyState({ title, description, icon: Icon = Inbox, action, className, compact }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center text-center', compact ? 'gap-2 px-6 py-10' : 'gap-3 px-6 py-16', className)}>
      <div className="relative mb-1">
        <div aria-hidden className="bg-dots absolute -inset-5 rounded-full opacity-70 [mask-image:radial-gradient(closest-side,black,transparent)]" />
        <div className="relative grid size-14 place-items-center rounded-2xl bg-white text-forest-500 shadow-raised ring-1 ring-cream-300">
          <Icon className="size-6" strokeWidth={1.75} />
        </div>
      </div>
      <h3 className="text-base font-semibold text-forest-900">{title}</h3>
      {description && <p className="max-w-sm text-sm text-ink-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
