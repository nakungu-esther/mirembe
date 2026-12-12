import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

interface LogoProps {
  to?: string;
  /** Use on dark (purple or black) surfaces. */
  inverted?: boolean;
  withTagline?: boolean;
  className?: string;
}

/** The Mirembe mark: two arcs meeting, a hand reaching a hand, inside a seal. */
export function LogoMark({ inverted = false, className }: { inverted?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={cn('size-8 shrink-0', className)}>
      <rect width="40" height="40" rx="11" fill={inverted ? '#FFFFFF' : '#54258F'} />
      <path d="M10 26c0-8.5 6.5-12.5 10-4.5 3.5-8 10-4 10 4.5" fill="none" stroke={inverted ? '#54258F' : '#FFFFFF'} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="20" cy="12.5" r="2.4" fill={inverted ? '#9A72CC' : '#C2A5E2'} />
    </svg>
  );
}

export function Logo({ to = '/', inverted = false, withTagline = false, className }: LogoProps) {
  return (
    <Link to={to} className={cn('group inline-flex items-center gap-2.5 rounded-lg', className)} aria-label="Mirembe home">
      <LogoMark inverted={inverted} />
      <span className="flex flex-col leading-none">
        <span className={cn('text-lg font-bold tracking-tight', inverted ? 'text-white' : 'text-ink')}>Mirembe</span>
        {withTagline && (
          <span className={cn('mt-1 text-[10.5px] font-medium tracking-wide', inverted ? 'text-white/60' : 'text-ink-subtle')}>
            From Vulnerability to Possibility
          </span>
        )}
      </span>
    </Link>
  );
}
