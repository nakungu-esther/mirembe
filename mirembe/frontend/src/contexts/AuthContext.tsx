import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { authService } from '@/services/authService';
import { onSessionExpired } from '@/services/api';
import type { CurrentUser } from '@/types/api';

type Status = 'loading' | 'authenticated' | 'anonymous';

interface AuthState {
  status: Status;
  user: CurrentUser | null;
  login: (email: string, password: string) => Promise<CurrentUser>;
  logout: () => Promise<void>;
  /** Ends every session of this user, on all devices. Resolves to the number of sessions revoked. */
  logoutAll: () => Promise<number>;
  /** Re-reads the current user, e.g. after the organisation profile changes. */
  reload: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/**
 * Holds the signed-in user. On load the session is restored from the HttpOnly refresh cookie;
 * the role shown here is only for navigation, as the API enforces every permission itself.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<CurrentUser | null>(null);
  const restored = useRef(false);

  useEffect(() => {
    if (restored.current) return; // StrictMode runs effects twice; restore once.
    restored.current = true;
    void authService.restore().then((u) => {
      setUser(u);
      setStatus(u ? 'authenticated' : 'anonymous');
    });
  }, []);

  useEffect(
    () =>
      onSessionExpired(() => {
        setUser(null);
        setStatus('anonymous');
        queryClient.clear();
        toast.warning('Your session has expired', { description: 'Please sign in again to continue.' });
      }),
    [queryClient],
  );

  const login = useCallback(async (email: string, password: string) => {
    const u = await authService.login(email, password);
    queryClient.clear();
    setUser(u);
    setStatus('authenticated');
    return u;
  }, [queryClient]);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      queryClient.clear();
      setUser(null);
      setStatus('anonymous');
    }
  }, [queryClient]);

  // Unlike logout, local state is cleared only once the API confirms, so a failed call is reported
  // instead of pretending every device was signed out.
  const logoutAll = useCallback(async () => {
    const { revokedSessions } = await authService.logoutAll();
    queryClient.clear();
    setUser(null);
    setStatus('anonymous');
    return revokedSessions;
  }, [queryClient]);

  const reload = useCallback(async () => {
    setUser(await authService.me());
  }, []);

  const value = useMemo(() => ({ status, user, login, logout, logoutAll, reload }), [status, user, login, logout, logoutAll, reload]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** The signed-in user; only call inside a protected route. */
export function useCurrentUser(): CurrentUser {
  const { user } = useAuth();
  if (!user) throw new Error('useCurrentUser called outside a protected route');
  return user;
}
