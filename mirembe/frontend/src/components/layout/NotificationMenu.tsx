import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCurrentUser } from '@/hooks/useAuth';
import { ROLE_BASE } from '@/constants/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, CheckCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { notificationService } from '@/services/notificationService';
import { errorMessage } from '@/services/api';
import { formatRelative } from '@/utils/format';
import { cn } from '@/lib/utils';
import type { Notification } from '@/types/api';

export const notificationKeys = { all: ['notifications'] as const };

/** Live notifications from the API, polled every 30 seconds while the app is open. */
export function NotificationMenu() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const user = useCurrentUser();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: notificationKeys.all,
    queryFn: () => notificationService.list({ pageSize: 12 }),
    refetchInterval: 30_000,
  });
  const unread = query.data?.meta.unread ?? 0;

  const markAll = useMutation({
    mutationFn: notificationService.markAllRead,
    onSuccess: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
    onError: (e) => toast.error(errorMessage(e)),
  });

  async function openItem(n: Notification) {
    setOpen(false);
    if (!n.readAt) {
      try {
        await notificationService.markRead(n.id);
        void qc.invalidateQueries({ queryKey: notificationKeys.all });
      } catch (e) {
        toast.error(errorMessage(e));
      }
    }
    if (n.link) navigate(n.link);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Bell className="size-[18px]" />
          {unread > 0 && (
            <span className="tabular absolute -top-0.5 -right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-ember-400 px-1 text-[10px] font-bold text-forest-950 ring-2 ring-cream-100">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-1.5rem))] rounded-2xl p-0 shadow-overlay">
        <div className="flex items-center justify-between border-b border-cream-200 px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-forest-900">Notifications</p>
            <p className="text-xs text-ink-subtle">{unread ? `${unread} unread` : 'You are all caught up'}</p>
          </div>
          <Button variant="ghost" size="xs" onClick={() => markAll.mutate()} disabled={!unread || markAll.isPending}>
            {markAll.isPending ? <Loader2 className="animate-spin" /> : <CheckCheck />} Mark all read
          </Button>
        </div>
        <div className="max-h-[26rem] overflow-y-auto">
          {query.isLoading && <p className="px-4 py-10 text-center text-sm text-ink-muted">Loading notifications…</p>}
          {query.isError && <p className="px-4 py-10 text-center text-sm text-red-700">{errorMessage(query.error)}</p>}
          {query.data && query.data.data.length === 0 && (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <BellOff className="size-6 text-ink-subtle" />
              <p className="text-sm font-medium text-forest-900">No notifications yet</p>
              <p className="text-xs text-ink-muted">Updates on reports, referrals and interventions appear here.</p>
            </div>
          )}
          <ul className="divide-y divide-cream-200">
            {query.data?.data.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => void openItem(n)} className={cn('flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-cream-50', !n.readAt && 'bg-forest-50/40')}>
                  <span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-ember-400')} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-forest-900">{n.title}</span>
                    <span className="mt-0.5 line-clamp-2 block text-[13px] text-ink-muted">{n.message}</span>
                    <span className="mt-1 block text-[11px] text-ink-subtle">{formatRelative(n.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="border-t border-cream-200 px-4 py-2.5 text-center">
          <Link to={`${ROLE_BASE[user.role]}/notifications`} onClick={() => setOpen(false)} className="text-sm font-semibold text-forest-700 hover:underline">View all notifications</Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
