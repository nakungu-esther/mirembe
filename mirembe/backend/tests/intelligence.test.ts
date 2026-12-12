import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { groundedSummary, parseSummaryOutput } from '../src/services/ai.service.js';
import { recordWorkflowEvent } from '../src/services/workflow.service.js';
import { api, bearer, createAdmin, createOrg, login, resetDb, supportRequestFor, verifiedCase } from './helpers.js';

async function member(type: 'CBO' | 'NGO') {
  const org = await createOrg(type, { district: 'Kampala', categories: type === 'NGO' ? ['FOOD'] : [] });
  return { ...org, token: await login(org.user.email) };
}

describe('Intelligence', () => {
  let adminToken: string;
  let cbo: Awaited<ReturnType<typeof member>>;
  let other: Awaited<ReturnType<typeof member>>;
  let requestId: string;

  beforeAll(async () => {
    await resetDb();
    adminToken = await login((await createAdmin()).email);
    [cbo, other] = await Promise.all([member('CBO'), member('CBO')]);
    await member('NGO');
    const report = await verifiedCase(adminToken, cbo);
    requestId = (await supportRequestFor(report.id, cbo.token)).id;
  });

  it('stores one workflow event when the same key is recorded twice', async () => {
    const key = `test-event:${requestId}`;
    await recordWorkflowEvent(prisma, { type: 'SUPPORT_REQUEST_CREATED', idempotencyKey: key, organizationId: cbo.org.id, supportRequestId: requestId, actorId: cbo.user.id });
    await recordWorkflowEvent(prisma, { type: 'SUPPORT_REQUEST_CREATED', idempotencyKey: key, organizationId: cbo.org.id, supportRequestId: requestId, actorId: cbo.user.id });
    expect(await prisma.workflowEvent.count({ where: { idempotencyKey: key } })).toBe(1);
  });

  it('answers from the case and hides it from another organisation', async () => {
    const own = await api().get(`/api/cbo/support-requests/${requestId}/assistant`).query({ question: 'OUTSTANDING' }).set(bearer(cbo.token)).expect(200);
    expect(own.body.data.answer.text).toMatch(/no outcome has been confirmed/i);
    expect(own.body.data.facts.referenceNumber).toBeTruthy();
    expect(JSON.stringify(own.body.data)).not.toMatch(/reporter/i);
    await api().get(`/api/cbo/support-requests/${requestId}/assistant`).set(bearer(other.token)).expect(404);
  });

  it('stores a records-only summary when no language model is configured', async () => {
    const res = await api().post(`/api/cbo/support-requests/${requestId}/summary`).set(bearer(cbo.token)).expect(201);
    expect(res.body.data.summary).toBeNull();
    expect(res.body.data.status).toBe('UNAVAILABLE');
    expect(res.body.data.generatedBy).toBe('RECORDS');
    const logged = await prisma.aiInteraction.findFirst({ where: { purpose: 'CASE_SUMMARY', organizationId: cbo.org.id } });
    expect(logged?.status).toBe('UNAVAILABLE');
  });

  it('rejects a model reply that cites an id outside the case', () => {
    expect(parseSummaryOutput('not json')).toBeNull();
    const outside = JSON.stringify({ summary: 'Invented household', sourceIds: ['00000000-0000-4000-8000-000000000000'] });
    expect(groundedSummary(outside, [requestId])).toBeNull();
  });

  it('stores an explanation from the eligibility rules and does not let another CBO review it', async () => {
    const res = await api().post(`/api/cbo/support-requests/${requestId}/recommendations`).set(bearer(cbo.token)).expect(201);
    expect(res.body.data.note).toMatch(/does not send a referral/i);
    expect(res.body.data.items.length).toBeGreaterThan(0);
    {
      const row = res.body.data.items[0];
      expect(row.explanation.length).toBeGreaterThan(0);
      expect(row.source).toBe('DETERMINISTIC');
      await api().patch(`/api/cbo/recommendations/${row.id}`).set(bearer(other.token)).send({ feedback: 'NOT_HELPFUL' }).expect(404);
      await api().patch(`/api/cbo/recommendations/${row.id}`).set(bearer(cbo.token)).send({ selected: true }).expect(200);
      const saved = await prisma.recommendation.findUniqueOrThrow({ where: { id: row.id } });
      expect(saved.selected).toBe(true);
      expect(await prisma.referral.count({ where: { supportRequestId: requestId } })).toBe(0);
    }
  });

  it('returns impact definitions and an empty forecast when history is too short', async () => {
    const impact = await api().get(`/api/cbo/support-requests/${requestId}/impact`).set(bearer(cbo.token)).expect(200);
    expect(impact.body.data.requestedPeople).toBe(5);
    expect(impact.body.data.peopleSupported).toBeNull();
    expect(impact.body.data.definitions.peopleSupported).toMatch(/latest confirmed outcome/i);
    const forecast = await api().get('/api/cbo/demand-forecast').set(bearer(cbo.token)).expect(200);
    expect(forecast.body.data.items).toEqual([]);
    expect(forecast.body.data.limitation).toMatch(/fewer than three months/i);
    const status = await api().get('/api/admin/intelligence').set(bearer(adminToken)).expect(200);
    expect(status.body.data.providerConfigured).toBe(false);
    expect(status.body.data.model).toBeNull();
  });

  it('records a follow-up task when a referral is dispatched, once', async () => {
    const ngo = await member('NGO');
    await api().post(`/api/cbo/support-requests/${requestId}/referrals`).set(bearer(cbo.token)).send({ ngoIds: [ngo.org.id] }).expect(201);
    const tasks = await prisma.automationTask.findMany({ where: { supportRequestId: requestId, kind: 'FOLLOW_UP' } });
    expect(tasks).toHaveLength(1);
    const events = await prisma.workflowEvent.count({ where: { supportRequestId: requestId, type: 'REFERRAL_DISPATCHED' } });
    expect(events).toBe(1);
  });
});
