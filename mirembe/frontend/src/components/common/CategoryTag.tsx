import { categoryInfo } from '@/constants/categories';
import { cn } from '@/lib/utils';
import type { SupportCategory } from '@/types/api';

export function CategoryTag({ category, short, className }: { category: SupportCategory; short?: boolean; className?: string }) {
  const c = categoryInfo(category);
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-sm whitespace-nowrap text-forest-900', className)}>
      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-forest-50 text-forest-600"><c.icon className="size-3.5" /></span>
      {short ? c.short : c.label}
    </span>
  );
}
