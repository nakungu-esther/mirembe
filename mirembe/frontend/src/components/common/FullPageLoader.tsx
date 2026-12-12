import { LogoMark } from './Logo';

export function FullPageLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="grid min-h-screen place-items-center bg-cream-100" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4">
        <LogoMark className="size-11 animate-pulse" />
        <p className="text-sm text-ink-muted">{label}…</p>
      </div>
    </div>
  );
}
