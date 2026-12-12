import type { Prisma } from '@prisma/client';

export const directContextSelect = {
  origin: true, id: true, caseReference: true, category: true, district: true, community: true, urgency: true,
  cbo: { select: { id: true, name: true, email: true, phone: true, district: true } },
} satisfies Prisma.ReferralSelect;

export function directContext(row: Prisma.ReferralGetPayload<{ select: typeof directContextSelect }>) {
  if (row.origin !== 'DIRECT_REFERRAL' || !row.cbo || !row.caseReference || !row.category || !row.district || !row.community || !row.urgency) return null;
  return { id: row.id, referenceNumber: row.caseReference, title: 'Direct referral', cbo: row.cbo,
    category: row.category, district: row.district, community: row.community, urgency: row.urgency };
}
