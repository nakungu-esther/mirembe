import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '@/components/common/Logo';
import { NetworkMotif } from '@/components/illustrations/Illustrations';
import { cn } from '@/lib/utils';

/** Split layout for sign-in and registration: the form on cream, a brand panel on deep green. */
export function AuthShell({ title, subtitle, children, aside, wide }: { title: string; subtitle: ReactNode; children: ReactNode; aside: ReactNode; wide?: boolean }) {
  return (
    <div className={cn('grid min-h-screen bg-cream-100', wide ? 'xl:grid-cols-[minmax(0,1fr)_26rem] 2xl:grid-cols-[minmax(0,1fr)_30rem]' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] xl:grid-cols-[minmax(0,1fr)_34rem]')}>
      <div className="flex flex-col px-5 py-8 sm:px-10">
        <div className="flex items-center justify-between">
          <Logo withTagline />
          <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-forest-800"><ArrowLeft className="size-4" /> Back to site</Link>
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className={cn('w-full animate-fade-up', wide ? 'max-w-[46rem]' : 'max-w-[28rem]')}>
            <h1 className="text-[28px] font-bold tracking-tight text-forest-900">{title}</h1>
            <div className="mt-2 text-ink-muted">{subtitle}</div>
            <div className="mt-8">{children}</div>
          </div>
        </div>
      </div>
      <aside className={cn('relative hidden overflow-hidden bg-forest-800', wide ? 'xl:block' : 'lg:block')}>
        <div aria-hidden className="absolute -top-32 -right-32 size-[30rem] rounded-full bg-forest-600/50 blur-3xl" />
        <div aria-hidden className="absolute -bottom-40 -left-20 size-[26rem] rounded-full bg-ember-500/15 blur-3xl" />
        <div className="relative flex h-full flex-col justify-between p-12 text-cream-100">
          <NetworkMotif className="w-full max-w-sm" />
          {aside}
        </div>
      </aside>
    </div>
  );
}
