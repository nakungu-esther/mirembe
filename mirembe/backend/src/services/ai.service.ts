import { z } from 'zod';
import { env } from '../config/env.js';
import type { Db } from '../lib/prisma.js';
import { logAiInteraction } from './aiAudit.service.js';
import { completeJson } from './aiProvider.service.js';
import { languageName, submissionLanguage } from '../i18n/languages.js';

export const summaryOutput = z.object({
  summary: z.string().trim().min(1).max(4000),
  sourceIds: z.array(z.guid()).max(40),
});

export function parseSummaryOutput(text: string) {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return null; }
  const result = summaryOutput.safeParse(parsed);
  return result.success ? result.data : null;
}

/** Accepts a summary only when every cited id was loaded for this case. */
export function groundedSummary(text: string, allowedIds: string[]) {
  const output = parseSummaryOutput(text);
  if (!output) return null;
  const allowed = new Set(allowedIds);
  return output.sourceIds.every((id) => allowed.has(id)) ? output : null;
}

/**
 * Asks the configured model to summarise facts that were already loaded for this caller.
 * Returns no prose when the provider is missing, fails, or returns ids that are not in the case.
 */
export async function summariseFacts(db: Db, input: {
  actorId: string;
  organizationId: string;
  purpose: string;
  recordRefs: { supportRequestId: string; sourceIds: string[] };
  facts: unknown;
  language?: string;
}) {
  const started = Date.now();
  const language = submissionLanguage(input.language);
  const languageLine = language === 'en'
    ? ''
    : ` Write the summary in ${languageName(language)}. Keep personal names, place names, dates, numbers and reference codes exactly as they appear. This is not a legal or medical translation.`;
  const provider = await completeJson(
    `You summarise only the JSON facts you are given about one social-support case. Do not add people, organisations, statistics, outcomes or locations that are not in the JSON. Return JSON with "summary" (plain text) and "sourceIds" (ids copied from the facts). If a fact is missing, say it is not recorded.${languageLine}`,
    input.facts,
  );
  const durationMs = Date.now() - started;
  if (!provider.configured || provider.error === 'UNAVAILABLE') {
    await logAiInteraction(db, { actorId: input.actorId, organizationId: input.organizationId, purpose: input.purpose, status: 'UNAVAILABLE', durationMs, recordRefs: input.recordRefs });
    return { summary: null as string | null, model: null as string | null, status: 'UNAVAILABLE' as const };
  }
  if (provider.error || !provider.text) {
    await logAiInteraction(db, { actorId: input.actorId, organizationId: input.organizationId, purpose: input.purpose, model: provider.model, status: 'FAILED', durationMs, recordRefs: input.recordRefs });
    return { summary: null, model: provider.model, status: 'FAILED' as const };
  }
  const output = groundedSummary(provider.text, input.recordRefs.sourceIds);
  if (!output) {
    await logAiInteraction(db, { actorId: input.actorId, organizationId: input.organizationId, purpose: input.purpose, model: provider.model, status: 'INVALID_OUTPUT', durationMs, recordRefs: input.recordRefs });
    return { summary: null, model: provider.model, status: 'INVALID_OUTPUT' as const };
  }
  await logAiInteraction(db, { actorId: input.actorId, organizationId: input.organizationId, purpose: input.purpose, model: provider.model, status: 'SUCCEEDED', durationMs, recordRefs: input.recordRefs });
  return { summary: output.summary, model: provider.model ?? env.AI_MODEL, status: 'SUCCEEDED' as const };
}
