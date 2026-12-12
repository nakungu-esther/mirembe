import 'dotenv/config';
import { z } from 'zod';

// All configuration comes from the environment and is validated once at startup.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  CORS_ORIGINS: z.string().default(''),
  // The deployed frontend's origin; always allowed by CORS.
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  // Key for the HMAC under which refresh tokens are stored; must differ from the access secret.
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  RATE_LIMIT_REPORTS: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_AUTH: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_REGISTER: z.coerce.number().int().positive().default(5),
  // Public Find Support searches and profile views, per IP per 15 minutes.
  RATE_LIMIT_PUBLIC_SEARCH: z.coerce.number().int().positive().default(300),
  // Interactive transaction limits (ms). Prisma's defaults (2s wait, 5s run) are too tight for a
  // database in a distant region (~300ms per round trip to Neon us-east-2 from East Africa).
  DB_TRANSACTION_MAX_WAIT_MS: z.coerce.number().int().positive().default(10000),
  DB_TRANSACTION_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  // 32 random bytes, base64-encoded, used to encrypt confidential counselling notes (AES-256-GCM).
  // Without it the server runs, but counselling notes cannot be written or read.
  COUNSELLING_NOTES_KEY: z
    .string()
    .optional()
    .refine((v) => !v || Buffer.from(v, 'base64').length === 32, 'COUNSELLING_NOTES_KEY must be 32 bytes, base64-encoded'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

if (parsed.data.JWT_REFRESH_SECRET === parsed.data.JWT_ACCESS_SECRET) {
  console.error('Invalid environment configuration:\n  JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET');
  process.exit(1);
}

export const env = {
  ...parsed.data,
  corsOrigins: [...new Set([parsed.data.FRONTEND_URL, ...parsed.data.CORS_ORIGINS.split(',')].map((o) => o.trim().replace(/\/$/, '')).filter(Boolean))],
  isProduction: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
};
