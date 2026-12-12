import bcrypt from 'bcryptjs';
import type { PrismaClient } from '@prisma/client';

/**
 * Creates the platform's initial Super Admin: the platform's ADMIN role, which carries every
 * administration permission. Nothing else is ever seeded; organisations, reports, requests,
 * referrals, services and notifications come only from real use of the API.
 *
 * Idempotent: if an account with the email already exists it is left exactly as it is (its
 * password is never overwritten), so the seed can run on every deploy.
 */
export interface SuperAdminEnv {
  SUPER_ADMIN_EMAIL?: string;
  SUPER_ADMIN_PASSWORD?: string;
  SUPER_ADMIN_NAME?: string;
  BCRYPT_ROUNDS?: string;
}

export type SeedResult = { status: 'created' | 'exists'; email: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The same rule the API applies to passwords: 8–128 characters with a letter and a number. */
function passwordProblem(p: string): string | null {
  if (p.length < 8 || p.length > 128) return 'must be 8 to 128 characters';
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'must contain a letter and a number';
  return null;
}

export async function seedSuperAdmin(prisma: PrismaClient, env: SuperAdminEnv): Promise<SeedResult> {
  const email = env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = env.SUPER_ADMIN_PASSWORD;
  const missing = [!email && 'SUPER_ADMIN_EMAIL', !password && 'SUPER_ADMIN_PASSWORD'].filter(Boolean);
  if (missing.length) throw new Error(`Set ${missing.join(' and ')} before seeding. Nothing was changed.`);
  if (!EMAIL.test(email!)) throw new Error('SUPER_ADMIN_EMAIL is not a valid email address. Nothing was changed.');
  const problem = passwordProblem(password!);
  if (problem) throw new Error(`SUPER_ADMIN_PASSWORD ${problem}. Nothing was changed.`);

  const existing = await prisma.user.findUnique({ where: { email: email! }, select: { role: true } });
  if (existing) {
    // Never promote an organisation's account to administrator through the seed.
    if (existing.role !== 'ADMIN') throw new Error(`${email} already belongs to a ${existing.role} account. Choose another SUPER_ADMIN_EMAIL.`);
    return { status: 'exists', email: email! };
  }

  const rounds = Math.max(10, Number(env.BCRYPT_ROUNDS) || 12);
  const passwordHash = await bcrypt.hash(password!, rounds);
  let id: string;
  try {
    ({ id } = await prisma.user.create({
      select: { id: true },
      data: { email: email!, passwordHash, fullName: env.SUPER_ADMIN_NAME?.trim() || 'Platform Super Admin', role: 'ADMIN', isActive: true },
    }));
  } catch (err) {
    // Another seed run created it at the same moment: still exactly one account.
    if ((err as { code?: string }).code === 'P2002') return { status: 'exists', email: email! };
    throw err;
  }
  await prisma.auditLog.create({ data: { actorId: null, action: 'admin.seeded', entityType: 'User', entityId: id, metadata: { email } } }).catch(() => {});
  return { status: 'created', email: email! };
}
