import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * Keeps a list page's page, search and filters in the URL, so they survive refreshes and the back
 * button, and links can be shared. Changing any filter resets to page 1.
 */
export function useListState<F extends string>(filterKeys: readonly F[] = [], defaults: { pageSize?: number } = {}) {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const search = params.get('q') ?? '';
  const filterValues = filterKeys.map((k) => params.get(k) ?? '').join('|');
  const filters = useMemo(
    () => Object.fromEntries(filterKeys.map((k) => [k, params.get(k) ?? ''])) as Record<F, string>,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filterValues],
  );

  const update = useCallback(
    (changes: Record<string, string | number | undefined>) => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (v === undefined || v === '' || (k === 'page' && v === 1)) next.delete(k);
          else next.set(k, String(v));
        }
        if (!('page' in changes)) next.delete('page');
        return next;
      }, { replace: true });
    },
    [setParams],
  );

  return {
    page,
    pageSize: defaults.pageSize ?? 15,
    search,
    filters,
    setPage: (p: number) => update({ page: p }),
    setSearch: (q: string) => update({ q }),
    setFilter: (key: F, value: string) => update({ [key]: value }),
    clear: () => update(Object.fromEntries([['q', undefined], ...filterKeys.map((k) => [k, undefined])])),
    hasFilters: search !== '' || filterKeys.some((k) => params.get(k)),
  };
}
