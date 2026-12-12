import { Prisma, type SourceSyncJob } from '@prisma/client';
import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma.js';
import { invalidState, notFound } from '../../utils/errors.js';
import { audit } from '../audit.service.js';
import { SourceFetchError } from './http.js';
import { runSourceSync } from './pipeline.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const MAX_ATTEMPTS = 3;

function duplicate(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export async function enqueue(sourceId: string, actorId?: string) {
  try {
    return await prisma.$transaction(async (tx) => {
      const source = await tx.trustedStatisticSource.findUnique({ where: { id: sourceId } });
      if (!source) throw notFound('Trusted source');
      if (!source.isActive) throw invalidState('Enable this source before synchronising it');
      const job = await tx.sourceSyncJob.create({
        data: { sourceId, trigger: actorId ? 'MANUAL' : 'SCHEDULED', triggeredById: actorId },
      });
      if (actorId) await audit(tx, { actorId, action: 'statistics.sync_queued', entityType: 'SourceSyncJob', entityId: job.id });
      return job;
    });
  } catch (error) {
    if (!duplicate(error)) throw error;
    return prisma.sourceSyncJob.findFirstOrThrow({
      where: { sourceId, status: { in: ['QUEUED', 'RUNNING'] } },
    });
  }
}

async function finish(job: SourceSyncJob, status: 'SUCCEEDED' | 'PARTIAL' | 'FAILED', error: string | null, retryable: boolean) {
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const done = await tx.sourceSyncJob.updateMany({
      where: { id: job.id, status: 'RUNNING' },
      data: { status, finishedAt: now, errorMessage: error },
    });
    if (!done.count) return;
    const source = await tx.trustedStatisticSource.findUniqueOrThrow({ where: { id: job.sourceId } });
    const retryAt = retryable && source.isActive && job.attempt < MAX_ATTEMPTS
      ? new Date(now.getTime() + (2 ** job.attempt) * 5 * MINUTE) : null;
    await tx.trustedStatisticSource.update({ where: { id: source.id }, data: {
      lastSyncedAt: now, lastError: error,
      ...(status === 'SUCCEEDED' ? { lastSuccessAt: now, consecutiveFailures: 0 } : { consecutiveFailures: { increment: 1 } }),
      nextSyncAt: new Date(now.getTime() + (source.frequency === 'DAILY' ? DAY : 7 * DAY)),
    } });
    await tx.statisticImportLog.create({ data: {
      jobId: job.id, sourceId: source.id, action: 'sync.' + status.toLowerCase(),
      level: status === 'SUCCEEDED' ? 'INFO' : status === 'PARTIAL' ? 'WARNING' : 'ERROR',
      message: error ?? 'Synchronisation completed',
    } });
    if (retryAt) await tx.sourceSyncJob.create({
      data: { sourceId: source.id, trigger: 'RETRY', attempt: job.attempt + 1, retryOfId: job.id, runAfter: retryAt },
    });
  });
}

export async function processStatisticsQueue(now = new Date()) {
  const interrupted = await prisma.sourceSyncJob.findMany({
    where: { status: 'RUNNING', heartbeatAt: { lt: new Date(now.getTime() - 30 * MINUTE) } },
  });
  for (const job of interrupted) await finish(job, 'FAILED', 'Worker lost its heartbeat', true);

  const due = await prisma.trustedStatisticSource.findMany({
    where: { isActive: true, OR: [{ nextSyncAt: null }, { nextSyncAt: { lte: now } }],
      jobs: { none: { status: { in: ['QUEUED', 'RUNNING'] } } } },
    orderBy: { nextSyncAt: 'asc' }, take: 20,
  });
  for (const source of due) await enqueue(source.id);

  const readyAt = new Date(Math.max(now.getTime(), Date.now()));
  const job = await prisma.sourceSyncJob.findFirst({
    where: { status: 'QUEUED', runAfter: { lte: readyAt } },
    orderBy: [{ runAfter: 'asc' }, { id: 'asc' }], include: { source: true },
  });
  if (!job) return false;
  const claimed = await prisma.sourceSyncJob.updateMany({
    where: { id: job.id, status: 'QUEUED' }, data: { status: 'RUNNING', startedAt: readyAt, heartbeatAt: readyAt },
  });
  if (!claimed.count) return false;
  const heartbeat = setInterval(() => {
    void prisma.sourceSyncJob.updateMany({ where: { id: job.id, status: 'RUNNING' },
      data: { heartbeatAt: new Date() } }).catch((err: unknown) => logger.warn({ err, jobId: job.id }, 'Statistics heartbeat failed'));
  }, MINUTE);
  try {
    if (!job.source.isActive) {
      await finish(job, 'FAILED', 'Source was disabled', false);
      return true;
    }
    const result = await runSourceSync(job.id, job.source, now);
    const status = result.failedPublications === 0 ? 'SUCCEEDED' :
      result.failedPublications >= result.counters.publicationsFound ? 'FAILED' : 'PARTIAL';
    await finish(job, status, result.failedPublications ? result.failedPublications + ' publication(s) failed. See the import log.' : null, result.retryableFailure);
    return true;
  } catch (error) {
    await finish(job, 'FAILED', (error instanceof Error ? error.message : String(error)).slice(0, 1000),
      !(error instanceof SourceFetchError) || error.retryable);
    return true;
  } finally {
    clearInterval(heartbeat);
  }
}

export function startStatisticsWorker() {
  if (!env.statisticsSyncEnabled) return async () => {};
  let stopped = false;
  let current: Promise<void> | undefined;
  const tick = () => {
    if (stopped || current) return;
    current = (async () => {
      for (let count = 0; count < 5 && !stopped; count++) {
        if (!(await processStatisticsQueue())) break;
      }
    })().catch((err: unknown) => logger.error({ err }, 'Statistics worker failed')).finally(() => { current = undefined; });
  };
  const timer = setInterval(tick, env.STATISTICS_SYNC_POLL_MINUTES * MINUTE);
  tick();
  return async () => {
    stopped = true;
    clearInterval(timer);
    await current;
  };
}
