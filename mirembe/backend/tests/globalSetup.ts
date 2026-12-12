import { execSync } from 'node:child_process';
import { config } from 'dotenv';

/** Applies migrations to the test database once before the suite runs. */
export default function setup() {
  const env = { ...process.env, ...(config({ path: '.env.test', processEnv: {} }).parsed ?? {}) };
  if (!env.DATABASE_URL?.includes('_test')) {
    throw new Error('Refusing to run tests: DATABASE_URL in .env.test must point at a database whose name contains "_test".');
  }
  execSync('npx prisma migrate deploy', { env, stdio: 'pipe' });
}
