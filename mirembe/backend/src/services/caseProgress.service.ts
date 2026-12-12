import type { InterventionStatus, ReferralStatus, SupportRequestStatus } from '@prisma/client';

interface ReferralProgress {
  id: string;
  status: ReferralStatus;
  ngo: { name: string };
  intervention: { id: string; status: InterventionStatus; expectedCompletionDate: Date | null } | null;
}

interface ProgressAction {
  referralId: string;
  provider: string;
  kind: 'INFORMATION_NEEDED' | 'AWAITING_RESPONSE' | 'AWAITING_INTERVENTION' | 'INTERVENTION_IN_PROGRESS';
  overdue: boolean;
  dueAt: Date | null;
}

export function caseProgress(request: {
  status: SupportRequestStatus;
  responseDeadline: Date | null;
  referrals: ReferralProgress[];
}, now = new Date()) {
  const closed = request.status === 'CLOSED' || request.status === 'RESOLVED';
  const actions = request.referrals.flatMap<ProgressAction>((referral) => {
    const base = { referralId: referral.id, provider: referral.ngo.name };
    if (referral.status === 'MORE_INFORMATION_REQUIRED') {
      return [{ ...base, kind: 'INFORMATION_NEEDED' as const, overdue: false, dueAt: null }];
    }
    if (referral.status === 'PENDING') {
      const dueAt = request.responseDeadline;
      return [{ ...base, kind: 'AWAITING_RESPONSE' as const, overdue: !!dueAt && dueAt < now, dueAt }];
    }
    if (referral.status === 'ACCEPTED' && !referral.intervention) {
      return [{ ...base, kind: 'AWAITING_INTERVENTION' as const, overdue: false, dueAt: null }];
    }
    const intervention = referral.intervention;
    if (intervention && !['COMPLETED', 'UNSUCCESSFUL'].includes(intervention.status)) {
      const dueAt = intervention.expectedCompletionDate;
      return [{ ...base, kind: 'INTERVENTION_IN_PROGRESS' as const, overdue: !!dueAt && dueAt < now, dueAt }];
    }
    return [];
  });
  return {
    open: !closed,
    declined: request.referrals.filter((referral) => referral.status === 'DECLINED').length,
    completed: request.referrals.filter((referral) => referral.intervention?.status === 'COMPLETED').length,
    actions: closed ? [] : actions.sort((a, b) => Number(b.overdue) - Number(a.overdue)),
  };
}
