import { prisma } from '../lib/prisma.js';
import { notFound } from '../utils/errors.js';
import type { OrgUser } from '../types/auth.js';

const DEFINITIONS = {
  requestedPeople: 'People affected recorded on this support request.',
  referrals: 'Referral rows created for this request, including declined and cancelled ones.',
  accepted: 'Referrals this request’s providers accepted. Acceptance is not completed assistance.',
  interventionsStarted: 'Interventions whose status is no longer not started.',
  interventionsCompleted: 'Interventions marked completed by the provider.',
  peopleSupported: 'People supported on the latest confirmed outcome only, so several referrals are not added together.',
};

/** Counts for one support request, taken from its own rows. */
export async function requestImpact(id: string, user: OrgUser) {
  const request = await prisma.supportRequest.findFirst({
    where: { id, cboId: user.organizationId },
    select: {
      peopleAffected: true,
      referrals: { select: { status: true, intervention: { select: { status: true } } } },
      outcomes: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, peopleSupported: true, remainingNeeds: true } },
    },
  });
  if (!request) throw notFound('Support request');
  const interventions = request.referrals.flatMap((referral) => (referral.intervention ? [referral.intervention] : []));
  const latest = request.outcomes[0] ?? null;
  return {
    definitions: DEFINITIONS,
    requestedPeople: request.peopleAffected,
    referrals: request.referrals.length,
    accepted: request.referrals.filter((referral) => referral.status === 'ACCEPTED').length,
    interventionsStarted: interventions.filter((item) => item.status !== 'NOT_STARTED').length,
    interventionsCompleted: interventions.filter((item) => item.status === 'COMPLETED').length,
    latestOutcome: latest,
    peopleSupported: latest?.peopleSupported ?? null,
  };
}
