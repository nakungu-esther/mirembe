import { defineConfig } from 'vitest/config';
import { config } from 'dotenv';

// Tests run against their own database (DATABASE_URL in .env.test), never the development one.
const testEnv = config({ path: '.env.test', processEnv: {} }).parsed ?? {};

export default defineConfig({
  test: {
    env: testEnv,
    globalSetup: ['tests/globalSetup.ts'],
    // Test files share one database, so they run one at a time.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
