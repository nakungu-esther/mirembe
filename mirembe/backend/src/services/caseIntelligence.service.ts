import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { notFound } from '../utils/errors.js';
import { caseProgress } from './caseProgress.service.js';
import { summariseFacts } from './ai.service.js';
import { eligibleNgos } from './supportRequest.service.js';
import type { OrgUser } from '../types/auth.js';

const caseSelect = {
  id: true, referenceNumber: true, title: true, description: true, category: true, district: true, subcounty: true,
  community: true, urgency: true, peopleAffected: true, requiredServices: true, status: true, responseDeadline: true, unresolvedReason: true,
  referrals: {
    orderBy: { createdAt: 'asc' as const },
    select: {
      id: true, status: true, declineReason: true, informationRequest: true,
      ngo: { select: { id: true, name: true } },
      intervention: { select: { id: true, status: true, progress: true, expectedCompletionDate: true } },
    },
  },
  outcomes: {
    orderBy: { createdAt: 'desc' as const },
    take: 5,
    select: { id: true, status: true, peopleSupported: true, remainingNeeds: true, assistanceReceived: true, createdAt: true },
  },
} satisfies Prisma.SupportRequestSelect;

async function loadCase(id: string, organizationId: string) {
  const request = await prisma.supportRequest.findFirst({ where: { id, cboId: organizationId }, select: caseSelect });
  if (!request) throw notFound('Support request');
  return request;
}

export type CaseFacts = ReturnType<typeof toFacts>;

function toFacts(request: Awaited<ReturnType<typeof loadCase>>) {
  const sourceIds = [
    request.id,
    ...request.referrals.flatMap((referral) => [referral.id, referral.intervention?.id].filter((id): id is string => !!id)),
    ...request.outcomes.map((outcome) => outcome.id),
  ];
  return {
    supportRequestId: request.id,
    referenceNumber: request.referenceNumber,
    title: request.title,
    description: request.description,
    category: request.category,
    district: request.district,
    subcounty: request.subcounty,
    community: request.community,
    urgency: request.urgency,
    peopleAffected: request.peopleAffected,
    requiredServices: request.requiredServices,
    status: request.status,
    responseDeadline: request.responseDeadline?.toISOString() ?? null,
    unresolvedReason: request.unresolvedReason,
    sourceIds,
    referrals: request.referrals.map((referral) => ({
      id: referral.id,
      providerId: referral.ngo.id,
      provider: referral.ngo.name,
      status: referral.status,
      declineReason: referral.declineReason,
      informationRequest: referral.informationRequest,
      intervention: referral.intervention && {
        id: referral.intervention.id,
        status: referral.intervention.status,
        progress: referral.intervention.progress,
        expectedCompletionDate: referral.intervention.expectedCompletionDate?.toISOString() ?? null,
      },
    })),
    outcomes: request.outcomes.map((outcome) => ({ ...outcome, createdAt: outcome.createdAt.toISOString() })),
  };
}

const QUESTIONS = [
  { id: 'OUTSTANDING', prompt: 'What support is still outstanding?' },
  { id: 'PENDING_RESPONSES', prompt: 'Which NGOs have not responded?' },
  { id: 'INCOMPLETE_INTERVENTIONS', prompt: 'Which interventions are incomplete?' },
  { id: 'ALTERNATIVES', prompt: 'What alternative providers could be considered?' },
  { id: 'FOLLOW_UPS', prompt: 'What should I follow up on today?' },
] as const;
export type CaseQuestion = (typeof QUESTIONS)[number]['id'];

function outstanding(facts: CaseFacts) {
  const latest = facts.outcomes[0];
  if (latest?.remainingNeeds) return `The latest confirmed outcome records remaining needs: ${latest.remainingNeeds}`;
  if (facts.outcomes.length === 0) return 'No outcome has been confirmed yet, so remaining need has not been recorded separately from the original request.';
  return 'The latest confirmed outcome does not record a remaining need.';
}

function pending(facts: CaseFacts) {
  const waiting = facts.referrals.filter((referral) => referral.status === 'PENDING' || referral.status === 'MORE_INFORMATION_REQUIRED');
  if (waiting.length === 0) return 'No referral is waiting on a provider response.';
  return waiting.map((referral) => `${referral.provider} (${referral.status === 'PENDING' ? 'no response yet' : 'asked for more information'})`).join('; ');
}

function incomplete(facts: CaseFacts) {
  const rows = facts.referrals.flatMap((referral) => {
    if (referral.status === 'ACCEPTED' && !referral.intervention) return [`${referral.provider} accepted and has not started an intervention`];
    if (referral.intervention && !['COMPLETED', 'UNSUCCESSFUL'].includes(referral.intervention.status)) {
      return [`${referral.provider}: intervention is ${referral.intervention.status.toLowerCase().replaceAll('_', ' ')}`];
    }
    return [];
  });
  return rows.length ? rows.join('; ') : 'No incomplete intervention is recorded.';
}

export async function caseAssistant(id: string, user: OrgUser, question?: CaseQuestion) {
  const request = await loadCase(id, user.organizationId);
  const facts = toFacts(request);
  let answer: { question: CaseQuestion; text: string; sourceIds: string[] } | null = null;
  if (question === 'ALTERNATIVES') {
    const matches = await eligibleNgos({ supportRequestId: id, availableOnly: false }, { cboId: user.organizationId });
    const open = matches.filter((match) => !match.alreadyReferred && match.score > 0).slice(0, 5);
    answer = {
      question,
      sourceIds: [facts.supportRequestId, ...open.map((match) => match.id)],
      text: open.length === 0
        ? 'No verified provider matched this request’s category and district under the current rules.'
        : open.map((match) => `${match.name}: ${match.reasons.join('. ')}`).join(' '),
    };
  } else if (question === 'FOLLOW_UPS') {
    const progress = caseProgress({
      status: request.status,
      responseDeadline: request.responseDeadline,
      referrals: request.referrals.map((referral) => ({ id: referral.id, status: referral.status, ngo: referral.ngo, intervention: referral.intervention })),
    });
    const due = progress.actions.filter((action) => action.overdue || action.kind === 'INFORMATION_NEEDED' || action.kind === 'AWAITING_RESPONSE');
    answer = {
      question,
      sourceIds: [facts.supportRequestId, ...due.map((action) => action.referralId)],
      text: due.length === 0 ? 'Nothing in the referral records is overdue or waiting on a response.' : due.map((action) => `${action.provider}: ${action.kind.toLowerCase().replaceAll('_', ' ')}`).join('; '),
    };
  } else if (question) {
    const text = { OUTSTANDING: outstanding(facts), PENDING_RESPONSES: pending(facts), INCOMPLETE_INTERVENTIONS: incomplete(facts) }[question];
    answer = { question, text, sourceIds: facts.sourceIds };
  }
  return { questions: QUESTIONS, facts, answer, advisory: 'Answers are read from this organisation’s case records. They do not change a referral, an intervention or the case status.' };
}

export async function caseMemory(id: string, user: OrgUser) {
  const facts = toFacts(await loadCase(id, user.organizationId));
  const [events, summaries] = await Promise.all([
    prisma.workflowEvent.findMany({
      where: { supportRequestId: id, organizationId: user.organizationId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, type: true, createdAt: true, referralId: true, actor: { select: { fullName: true, role: true } } },
    }),
    prisma.caseSummary.findMany({
      where: { supportRequestId: id, organizationId: user.organizationId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, summary: true, correctedText: true, generatedBy: true, model: true, sourceIds: true, createdAt: true },
    }),
  ]);
  return {
    referenceNumber: facts.referenceNumber,
    events,
    referrals: facts.referrals,
    outcomes: facts.outcomes,
    summaries: summaries.map((row) => ({ ...row, displayText: row.correctedText || row.summary })),
  };
}

export async function createCaseSummary(id: string, user: OrgUser, language?: string) {
  const facts = toFacts(await loadCase(id, user.organizationId));
  const generated = await summariseFacts(prisma, {
    actorId: user.id,
    organizationId: user.organizationId,
    purpose: 'CASE_SUMMARY',
    recordRefs: { supportRequestId: id, sourceIds: facts.sourceIds },
    facts,
    language,
  });
  const saved = await prisma.caseSummary.create({
    data: {
      supportRequestId: id,
      organizationId: user.organizationId,
      sourceIds: facts.sourceIds,
      facts,
      summary: generated.summary,
      generatedBy: generated.status === 'SUCCEEDED' ? 'AI' : 'RECORDS',
      model: generated.model,
    },
    select: { id: true, summary: true, generatedBy: true, model: true, sourceIds: true, createdAt: true },
  });
  return { ...saved, status: generated.status, facts, correctedText: null as string | null };
}

export async function correctCaseSummary(id: string, correctedText: string, user: OrgUser) {
  const existing = await prisma.caseSummary.findFirst({ where: { id, organizationId: user.organizationId }, select: { id: true } });
  if (!existing) throw notFound('Case summary');
  return prisma.caseSummary.update({
    where: { id },
    data: { correctedText, correctedById: user.id },
    select: { id: true, summary: true, correctedText: true, generatedBy: true },
  });
}
