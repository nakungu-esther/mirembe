import type { Request, Response } from 'express';
import { Prisma, StatisticConnector, StatisticSourceKind, SyncFrequency } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { currentUser } from '../middleware/auth.js';
import { audit } from '../services/audit.service.js';
import { parseSourceConfig } from '../services/statisticsIngestion/connectors.js';
import { assertAllowedUrl } from '../services/statisticsIngestion/http.js';
import { enqueue } from '../services/statisticsIngestion/jobs.js';
import { idParam } from '../validators/common.js';
import { badRequest, notFound } from '../utils/errors.js';
import { created, ipOf, ok, paged } from '../utils/http.js';
import { pageArgs, pageMeta } from '../utils/pagination.js';

const approvedDomains = ['ubos.org', 'opendata.ug', 'uod-server.aistudio.ug', 'opendataforafrica.org', 'knoema.com', 'go.ug', 'unicef.org', 'who.int', 'unesco.org', 'ilo.org', 'unodc.org', 'mak.ac.ug', 'springer.com', 'biomedcentral.com', 'bettercarenetwork.org'];
const sourceBody = z.object({
  name: z.string().trim().min(3).max(120), organization: z.string().trim().min(3).max(160),
  kind: z.enum(StatisticSourceKind), connector: z.enum(StatisticConnector), baseUrl: z.url(),
  allowedHosts: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:[a-z0-9.-]*[a-z0-9])?$/)
    .refine((host) => approvedDomains.some((domain) => host === domain || host.endsWith('.' + domain)))).min(1).max(12),
  config: z.record(z.string(), z.unknown()).default({}),
  autoVerify: z.boolean().default(false), isActive: z.boolean().default(true), frequency: z.enum(SyncFrequency).default('WEEKLY'),
});
const page = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const id = (req: Request) => idParam.parse(req.params).id;

export async function listSources(_req: Request, res: Response) {
  ok(res, await prisma.trustedStatisticSource.findMany({ orderBy: { name: 'asc' } }));
}

export async function saveSource(req: Request, res: Response) {
  const input = sourceBody.parse(req.body);
  try { assertAllowedUrl(input.baseUrl, input.allowedHosts); }
  catch (error) { throw badRequest((error as Error).message); }
  const config = parseSourceConfig(input.connector, input.config);
  if (!config.success) throw badRequest(config.error.issues.map((issue) => issue.path.join('.') + ': ' + issue.message).join('; '));
  if ('url' in config.data && typeof config.data.url === 'string') {
    try { assertAllowedUrl(config.data.url, input.allowedHosts); }
    catch (error) { throw badRequest((error as Error).message); }
  }
  const sourceId = req.params.id ? id(req) : undefined;
  const data = { ...input, config: config.data as Prisma.InputJsonObject };
  const user = currentUser(req);
  const result = await prisma.$transaction(async (tx) => {
    const source = sourceId
      ? await tx.trustedStatisticSource.update({ where: { id: sourceId }, data: { ...data, nextSyncAt: null } })
      : await tx.trustedStatisticSource.create({ data: { ...data, createdById: user.id } });
    await audit(tx, { actorId: user.id, action: sourceId ? 'statistics.source_updated' : 'statistics.source_created',
      entityType: 'TrustedStatisticSource', entityId: source.id, ipAddress: ipOf(req) });
    return source;
  });
  if (sourceId) ok(res, result); else created(res, result);
}

export async function sync(req: Request, res: Response) {
  ok(res, await enqueue(id(req), currentUser(req).id), 202);
}

export async function jobs(req: Request, res: Response) {
  const q = page.parse(req.query);
  const [items, total] = await Promise.all([
    prisma.sourceSyncJob.findMany({ orderBy: { createdAt: 'desc' }, ...pageArgs(q),
      include: { source: { select: { name: true } } } }),
    prisma.sourceSyncJob.count(),
  ]);
  paged(res, { items, meta: pageMeta(q, total) });
}

export async function job(req: Request, res: Response) {
  const row = await prisma.sourceSyncJob.findUnique({ where: { id: id(req) },
    include: { logs: { orderBy: { createdAt: 'desc' }, take: 100 }, source: { select: { name: true } } } });
  if (!row) throw notFound('Sync job');
  ok(res, row);
}

export async function publications(req: Request, res: Response) {
  const q = page.parse(req.query);
  const where = { trustedSourceId: { not: null } };
  const [items, total] = await Promise.all([
    prisma.statisticSource.findMany({ where, orderBy: { lastCheckedAt: 'desc' }, ...pageArgs(q) }),
    prisma.statisticSource.count({ where }),
  ]);
  paged(res, { items, meta: pageMeta(q, total) });
}

export async function candidates(req: Request, res: Response) {
  const q = page.parse(req.query);
  const where = { status: 'PENDING_REVIEW' as const };
  const [items, total] = await Promise.all([
    prisma.statisticCandidate.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q),
      include: { publication: { select: { title: true, url: true, organization: true, publicationYear: true } } } }),
    prisma.statisticCandidate.count({ where }),
  ]);
  paged(res, { items, meta: pageMeta(q, total) });
}

export async function rejectCandidate(req: Request, res: Response) {
  const candidateId = id(req);
  const { note } = z.object({ note: z.string().trim().min(5).max(2000) }).parse(req.body);
  const user = currentUser(req);
  await prisma.$transaction(async (tx) => {
    const changed = await tx.statisticCandidate.updateMany({
      where: { id: candidateId, status: 'PENDING_REVIEW' },
      data: { status: 'REJECTED', reviewNote: note, reviewedAt: new Date(), reviewedById: user.id },
    });
    if (!changed.count) throw notFound('Pending candidate');
    await audit(tx, { actorId: user.id, action: 'statistic.candidate_rejected', entityType: 'StatisticCandidate', entityId: candidateId, ipAddress: ipOf(req) });
  });
  ok(res, { id: candidateId });
}
