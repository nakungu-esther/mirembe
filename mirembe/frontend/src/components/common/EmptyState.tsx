import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Inbox } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageProvider';
import { translateText } from '@/i18n/translate';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
  compact?: boolean;
}

/** Says what would appear here and, where there is one, what to do next. */
export function EmptyState({ title, description, icon: Icon = Inbox, action, className, compact }: EmptyStateProps) {
  useLanguage();
  return (
    <div className={cn('flex flex-col items-center text-center', compact ? 'gap-1.5 px-5 py-7' : 'gap-2 px-6 py-12', className)}>
      <span className={cn('mb-1 grid place-items-center rounded-2xl bg-brand-50 text-brand-700 ring-1 ring-brand-100', compact ? 'size-10' : 'size-12')}>
        <Icon className={compact ? 'size-5' : 'size-6'} strokeWidth={1.75} />
      </span>
      <h3 className="text-sm font-semibold text-ink">{translateText(title)}</h3>
      {description && <p className="max-w-sm text-[13px] leading-relaxed text-ink-muted">{typeof description === 'string' ? translateText(description) : description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
