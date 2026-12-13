import { defineConfig } from 'vitest/config';

// Database-free tests (pure rules and parsing). They run without Docker or the test database.
export default defineConfig({
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 30_000 },
});
