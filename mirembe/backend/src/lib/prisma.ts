import { PrismaClient, type Prisma } from '@prisma/client';
import { env } from '../config/env.js';

export const txOptions = { maxWait: env.DB_TRANSACTION_MAX_WAIT_MS, timeout: env.DB_TRANSACTION_TIMEOUT_MS };
export const prisma = new PrismaClient({ transactionOptions: txOptions });

/** A Prisma client or an interactive-transaction client; services accept either. */
export type Db = PrismaClient | Prisma.TransactionClient;
