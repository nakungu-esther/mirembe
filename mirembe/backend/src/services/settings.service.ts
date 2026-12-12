import { prisma, type Db } from '../lib/prisma.js';
import { audit } from './audit.service.js';

export interface PlatformSettings {
  /** Hours NGOs have to respond to a referral before the request is flagged as unresolved. */
  responseWindowHours: number;
}

const DEFAULTS: PlatformSettings = { responseWindowHours: 72 };

export async function getSettings(db: Db = prisma): Promise<PlatformSettings> {
  const rows = await db.platformSetting.findMany();
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const window = stored.responseWindowHours;
  return { responseWindowHours: typeof window === 'number' ? window : DEFAULTS.responseWindowHours };
}

export async function updateSettings(patch: PlatformSettings, actorId: string) {
  await prisma.$transaction(async (tx) => {
    for (const [key, value] of Object.entries(patch)) {
      await tx.platformSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
    }
    await audit(tx, { actorId, action: 'settings.updated', entityType: 'PlatformSetting', metadata: { ...patch } });
  });
  return getSettings();
}
