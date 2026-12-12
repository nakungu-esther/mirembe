import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useLanguage } from '@/i18n/LanguageProvider';
import { translateText } from '@/i18n/translate';
import { errorMessage } from '@/services/api';

interface Options<TData, TVars> {
  mutationFn: (vars: TVars) => Promise<TData>;
  /** Shown only after the API confirms success. */
  success?: string | ((data: TData, vars: TVars) => string);
  successDescription?: string | ((data: TData, vars: TVars) => string | undefined);
  /** Query keys to refetch afterwards so every view shows the new state. */
  invalidate?: QueryKey[];
  onSuccess?: (data: TData, vars: TVars) => void;
  /** Return true to handle the error yourself (e.g. map field errors) and skip the toast. */
  onError?: (err: unknown) => boolean | void;
}

/** A mutation that reports the API's real outcome: success toasts only after the server confirms. */
export function useActionMutation<TData, TVars = void>(o: Options<TData, TVars>) {
  const qc = useQueryClient();
  useLanguage();
  return useMutation({
    mutationFn: o.mutationFn,
    onSuccess: async (data, vars) => {
      await Promise.all((o.invalidate ?? []).map((queryKey) => qc.invalidateQueries({ queryKey })));
      if (o.success) {
        const title = typeof o.success === 'function' ? o.success(data, vars) : o.success;
        const description = typeof o.successDescription === 'function' ? o.successDescription(data, vars) : o.successDescription;
        toast.success(translateText(title), { description: description ? translateText(description) : undefined });
      }
      o.onSuccess?.(data, vars);
    },
    onError: (err) => {
      if (o.onError?.(err) === true) return;
      toast.error(translateText(errorMessage(err)));
    },
  });
}
