import { Suspense, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useMatches, useNavigate } from 'react-router-dom';
import { Bell, Building, ChevronDown, ChevronRight, LogOut, Menu, MonitorSmartphone, Settings } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { PageSkeleton } from '@/components/common/LoadingState';
import { useAuth, useCurrentUser } from '@/hooks/useAuth';
import { ALLOWED_WHILE_PENDING, ORG_PATHS, ROLE_BASE, ROLE_LABEL, ROLE_SHORT } from '@/constants/navigation';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { errorMessage } from '@/services/api';
import { initials } from '@/utils/format';
import { Sidebar } from './Sidebar';
import { NotificationMenu } from './NotificationMenu';
import { RouteErrorBoundary } from './RouteErrorBoundary';

export interface RouteHandle { crumb?: string }


export function DashboardLayout() {
  const user = useCurrentUser();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const pending = !!user.organization && user.organization.verificationStatus !== 'VERIFIED';
  const blocked = pending && !ALLOWED_WHILE_PENDING.includes(pathname);

  return (
    <div className="min-h-screen bg-cream-100 lg:pl-[17rem]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[17rem] lg:block">
        <Sidebar user={user} />
      </aside>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[17rem] border-0 p-0 [&>button]:hidden">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <Sidebar user={user} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-cream-300/80 bg-cream-100/85 px-4 backdrop-blur-md sm:px-8">
        <Button variant="ghost" size="icon-sm" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
          <Menu className="size-5" />
        </Button>
        <Breadcrumbs />
        <div className="ml-auto flex items-center gap-1.5">
          <NotificationMenu />
          <UserMenu />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-8 sm:py-8">
        <RouteErrorBoundary key={pathname}>
          <Suspense fallback={<PageSkeleton />}>{blocked && user.role !== 'ADMIN' ? <Navigate to={ORG_PATHS[user.role].verification} replace /> : <Outlet />}</Suspense>
        </RouteErrorBoundary>
      </main>
    </div>
  );
}

function Breadcrumbs() {
  const matches = useMatches();
  const crumbs = matches
    .map((m) => ({ path: m.pathname, crumb: (m.handle as RouteHandle | undefined)?.crumb }))
    .filter((c): c is { path: string; crumb: string } => !!c.crumb);
  if (crumbs.length === 0) return null;
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex items-center gap-1.5 text-sm">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={c.path} className={`flex min-w-0 items-center gap-1.5 ${!last ? 'hidden sm:flex' : ''}`}>
              {i > 0 && <ChevronRight className="hidden size-3.5 shrink-0 text-ink-subtle sm:block" />}
              {last ? (
                <span className="truncate font-semibold text-forest-900" aria-current="page">{c.crumb}</span>
              ) : (
                <Link to={c.path} className="truncate text-ink-muted hover:text-forest-700">{c.crumb}</Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function UserMenu() {
  const user = useCurrentUser();
  const { logout, logoutAll } = useAuth();
  const navigate = useNavigate();
  const [confirmAll, setConfirmAll] = useState(false);
  const [pendingAll, setPendingAll] = useState(false);
  const signOut = async () => {
    await logout();
    toast.success('Signed out');
    navigate('/login', { replace: true });
  };
  const signOutEverywhere = async () => {
    setPendingAll(true);
    try {
      const n = await logoutAll();
      toast.success('Signed out on all devices', { description: `${n} ${n === 1 ? 'session was' : 'sessions were'} ended.` });
      navigate('/login', { replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPendingAll(false);
      setConfirmAll(false);
    }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex items-center gap-2 rounded-xl py-1 pr-2 pl-1 transition-colors hover:bg-forest-50">
          <span className="grid size-8 place-items-center rounded-full bg-forest-600 text-xs font-semibold text-white ring-2 ring-white">{initials(user.fullName)}</span>
          <span className="hidden text-left leading-tight md:block">
            <span className="block max-w-40 truncate text-[13px] font-semibold text-forest-900">{user.fullName}</span>
            <span className="block text-[11px] text-ink-subtle">{user.role === 'ADMIN' ? 'Administrator' : ROLE_SHORT[user.role]}</span>
          </span>
          <ChevronDown className="hidden size-3.5 text-ink-subtle md:block" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 rounded-xl">
        <DropdownMenuLabel className="font-normal">
          <p className="text-sm font-semibold text-forest-900">{user.fullName}</p>
          <p className="truncate text-xs text-ink-muted">{user.email}</p>
          <p className="mt-1.5 text-xs text-ink-subtle">{ROLE_LABEL[user.role]}{user.organization ? ` · ${user.organization.name}` : ''}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {user.role !== 'ADMIN' && (
          <DropdownMenuItem asChild>
            <Link to={ORG_PATHS[user.role].profile}><Building /> Organisation profile</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link to={`${ROLE_BASE[user.role]}/notifications`}><Bell /> Notifications</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to={`${ROLE_BASE[user.role]}/settings`}><Settings /> Account settings</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()} className="text-red-700 focus:text-red-700">
          <LogOut className="text-red-600" /> Sign out
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setConfirmAll(true)}>
          <MonitorSmartphone /> Sign out of all devices
        </DropdownMenuItem>
      </DropdownMenuContent>
      <ConfirmDialog open={confirmAll} onOpenChange={setConfirmAll} pending={pendingAll} onConfirm={() => void signOutEverywhere()} tone="destructive"
        title="Sign out of all devices?" description="Every browser where you are signed in, including this one, will need to sign in again." confirmLabel="Sign out everywhere" />
    </DropdownMenu>
  );
}
