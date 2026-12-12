import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

const WINDOW_MS = 15 * 60 * 1000;

const limiter = (limit: number, message: string) =>
  rateLimit({
    windowMs: WINDOW_MS,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'RATE_LIMITED', message } });
    },
  });

export const reportSubmissionLimiter = limiter(env.RATE_LIMIT_REPORTS, 'Too many reports from this connection. Please try again later.');
export const authLimiter = limiter(env.RATE_LIMIT_AUTH, 'Too many sign-in attempts. Please wait a few minutes and try again.');
export const registrationLimiter = limiter(env.RATE_LIMIT_REGISTER, 'Too many registrations from this connection. Please try again later.');
export const publicSearchLimiter = limiter(env.RATE_LIMIT_PUBLIC_SEARCH, 'Too many searches from this connection. Please wait a few minutes and try again.');
/** Find Support contact requests: each one reaches several organisations, so it shares the report limit. */
export const enquiryLimiter = limiter(env.RATE_LIMIT_REPORTS, 'Too many contact requests from this connection. Please try again later.');
export const trackingLimiter = limiter(env.RATE_LIMIT_AUTH * 3, 'Too many tracking requests. Please try again later.');
