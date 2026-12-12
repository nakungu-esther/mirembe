import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { unauthorized } from './errors.js';

const ISSUER = 'mirembe-api';

/** Access tokens carry only the user id; role and organisation are re-read from the database per request. */
export function signAccessToken(userId: string): string {
  return jwt.sign({}, env.JWT_ACCESS_SECRET, {
    subject: userId,
    issuer: ISSUER,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    algorithm: 'HS256',
  });
}

export function verifyAccessToken(token: string): string {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: ISSUER, algorithms: ['HS256'] });
    if (typeof payload === 'string' || !payload.sub) throw new Error('missing subject');
    return payload.sub;
  } catch {
    throw unauthorized('Invalid or expired access token');
  }
}

/**
 * Refresh tokens are opaque random strings. Only an HMAC-SHA256 of each one (keyed with
 * JWT_REFRESH_SECRET) is stored, so a copy of the database alone cannot be used to forge sessions.
 */
export const generateRefreshToken = () => crypto.randomBytes(48).toString('base64url');
export const hashToken = (token: string) => crypto.createHmac('sha256', env.JWT_REFRESH_SECRET).update(token).digest('hex');
