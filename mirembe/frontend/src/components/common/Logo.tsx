import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

interface LogoProps {
  to?: string;
  /** Use on dark (purple or black) surfaces. */
  inverted?: boolean;
  withTagline?: boolean;
  className?: string;
}

export function LogoMark({ inverted = false, className }: { inverted?: boolean; className?: string }) {
  return (
    <img
      src="/images/mirembe-dove-mark.png"
      alt=""
      aria-hidden="true"
      width={192}
      height={192}
      className={cn('size-9 shrink-0 rounded-lg bg-white object-contain', inverted && 'ring-1 ring-white/30', className)}
    />
  );
}

export function Logo({ to = '/', inverted = false, withTagline = false, className }: LogoProps) {
  return (
    <Link to={to} className={cn('group inline-flex items-center gap-2.5 rounded-lg', className)} aria-label="Mirembe home">
      <LogoMark inverted={inverted} />
      <span className="flex flex-col leading-none">
        <span className={cn('notranslate text-lg font-bold tracking-tight', inverted ? 'text-white' : 'text-ink')}>Mirembe</span>
        {withTagline && (
          <span className={cn('mt-1 text-[10.5px] font-medium tracking-wide', inverted ? 'text-white/60' : 'text-ink-subtle')}>
            From Vulnerability to Possibility
          </span>
        )}
      </span>
    </Link>
  );
}
