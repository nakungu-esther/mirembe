import type { ReactNode } from 'react';
import { useLanguage } from '@/i18n/LanguageProvider';
import { translateText } from '@/i18n/translate';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/** Page title, one-line explanation of what the page is for, and the page's main actions. */
export function PageHeader({ title, description, eyebrow, actions, className }: PageHeaderProps) {
  useLanguage();
  const heading = typeof title === 'string' ? translateText(title) : title;
  const detail = typeof description === 'string' ? translateText(description) : description;
  const kicker = typeof eyebrow === 'string' ? translateText(eyebrow) : eyebrow;
  return (
    <header className={cn('mb-7 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        {kicker && <p className="eyebrow mb-1.5">{kicker}</p>}
        <h1 className="text-[1.65rem] leading-tight font-bold tracking-tight text-ink sm:text-[1.85rem]">{heading}</h1>
        {detail && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">{detail}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
