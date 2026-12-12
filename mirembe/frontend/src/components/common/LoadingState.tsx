import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/** Skeletons that match the shape of what is loading, so the layout does not jump. */
export function StatGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex gap-3 rounded-xl border border-mist-300 bg-white p-4 shadow-card">
          <Skeleton className="size-9 rounded-lg" />
          <div className="flex-1"><Skeleton className="h-3.5 w-28" /><Skeleton className="mt-2 h-6 w-14" /></div>
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className="divide-y divide-mist-200" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-center gap-4 px-5 py-3.5">
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} className={cn('h-4', c === 0 ? 'w-28' : c === columns - 1 ? 'ml-auto w-16' : 'w-full max-w-40')} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div>
        <Skeleton className="h-7 w-56" />
        <Skeleton className="mt-3 h-4 w-96 max-w-full" />
      </div>
      <StatGridSkeleton />
      <div className="rounded-xl border border-mist-300 bg-white shadow-card"><TableSkeleton /></div>
    </div>
  );
}
