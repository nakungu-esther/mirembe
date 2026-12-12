import { api, data, setAccessToken, refreshAccessToken } from './api';
import type { ApiData, CurrentUser, LoginResponse } from '@/types/api';
import type { OrganisationRegistrationRequest, OrganisationRegistrationResponse } from '@/types/directory';

export const authService = {
  async login(email: string, password: string): Promise<CurrentUser> {
    const res = data(await api.post<ApiData<LoginResponse>>('/auth/login', { email, password }));
    setAccessToken(res.accessToken);
    return res.user;
  },
  /** Restores a session from the refresh cookie. Resolves to null when there is no valid session. */
  async restore(): Promise<CurrentUser | null> {
    try {
      await refreshAccessToken();
      return await authService.me();
    } catch {
      setAccessToken(null);
      return null;
    }
  },
  /**
   * Registers an NGO, CBO or rehabilitation centre with its first user. The API derives the role
   * from the organisation type; there is no way to register as ADMIN.
   */
  register: async (input: OrganisationRegistrationRequest) =>
    data(await api.post<ApiData<OrganisationRegistrationResponse>>('/auth/register', input)),
  /** Revokes every refresh session of the signed-in user (all devices). */
  async logoutAll() {
    const result = data(await api.post<ApiData<{ revokedSessions: number }>>('/auth/logout-all'));
    setAccessToken(null);
    return result;
  },
  me: async () => data(await api.get<ApiData<CurrentUser>>('/auth/me')),
  /** Your own name and phone. Email and role cannot be changed here. */
  updateMe: async (input: { fullName?: string; phone?: string }) => data(await api.patch<ApiData<CurrentUser>>('/auth/me', input)),
  /**
   * Checks the current password, signs out every other session, and returns a fresh session for
   * this browser (the refresh cookie is replaced by the server).
   */
  async changePassword(currentPassword: string, newPassword: string) {
    const res = data(await api.post<ApiData<{ accessToken: string; expiresIn: number }>>('/auth/change-password', { currentPassword, newPassword }));
    setAccessToken(res.accessToken);
  },
  async logout() {
    try {
      await api.post('/auth/logout');
    } finally {
      setAccessToken(null);
    }
  },
};
