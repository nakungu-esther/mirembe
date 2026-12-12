import { defineConfig } from 'vitest/config';
import { config } from 'dotenv';
import { randomBytes } from 'node:crypto';

// Tests run against their own database (DATABASE_URL in .env.test), never the development one.
const testEnv = config({ path: '.env.test', processEnv: {} }).parsed ?? {};

export default defineConfig({
  test: {
    // A fresh key per run: tests never depend on a stored secret.
    env: { COUNSELLING_NOTES_KEY: randomBytes(32).toString('base64'), ...testEnv },
    globalSetup: ['tests/globalSetup.ts'],
    // Test files share one database, so they run one at a time.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
