import type { InterventionStatus, ReferralStatus, SupportRequestStatus, UnresolvedReason } from '@prisma/client';

export interface StatusInput {
  status: SupportRequestStatus;
  escalatedAt: Date | null;
  responseDeadline: Date | null;
  referrals: { status: ReferralStatus; intervention: { status: InterventionStatus } | null }[];
}

export interface StatusResult {
  status: SupportRequestStatus;
  unresolvedReason: UnresolvedReason | null;
}

/** Statuses only a person can set (CBO confirms the outcome); derivation never touches them. */
const MANUAL_STATUSES: SupportRequestStatus[] = ['DRAFT', 'RESOLVED', 'CLOSED'];
const AWAITING: ReferralStatus[] = ['PENDING', 'MORE_INFORMATION_REQUIRED'];
const ACTIVE_WORK: InterventionStatus[] = ['IN_PROGRESS', 'PARTIALLY_COMPLETED', 'COMPLETED'];

/**
 * Derives a support request's status from its referrals. Each NGO's referral is independent;
 * the request status only summarises them. "No request left behind" rules:
 *
 *  - every NGO declined                               -> UNRESOLVED (ALL_DECLINED)
 *  - deadline passed and no NGO has accepted          -> UNRESOLVED (NO_RESPONSE)
 *  - every accepted intervention failed, none waiting -> UNRESOLVED (INTERVENTIONS_UNSUCCESSFUL)
 *  - once escalated, an unresolved request stays ESCALATED until an NGO takes it on
 *
 * A request is never resolved or closed automatically; that needs the CBO's outcome confirmation.
 */
export function deriveRequestStatus(input: StatusInput, now = new Date()): StatusResult {
  if (MANUAL_STATUSES.includes(input.status)) return { status: input.status, unresolvedReason: null };

  const escalated = input.escalatedAt !== null;
  const unresolved = (reason: UnresolvedReason): StatusResult => ({ status: escalated ? 'ESCALATED' : 'UNRESOLVED', unresolvedReason: reason });

  const active = input.referrals.filter((r) => r.status !== 'CANCELLED');
  if (active.length === 0) return { status: escalated ? 'ESCALATED' : 'OPEN', unresolvedReason: null };

  const accepted = active.filter((r) => r.status === 'ACCEPTED');
  const awaiting = active.filter((r) => AWAITING.includes(r.status));

  if (accepted.length > 0) {
    const allFailed = accepted.every((r) => r.intervention?.status === 'UNSUCCESSFUL');
    if (allFailed && awaiting.length === 0) return unresolved('INTERVENTIONS_UNSUCCESSFUL');
    if (accepted.some((r) => r.intervention && ACTIVE_WORK.includes(r.intervention.status))) {
      return { status: 'IN_PROGRESS', unresolvedReason: null };
    }
    return { status: awaiting.length > 0 ? 'PARTIALLY_ACCEPTED' : 'ACCEPTED', unresolvedReason: null };
  }

  if (active.every((r) => r.status === 'DECLINED')) return unresolved('ALL_DECLINED');
  if (input.responseDeadline && input.responseDeadline.getTime() < now.getTime()) return unresolved('NO_RESPONSE');
  if (escalated) return { status: 'ESCALATED', unresolvedReason: null };
  return { status: 'DISPATCHED', unresolvedReason: null };
}

export const isUnresolved = (s: SupportRequestStatus) => s === 'UNRESOLVED' || s === 'ESCALATED';
