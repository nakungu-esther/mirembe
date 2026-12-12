import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { logger } from '../lib/logger.js';

interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

/** Every error leaves the API in the same shape: { error: { code, message, details? } }. */
export function errorHandler(err: unknown, req: Request, res: Response<ErrorBody>, _next: NextFunction) {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.details !== undefined && { details: err.details }) } });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Some fields are missing or invalid',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      res.status(409).json({ error: { code: 'CONFLICT', message: 'A record with these details already exists', details: { target: err.meta?.target } } });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Resource not found' } });
      return;
    }
    // P2028: an interactive transaction expired or was closed before its work finished (usually it ran
    // longer than DB_TRANSACTION_TIMEOUT_MS). Nothing in it was committed.
    if (err.code === 'P2028') {
      logger.error(
        { prismaCode: err.code, prismaMessage: err.message.split('\n').filter(Boolean).slice(-2).join(' '), path: req.path, method: req.method },
        'Database transaction expired before it finished; it was rolled back. Check database latency and DB_TRANSACTION_TIMEOUT_MS.',
      );
      res.status(503).json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'The database took too long to respond and nothing was saved. Please try again.' } });
      return;
    }
    // P2021 (table missing) / P2022 (column missing): the database is behind the Prisma schema,
    // almost always because a migration has not been applied. Log it loudly for operators; the
    // client only learns that the service is temporarily unavailable.
    if (err.code === 'P2021' || err.code === 'P2022') {
      logger.error(
        { prismaCode: err.code, meta: err.meta, path: req.path, method: req.method },
        'Database schema mismatch: the database is missing a table or column the Prisma schema expects. ' +
          'Run `npx prisma migrate status` and apply pending migrations with `npx prisma migrate deploy`.',
      );
      res.status(503).json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'The service is temporarily unavailable. Please try again later.' } });
      return;
    }
  }
  // body-parser: request body over the route's limit (uploads: 10 MB; JSON: 100 kB).
  if (typeof err === 'object' && err !== null && (err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'This file is too large. Files can be at most 10 MB.' } });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Request body is not valid JSON' } });
    return;
  }
  logger.error({ err, path: req.path }, 'Unhandled error');
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side' } });
}

export function notFoundHandler(req: Request, res: Response<ErrorBody>) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` } });
}
