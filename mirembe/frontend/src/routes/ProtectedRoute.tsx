import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { ROLE_HOME } from '@/constants/navigation';
import { FullPageLoader } from '@/components/common/FullPageLoader';

/**
 * Requires a signed-in user. While the session is being restored from the refresh cookie it shows
 * a loader, so a browser refresh never bounces a signed-in user to the login page.
 */
export function ProtectedRoute({ children }: { children?: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullPageLoader label="Restoring your session" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <>{children ?? <Outlet />}</>;
}

/** Login and registration: a signed-in user goes straight to their dashboard. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  if (status === 'loading') return <FullPageLoader label="Loading" />;
  if (user) return <Navigate to={ROLE_HOME[user.role]} replace />;
  return <>{children}</>;
}
