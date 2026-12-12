import { randomUUID } from 'node:crypto';
import type { RecommendationFeedback } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { notFound } from '../utils/errors.js';
import { eligibleNgos } from './supportRequest.service.js';
import type { OrgUser } from '../types/auth.js';

const NEGATIVE = /over 7 days|no confirmed update|needs confirmation|capacity is full|not taking referrals/i;

/** Ranks providers with the existing eligibility rules and stores the explanation. Does not create a referral. */
export async function recommendProviders(supportRequestId: string, user: OrgUser) {
  const request = await prisma.supportRequest.findFirst({ where: { id: supportRequestId, cboId: user.organizationId }, select: { id: true } });
  if (!request) throw notFound('Support request');
  const matches = await eligibleNgos({ supportRequestId, availableOnly: false }, { cboId: user.organizationId });
  const batchId = randomUUID();
  const rows = matches.slice(0, 15).map((match) => {
    const rejectionReasons = [
      ...match.reasons.filter((reason) => NEGATIVE.test(reason)),
      ...(match.alreadyReferred ? ['Already referred for this request'] : []),
    ];
    const explanation = match.reasons.filter((reason) => !NEGATIVE.test(reason)).join('. ');
    return {
      batchId,
      organizationId: user.organizationId,
      actorId: user.id,
      supportRequestId,
      providerId: match.id,
      score: match.score,
      explanation: explanation || 'Verified provider passed the category and district filters.',
      rejectionReasons,
      source: 'DETERMINISTIC',
    };
  });
  if (rows.length) await prisma.recommendation.createMany({ data: rows });
  const items = rows.length
    ? await prisma.recommendation.findMany({ where: { batchId }, orderBy: { score: 'desc' }, include: { provider: { select: { id: true, name: true, district: true } } } })
    : [];
  return { batchId, source: 'DETERMINISTIC' as const, items, note: 'Recommendations are advisory. Choosing one here does not send a referral.' };
}

export async function listRecommendations(supportRequestId: string, user: OrgUser) {
  const request = await prisma.supportRequest.findFirst({ where: { id: supportRequestId, cboId: user.organizationId }, select: { id: true } });
  if (!request) throw notFound('Support request');
  const items = await prisma.recommendation.findMany({
    where: { supportRequestId, organizationId: user.organizationId },
    orderBy: [{ createdAt: 'desc' }, { score: 'desc' }],
    take: 50,
    include: { provider: { select: { id: true, name: true, district: true } } },
  });
  return items;
}

export async function reviewRecommendation(id: string, input: { selected?: boolean; feedback?: RecommendationFeedback; feedbackNote?: string }, user: OrgUser) {
  const row = await prisma.recommendation.findFirst({ where: { id, organizationId: user.organizationId }, select: { id: true } });
  if (!row) throw notFound('Recommendation');
  return prisma.recommendation.update({
    where: { id },
    data: {
      ...(input.selected !== undefined && { selected: input.selected, selectedAt: input.selected ? new Date() : null }),
      ...(input.feedback && { feedback: input.feedback }),
      ...(input.feedbackNote !== undefined && { feedbackNote: input.feedbackNote }),
    },
    select: { id: true, selected: true, selectedAt: true, feedback: true, feedbackNote: true },
  });
}
