import { env } from './config/env.js';
import { createApp } from './app.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { checkPendingMigrations } from './lib/schemaCheck.js';
import { flagOverdueRequests } from './services/supportRequest.service.js';
import { expireLapsedVerifications } from './services/organization.service.js';

import { startStatisticsWorker } from './services/statisticsIngestion/jobs.js';

const app = createApp();
const stopStatisticsWorker = startStatisticsWorker();
const server = app.listen(env.PORT, () => {
  logger.info(`Mirembe API listening on http://localhost:${env.PORT} (docs at /api/docs)`);
});

void checkPendingMigrations();

// "No request left behind": periodically flag requests whose NGO response window has passed.
const SWEEP_MS = 10 * 60 * 1000;
const sweep = setInterval(() => {
  flagOverdueRequests().catch((err: unknown) => logger.error({ err }, 'Overdue request sweep failed'));
  expireLapsedVerifications().catch((err: unknown) => logger.error({ err }, 'Verification expiry sweep failed'));
}, SWEEP_MS);
// Also once at start-up, so a lapsed permit never keeps operational access until the first sweep.
expireLapsedVerifications().catch((err: unknown) => logger.error({ err }, 'Verification expiry sweep failed'));

async function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  clearInterval(sweep);
  server.close();
  await stopStatisticsWorker();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
