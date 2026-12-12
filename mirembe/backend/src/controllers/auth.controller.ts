import type { CookieOptions, Request, Response } from 'express';
import { env } from '../config/env.js';
import * as auth from '../services/auth.service.js';
import { currentUser } from '../middleware/auth.js';
import { changePasswordBody, loginBody, registerOrganizationBody, updateProfileBody } from '../validators/organization.validators.js';
import { registerOrganization } from '../services/organization.service.js';
import { created, ipOf, ok } from '../utils/http.js';
import { unauthorized } from '../utils/errors.js';

export const REFRESH_COOKIE = 'mirembe_rt';

// The refresh token lives only in an HttpOnly cookie scoped to the auth routes; JavaScript never sees it.
const cookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: env.isProduction || env.COOKIE_SAMESITE === 'none',
  sameSite: env.COOKIE_SAMESITE,
  path: '/api/auth',
});

function sendSession(res: Response, session: auth.Session) {
  res.cookie(REFRESH_COOKIE, session.refreshToken, { ...cookieOptions(), expires: session.refreshExpiresAt });
  return { accessToken: session.accessToken, expiresIn: env.ACCESS_TOKEN_TTL_SECONDS };
}

const readRefreshCookie = (req: Request): string | undefined => {
  const value: unknown = req.cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
};

export async function login(req: Request, res: Response) {
  const { email, password } = loginBody.parse(req.body);
  const session = await auth.login(email, password, ipOf(req));
  const user = await auth.getProfile(session.userId);
  ok(res, { ...sendSession(res, session), user });
}

export async function refresh(req: Request, res: Response) {
  const token = readRefreshCookie(req);
  if (!token) throw unauthorized('Session expired. Please sign in again.');
  try {
    ok(res, sendSession(res, await auth.refresh(token)));
  } catch (err) {
    res.clearCookie(REFRESH_COOKIE, cookieOptions());
    throw err;
  }
}

export async function logout(req: Request, res: Response) {
  await auth.logout(readRefreshCookie(req), req.auth?.id);
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
  res.status(204).end();
}

/** Public registration of a CBO or NGO and its first user. The role always comes from the organisation type. */
export async function register(req: Request, res: Response) {
  created(res, await registerOrganization(registerOrganizationBody.parse(req.body), ipOf(req)));
}

export async function logoutAll(req: Request, res: Response) {
  const sessions = await auth.logoutAll(currentUser(req).id, ipOf(req));
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
  ok(res, { revokedSessions: sessions });
}

export async function me(req: Request, res: Response) {
  ok(res, await auth.getProfile(currentUser(req).id));
}

export async function updateMe(req: Request, res: Response) {
  ok(res, await auth.updateProfile(currentUser(req).id, updateProfileBody.parse(req.body), ipOf(req)));
}

/** Other devices are signed out; this one gets a new session cookie and access token. */
export async function changePassword(req: Request, res: Response) {
  const { currentPassword, newPassword } = changePasswordBody.parse(req.body);
  const session = await auth.changePassword(currentUser(req).id, currentPassword, newPassword, ipOf(req));
  ok(res, sendSession(res, session));
}
