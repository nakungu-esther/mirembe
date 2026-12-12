import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { prisma } from './prisma.js';
import { logger } from './logger.js';

/**
 * Start-up check: compares the migrations shipped in prisma/migrations with those recorded as
 * applied in the database and logs any that are missing. It never changes the database.
 * Returns the names of pending migrations (empty when up to date or when it cannot tell).
 */
export async function checkPendingMigrations(migrationsDir = join(process.cwd(), 'prisma', 'migrations')): Promise<string[]> {
  let local: string[];
  try {
    local = readdirSync(migrationsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
  } catch {
    logger.warn({ migrationsDir }, 'Schema check skipped: migrations folder not found');
    return [];
  }
  try {
    const rows = await prisma.$queryRaw<{ migration_name: string }[]>`
      SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    const applied = new Set(rows.map((r) => r.migration_name));
    const pending = local.filter((name) => !applied.has(name));
    if (pending.length > 0) {
      logger.error(
        { pending },
        `Database schema is behind: ${pending.length} migration(s) not applied. Requests touching new tables or columns will fail. ` +
          'Run `npx prisma migrate deploy` against this DATABASE_URL.',
      );
    }
    return pending;
  } catch (err) {
    logger.error({ err }, 'Schema check failed: could not read the _prisma_migrations table');
    return [];
  }
}
