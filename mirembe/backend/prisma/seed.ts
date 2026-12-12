/**
 * Seeds the initial Platform Super Admin, and nothing else.
 *
 *   SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... npm run db:seed
 *
 * Safe to run repeatedly: an existing account is left untouched (its password is not reset).
 * No organisations, reports, requests, referrals, services, notifications or platform statistics
 * are created; those come only from real registrations and use of the platform. (Published national
 * social statistics are imported separately from checked sources: npm run db:seed:statistics.)
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { seedSuperAdmin } from './seedAdmin.js';

const prisma = new PrismaClient();

seedSuperAdmin(prisma, process.env)
  .then((r) => console.log(r.status === 'created' ? `Created the Super Admin account ${r.email}.` : `The account ${r.email} already exists; nothing was changed.`))
  .catch((err: Error) => {
    console.error(`Seed failed: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
