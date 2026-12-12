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
    <div className={cn('overflow-hidden rounded-xl border border-mist-300 bg-white shadow-card', className)}>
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
                <tr key={hg.id} className="border-b border-mist-300 bg-mist-100/70">
                  {hg.headers.map((h) => (
                    <th key={h.id} scope="col" className={cn('px-3 py-2.5 text-xs font-semibold whitespace-nowrap text-ink-muted first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5', h.column.columnDef.meta?.className)}>
                      {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-mist-200">
              {table.getRowModel().rows.map((row) => {
                const href = rowHref?.(row.original);
                return (
                  <tr
                    key={row.id}
                    onClick={href ? (e) => { if (!(e.target as HTMLElement).closest('a,button,input,[role=checkbox]')) navigate(href); } : undefined}
                    className={cn('transition-colors', href && 'cursor-pointer hover:bg-brand-50/60', getRowClassName?.(row.original))}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className={cn('px-3 py-3 align-middle first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5', cell.column.columnDef.meta?.className)}>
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
    <div className="flex items-center justify-between gap-3 border-t border-mist-200 px-4 py-2.5 text-sm sm:px-5">
      <p className="tabular text-ink-muted">
        <span className="font-medium text-ink">{formatNumber(from)}–{formatNumber(to)}</span> of {formatNumber(meta.total)}
      </p>
      <div className="flex items-center gap-1.5">
        <span className="tabular mr-2 hidden text-xs text-ink-subtle sm:inline">Page {meta.page} of {meta.totalPages}</span>
        <Button variant="outline" size="icon-sm" onClick={() => onPageChange(meta.page - 1)} disabled={meta.page <= 1} aria-label="Previous page"><ChevronLeft /></Button>
        <Button variant="outline" size="icon-sm" onClick={() => onPageChange(meta.page + 1)} disabled={meta.page >= meta.totalPages} aria-label="Next page"><ChevronRight /></Button>
      </div>
    </div>
  );
}
