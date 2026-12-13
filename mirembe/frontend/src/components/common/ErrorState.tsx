import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ApiError, errorMessage } from '@/services/api';
import { cn } from '@/lib/utils';

interface ErrorStateProps {
  error: unknown;
  onRetry?: () => void;
  className?: string;
  title?: string;
  description?: string;
}

export function ErrorState({ error, onRetry, className, title, description }: ErrorStateProps) {
  const network = error instanceof ApiError && error.isNetwork;
  const Icon = network ? WifiOff : AlertTriangle;
  return (
    <div role="alert" className={cn('flex flex-col items-center gap-3 px-6 py-14 text-center', className)}>
      <div className="grid size-12 place-items-center rounded-xl bg-red-50 text-red-600 ring-1 ring-red-100">
        <Icon className="size-5" />
      </div>
      <h3 className="font-semibold text-ink">{title ?? (network ? 'You appear to be offline' : 'This could not be loaded')}</h3>
      <p className="max-w-sm text-sm text-ink-muted">{description ?? errorMessage(error)}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw /> Try again
        </Button>
      )}
    </div>
  );
}
