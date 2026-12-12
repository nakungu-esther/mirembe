import { defineConfig } from 'vitest/config';
import { config } from 'dotenv';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Tests run against their own database (DATABASE_URL in .env.test), never the development one.
const testEnv = config({ path: '.env.test', processEnv: {} }).parsed ?? {};

export default defineConfig({
  test: {
    // A fresh key per run: tests never depend on a stored secret.
    // Uploads go to a throwaway folder, never the server's storage.
    env: { COUNSELLING_NOTES_KEY: randomBytes(32).toString('base64'), UPLOAD_DIR: join(tmpdir(), `mirembe-test-uploads-${randomBytes(4).toString('hex')}`), ...testEnv },
    globalSetup: ['tests/globalSetup.ts'],
    // Test files share one database, so they run one at a time.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
