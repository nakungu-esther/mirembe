import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

interface LogoProps {
  to?: string;
  /** Use on dark (forest/pine) surfaces. */
  inverted?: boolean;
  withTagline?: boolean;
  className?: string;
}

/** The Mirembe mark: two arcs meeting, a hand reaching a hand, inside a seal. */
export function LogoMark({ inverted = false, className }: { inverted?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={cn('size-9 shrink-0', className)}>
      <rect width="40" height="40" rx="12" fill={inverted ? '#F8F7F2' : '#145C43'} />
      <path d="M10 26c0-8.5 6.5-12.5 10-4.5 3.5-8 10-4 10 4.5" fill="none" stroke="#E99A45" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="20" cy="12.5" r="2.4" fill={inverted ? '#145C43' : '#F8F7F2'} />
    </svg>
  );
}

export function Logo({ to = '/', inverted = false, withTagline = false, className }: LogoProps) {
  return (
    <Link to={to} className={cn('group inline-flex items-center gap-2.5 rounded-lg', className)} aria-label="Mirembe home">
      <LogoMark inverted={inverted} />
      <span className="flex flex-col leading-none">
        <span className={cn('text-[19px] font-bold tracking-tight', inverted ? 'text-cream-100' : 'text-forest-800')}>Mirembe</span>
        {withTagline && (
          <span className={cn('mt-1 text-[10.5px] font-medium tracking-wide', inverted ? 'text-cream-100/60' : 'text-ink-subtle')}>
            From Vulnerability to Possibility
          </span>
        )}
      </span>
    </Link>
  );
}
