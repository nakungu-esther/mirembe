import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-dots px-6">
      <div className="max-w-md rounded-3xl border border-cream-300 bg-white/90 p-10 text-center shadow-raised backdrop-blur">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-forest-50 text-forest-600"><Compass className="size-6" /></div>
        <p className="eyebrow mt-6">Page not found</p>
        <h1 className="mt-2 text-2xl font-bold">We could not find that page</h1>
        <p className="mt-2 text-sm text-ink-muted">The link may be out of date, or the page may have moved.</p>
        <Button asChild className="mt-6"><Link to="/"><ArrowLeft /> Back to Mirembe</Link></Button>
      </div>
    </main>
  );
}
