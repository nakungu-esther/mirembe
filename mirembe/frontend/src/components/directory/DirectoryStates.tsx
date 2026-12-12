import { Link } from 'react-router-dom';
import { Construction, FileText, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export function DirectoryLoadingState({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3" aria-busy="true" aria-label="Loading organisations">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rounded-2xl border border-cream-300 bg-white p-6 shadow-card">
          <div className="flex gap-4"><Skeleton className="size-12 rounded-xl" /><div className="flex-1 space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-5 w-3/4" /><Skeleton className="h-3.5 w-32" /></div></div>
          <Skeleton className="mt-5 h-4 w-full" /><Skeleton className="mt-2 h-4 w-5/6" />
          <div className="mt-5 flex gap-1.5"><Skeleton className="h-6 w-20 rounded-lg" /><Skeleton className="h-6 w-24 rounded-lg" /><Skeleton className="h-6 w-16 rounded-lg" /></div>
          <div className="mt-6 flex justify-between border-t border-cream-200 pt-4"><Skeleton className="h-6 w-28 rounded-full" /><Skeleton className="h-9 w-36 rounded-lg" /></div>
        </div>
      ))}
    </div>
  );
}

/** No organisation matches. Offers to widen the search, and the report route as an alternative. */
export function EmptySearchState({ filtered, onClear }: { filtered: boolean; onClear?: () => void }) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-cream-400 bg-white/60 px-6 py-16 text-center">
      <span className="grid size-14 place-items-center rounded-2xl bg-white text-forest-500 shadow-raised ring-1 ring-cream-300"><SearchX className="size-6" /></span>
      <h3 className="mt-4 text-lg font-semibold text-forest-900">{filtered ? 'No organisations match your search' : 'No organisations are listed yet'}</h3>
      <p className="mt-2 max-w-md text-sm text-ink-muted">
        {filtered
          ? 'Try another district, a broader category, or fewer words. Organisations appear here only for the services they have registered.'
          : 'Organisations appear here once Mirembe has verified them.'}
        {' '}You can also report the need, and Mirembe will look for an organisation that can help.
      </p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        {filtered && onClear && <Button variant="outline" onClick={onClear}>Clear all filters</Button>}
        <Button asChild><Link to="/report"><FileText /> Report a need instead</Link></Button>
      </div>
    </div>
  );
}

/** The API this page needs is not available on the server yet. Shown instead of inventing results. */
export function DirectoryUnavailableState({ what = 'The organisation directory' }: { what?: string }) {
  return (
    <div role="status" className="flex flex-col items-center rounded-3xl border border-cream-300 bg-white px-6 py-16 text-center shadow-card">
      <span className="grid size-14 place-items-center rounded-2xl bg-ember-50 text-ember-600 ring-1 ring-ember-100"><Construction className="size-6" /></span>
      <h3 className="mt-4 text-lg font-semibold text-forest-900">{what} is not available yet</h3>
      <p className="mt-2 max-w-md text-sm text-ink-muted">
        The Mirembe server has not started publishing organisation listings. Nothing is shown here until it does, so you never see out-of-date or unverified information.
      </p>
      <p className="mt-2 max-w-md text-sm text-ink-muted">In the meantime, you can report a need and Mirembe will connect it to an organisation that can help.</p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        <Button asChild><Link to="/report"><FileText /> Report a need</Link></Button>
        <Button asChild variant="outline"><Link to="/">Back to home</Link></Button>
      </div>
    </div>
  );
}
