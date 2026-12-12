/**
 * Imports the checked national social statistics dataset (prisma/data/socialStatistics.ts).
 *
 *   npm run db:seed:statistics              figures checked against their sources are imported as VERIFIED
 *   npm run db:seed:statistics -- --pending every figure waits for an administrator to verify it in the app
 *
 * Safe to run repeatedly: existing statistics are never changed or deleted.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { importStatistics } from './importStatistics.js';

const prisma = new PrismaClient();

importStatistics(prisma, { asPending: process.argv.includes('--pending') })
  .then((r) => {
    console.log(`Statistics imported: ${r.created} created, ${r.skipped} already present.`);
    for (const [status, n] of Object.entries(r.byStatus)) console.log(`  ${status}: ${n}`);
  })
  .catch((err: Error) => {
    console.error(`Import failed: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
