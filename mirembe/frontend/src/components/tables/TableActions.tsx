import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Eye, MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

/** A row menu for the actions that are available on that record. */
export function TableActions({ view, label = 'Actions', children }: {
  view: string | (() => void);
  label?: string;
  children?: ReactNode;
}) {
  return (
    <div className="inline-flex" onClick={(event) => event.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="whitespace-nowrap text-brand-700" aria-label={label}>
            <MoreHorizontal aria-hidden="true" /><span className="hidden sm:inline">Actions</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44 rounded-lg">
          {typeof view === 'string'
            ? <DropdownMenuItem asChild><Link to={view}><Eye /> View</Link></DropdownMenuItem>
            : <DropdownMenuItem onSelect={view}><Eye /> View</DropdownMenuItem>}
          {children}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
