import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type RowData } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TableSkeleton } from '@/components/common/LoadingState';
import { ErrorState } from '@/components/common/ErrorState';
import { cn } from '@/lib/utils';
import { formatNumber } from '@/utils/format';
import type { PageMeta } from '@/types/api';

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** Classes for both header and cells, e.g. "hidden md:table-cell" or "text-right". */
    className?: string;
  }
}

interface DataTableProps<T> {
  columns: ColumnDef<T, unknown>[];
  data: T[] | undefined;
  isLoading: boolean;
  error?: unknown;
  onRetry?: () => void;
  /** Server-side pagination: pass the API's meta and a page setter. */
  meta?: PageMeta;
  onPageChange?: (page: number) => void;
  /** Makes rows navigate on click (the reference cell should also be a link for keyboard users). */
  rowHref?: (row: T) => string;
  empty: ReactNode;
  className?: string;
  getRowClassName?: (row: T) => string | undefined;
}

export function DataTable<T>({ columns, data, isLoading, error, onRetry, meta, onPageChange, rowHref, empty, className, getRowClassName }: DataTableProps<T>) {
  const navigate = useNavigate();
  const table = useReactTable({ data: data ?? [], columns, getCoreRowModel: getCoreRowModel(), manualPagination: true });

  return (
    <div className={cn('overflow-hidden rounded-2xl border border-cream-300 bg-white shadow-card', className)}>
      {isLoading ? (
        <TableSkeleton columns={Math.min(columns.length, 6)} />
      ) : error ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : !data || data.length === 0 ? (
        empty
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id} className="border-b border-cream-200 bg-cream-50/80">
                  {hg.headers.map((h) => (
                    <th key={h.id} scope="col" className={cn('px-4 py-3 text-[11.5px] font-semibold tracking-wide whitespace-nowrap text-ink-subtle uppercase first:pl-5 last:pr-5', h.column.columnDef.meta?.className)}>
                      {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-cream-200">
              {table.getRowModel().rows.map((row) => {
                const href = rowHref?.(row.original);
                return (
                  <tr
                    key={row.id}
                    onClick={href ? (e) => { if (!(e.target as HTMLElement).closest('a,button,input,[role=checkbox]')) navigate(href); } : undefined}
                    className={cn('transition-colors', href && 'cursor-pointer hover:bg-forest-50/50', getRowClassName?.(row.original))}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className={cn('px-4 py-3.5 align-middle first:pl-5 last:pr-5', cell.column.columnDef.meta?.className)}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {meta && onPageChange && !isLoading && !error && meta.total > 0 && <Pagination meta={meta} onPageChange={onPageChange} />}
    </div>
  );
}

export function Pagination({ meta, onPageChange }: { meta: PageMeta; onPageChange: (p: number) => void }) {
  const from = (meta.page - 1) * meta.pageSize + 1;
  const to = Math.min(meta.page * meta.pageSize, meta.total);
  return (
    <div className="flex items-center justify-between gap-3 border-t border-cream-200 px-5 py-3 text-sm">
      <p className="tabular text-ink-muted">
        <span className="font-medium text-forest-900">{formatNumber(from)}–{formatNumber(to)}</span> of {formatNumber(meta.total)}
      </p>
      <div className="flex items-center gap-1.5">
        <span className="tabular mr-2 hidden text-xs text-ink-subtle sm:inline">Page {meta.page} of {meta.totalPages}</span>
        <Button variant="outline" size="icon-sm" onClick={() => onPageChange(meta.page - 1)} disabled={meta.page <= 1} aria-label="Previous page"><ChevronLeft /></Button>
        <Button variant="outline" size="icon-sm" onClick={() => onPageChange(meta.page + 1)} disabled={meta.page >= meta.totalPages} aria-label="Next page"><ChevronRight /></Button>
      </div>
    </div>
  );
}
