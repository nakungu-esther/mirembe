import { Link, useLocation } from 'react-router-dom';
import { Hammer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LogoMark } from '@/components/common/Logo';

/** Placeholder for routes whose screens arrive in a later build phase. */
export function PhaseStub({ title, phase }: { title: string; phase: number }) {
  const { pathname } = useLocation();
  return (
    <main className="grid min-h-[70vh] place-items-center px-6 py-20">
      <div className="max-w-md text-center">
        <LogoMark className="mx-auto mb-6 size-12" />
        <p className="eyebrow">Build phase {phase}</p>
        <h1 className="mt-2 text-2xl font-bold">{title}</h1>
        <p className="mt-3 text-sm text-ink-muted">
          <code className="rounded bg-cream-200 px-1.5 py-0.5 text-xs">{pathname}</code> is routed. Its screen is built in phase {phase}.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button asChild variant="outline"><Link to="/">Home</Link></Button>
          <Button asChild variant="secondary"><Link to="/design-system"><Hammer /> Design system</Link></Button>
        </div>
      </div>
    </main>
  );
}
