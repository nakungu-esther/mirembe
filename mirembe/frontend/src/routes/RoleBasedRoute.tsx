import type { ReactNode } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useCurrentUser } from '@/hooks/useAuth';
import { ROLE_HOME } from '@/constants/navigation';
import type { Role } from '@/types/api';
import { ProtectedRoute } from './ProtectedRoute';

function RoleGate({ role, children }: { role: Role; children?: ReactNode }) {
  const user = useCurrentUser();
  // A user who opens another role's area is sent to their own dashboard.
  if (user.role !== role) return <Navigate to={ROLE_HOME[user.role]} replace />;
  return <>{children ?? <Outlet />}</>;
}

/**
 * Keeps each role inside its own area (/admin, /cbo, /ngo). This is navigation only: the API
 * independently rejects anything a role may not do, whatever the browser sends.
 */
export function RoleBasedRoute({ role, children }: { role: Role; children?: ReactNode }) {
  return <ProtectedRoute><RoleGate role={role}>{children}</RoleGate></ProtectedRoute>;
}
