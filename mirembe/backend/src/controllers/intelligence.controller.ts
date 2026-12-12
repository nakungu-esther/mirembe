import type { Request, Response } from 'express';
import { currentOrgUser } from '../middleware/auth.js';
import { idParam } from '../validators/common.js';
import { caseQuestion, recommendationReviewBody, summaryCorrectionBody, taskUpdateBody } from '../validators/intelligence.validators.js';
import { created, ok, paged } from '../utils/http.js';
import { env } from '../config/env.js';
import { aiActivitySummary } from '../services/aiAudit.service.js';
import * as cases from '../services/caseIntelligence.service.js';
import * as recommendations from '../services/recommendation.service.js';
import * as impact from '../services/impactIntelligence.service.js';
import * as community from '../services/communityIntelligence.service.js';
import { listAutomationTasks, taskListQuery, updateAutomationTask } from '../services/workflow.service.js';

const id = (req: Request) => idParam.parse(req.params).id;

export const assistant = async (req: Request, res: Response) => {
  const question = caseQuestion.optional().parse(req.query.question);
  ok(res, await cases.caseAssistant(id(req), currentOrgUser(req), question));
};
export const memory = async (req: Request, res: Response) => {
  ok(res, await cases.caseMemory(id(req), currentOrgUser(req)));
};
export const summarise = async (req: Request, res: Response) => {
  created(res, await cases.createCaseSummary(id(req), currentOrgUser(req), req.header('accept-language') ?? undefined));
};
export const correctSummary = async (req: Request, res: Response) => {
  ok(res, await cases.correctCaseSummary(id(req), summaryCorrectionBody.parse(req.body).correctedText, currentOrgUser(req)));
};
export const recommend = async (req: Request, res: Response) => {
  created(res, await recommendations.recommendProviders(id(req), currentOrgUser(req)));
};
export const recommendationHistory = async (req: Request, res: Response) => {
  ok(res, await recommendations.listRecommendations(id(req), currentOrgUser(req)));
};
export const reviewRecommendation = async (req: Request, res: Response) => {
  ok(res, await recommendations.reviewRecommendation(id(req), recommendationReviewBody.parse(req.body), currentOrgUser(req)));
};
export const requestImpact = async (req: Request, res: Response) => {
  ok(res, await impact.requestImpact(id(req), currentOrgUser(req)));
};
export const gaps = async (req: Request, res: Response) => {
  ok(res, await community.serviceGaps(currentOrgUser(req)));
};
export const forecast = async (req: Request, res: Response) => {
  ok(res, await community.demandForecast(currentOrgUser(req)));
};
export const tasks = async (req: Request, res: Response) => {
  paged(res, await listAutomationTasks(taskListQuery.parse(req.query), currentOrgUser(req)));
};
export const updateTask = async (req: Request, res: Response) => {
  ok(res, await updateAutomationTask(id(req), taskUpdateBody.parse(req.body).status, currentOrgUser(req)));
};
export const adminStatus = async (_req: Request, res: Response) => {
  const activity = await aiActivitySummary();
  ok(res, {
    providerConfigured: env.aiConfigured,
    model: env.aiConfigured ? env.AI_MODEL : null,
    ...activity,
    note: 'Recommendations and case answers from records do not require a language model. Summaries stay empty until a provider is configured.',
  });
};
