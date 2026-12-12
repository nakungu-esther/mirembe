import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { api, bearer, createAdmin, createOrg, login, supportRequestFor, verifiedCase } from './helpers.js';

async function member(type: 'CBO' | 'NGO') {
  const org = await createOrg(type);
  return { ...org, token: await login(org.user.email) };
}
let cbo: Awaited<ReturnType<typeof member>>;
let otherCbo: Awaited<ReturnType<typeof member>>;
let ngo: Awaited<ReturnType<typeof member>>;
let otherNgo: Awaited<ReturnType<typeof member>>;
let serviceId: string;
let otherServiceId: string;
const path = '/api/cbo/direct-referrals';
const ngoPath = '/api/ngo/referrals';

beforeAll(async () => {
  [cbo, otherCbo, ngo, otherNgo] = await Promise.all([member('CBO'), member('CBO'), member('NGO'), member('NGO')]);
  serviceId = (await prisma.service.findFirstOrThrow({ where: { organizationId: ngo.org.id } })).id;
  otherServiceId = (await prisma.service.findFirstOrThrow({ where: { organizationId: otherNgo.org.id } })).id;
});
const payload = () => ({
  caseReference: 'case-' + randomUUID(), category: 'FOOD', ngoId: ngo.org.id, serviceId,
  reason: 'Household needs short-term food assistance.', needDescription: 'A household needs food assistance for the next two weeks.',
  district: 'Kampala', subcounty: 'Kawempe', community: 'Makerere', urgency: 'HIGH',
  peopleAffected: 4, preferredDate: '2027-01-15', consent: true, message: 'Please confirm your availability.',
});
const post = (input: object, token = cbo.token) => api().post(path).set(bearer(token)).send(input);
const rows = (body: { data: { id: string }[] }) => body.data.map((item) => item.id);

describe('Direct NGO referrals', () => {
  it('creates no support request, enforces consent and service ownership, and rejects concurrent duplicates', async () => {
    const input = payload();
    const previous = await prisma.supportRequest.count();
    await post({ ...input, consent: false }).expect(400);
    await post({ ...input, serviceId: otherServiceId }).expect(400);
    const responses = await Promise.all([post(input), post({ ...input, caseReference: input.caseReference.toUpperCase() })]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const id = responses.find((response) => response.status === 201)!.body.data.id;
    expect(await prisma.supportRequest.count()).toBe(previous);
    expect(await prisma.referral.findUniqueOrThrow({ where: { id } })).toMatchObject({
      origin: 'DIRECT_REFERRAL', supportRequestId: null, cboId: cbo.org.id, ngoId: ngo.org.id, serviceId, consentedAt: expect.any(Date),
    });
    const directory = await api().get(path + '/providers?category=FOOD').set(bearer(cbo.token)).expect(200);
    expect(rows(directory.body)).toContain(ngo.org.id);
    await api().get(path + '/' + id).set(bearer(otherCbo.token)).expect(404);
    await api().post(path + '/' + id + '/follow-ups').set(bearer(otherCbo.token)).send({ message: 'Outside CBO tries to write.' }).expect(404);
    await api().get(ngoPath + '/' + id).set(bearer(otherNgo.token)).expect(404);
    await api().patch(ngoPath + '/' + id + '/accept').set(bearer(otherNgo.token)).send({}).expect(404);
    await api().patch(ngoPath + '/' + id + '/accept').set(bearer(cbo.token)).send({}).expect(403);
    const list = await api().get('/api/cbo/referrals').set(bearer(cbo.token)).expect(200);
    expect(rows(list.body)).not.toContain(id);
    const inbox = await api().get(ngoPath + '?category=FOOD').set(bearer(ngo.token)).expect(200);
    expect(rows(inbox.body)).toContain(id);
  });

  it('shares only consented, owned documents and revokes access on withdrawal', async () => {
    const upload = async (token: string) => (await api().post('/api/files?purpose=DIRECT_REFERRAL&name=consent.pdf')
      .set(bearer(token)).set('Content-Type', 'application/octet-stream').send(Buffer.from('%PDF-1.7\n%%EOF\n')).expect(201)).body.data.id as string;
    const doc = await upload(cbo.token);
    const foreign = await upload(otherCbo.token);
    await post({ ...payload(), documentIds: [foreign] }).expect(400);
    await api().get('/api/files/' + doc).set(bearer(ngo.token)).expect(404);
    const sent = await post({ ...payload(), documentIds: [doc] }).expect(201);
    const id = sent.body.data.id;
    await api().get('/api/files/' + doc).set(bearer(ngo.token)).expect(200);
    await api().get('/api/files/' + doc).set(bearer(otherNgo.token)).expect(404);
    await api().patch('/api/cbo/referrals/' + id + '/cancel').set(bearer(cbo.token)).send({ reason: 'Consent was withdrawn by the household.' }).expect(200);
    await api().get('/api/files/' + doc).set(bearer(ngo.token)).expect(404);
  });

  it('tracks follow-ups, an independent alternative, and an NGO-owned intervention with audit history', async () => {
    const input = payload();
    const sent = await post(input).expect(201);
    const id = sent.body.data.id;
    const alternativeInput = { ...input, ngoId: otherNgo.org.id, serviceId: otherServiceId, alternativeForId: id };
    await post(alternativeInput).expect(409);
    await api().patch(ngoPath + '/' + id + '/request-information').set(bearer(ngo.token)).send({ message: 'When is the household available?' }).expect(200);
    await api().post(path + '/' + id + '/follow-ups').set(bearer(cbo.token)).send({ message: 'They are available on Monday.' }).expect(201);
    const detail = await api().get(ngoPath + '/' + id).set(bearer(ngo.token)).expect(200);
    expect(detail.body.data).toMatchObject({ origin: 'DIRECT_REFERRAL', supportRequest: null, status: 'PENDING', followUps: [{ message: 'They are available on Monday.' }] });
    await api().patch(ngoPath + '/' + id + '/decline').set(bearer(ngo.token)).send({ reason: 'We have no remaining capacity.' }).expect(200);
    await post(alternativeInput, otherCbo.token).expect(404);
    const alternative = (await post(alternativeInput).expect(201)).body.data.id;
    await api().patch(ngoPath + '/' + alternative + '/accept').set(bearer(otherNgo.token)).send({}).expect(200);
    const intervention = await api().post(ngoPath + '/' + alternative + '/interventions').set(bearer(otherNgo.token))
      .send({ assistanceProvided: 'Food delivery', status: 'IN_PROGRESS', progress: 10 }).expect(201);
    const interventionId = intervention.body.data.id;
    await api().patch('/api/ngo/interventions/' + interventionId).set(bearer(ngo.token)).send({ note: 'Unauthorised edit.' }).expect(404);
    await api().patch('/api/ngo/interventions/' + interventionId).set(bearer(cbo.token)).send({ note: 'Unauthorised edit.' }).expect(403);
    await api().patch('/api/ngo/interventions/' + interventionId).set(bearer(otherNgo.token))
      .send({ note: 'Food was delivered.', status: 'COMPLETED', outcome: 'The household received a food parcel.' }).expect(200);
    expect(await prisma.referral.findUniqueOrThrow({ where: { id: alternative } })).toMatchObject({ status: 'ACCEPTED', alternativeForId: id });
    const history = (await api().get(path + '/' + id).set(bearer(cbo.token)).expect(200)).body.data.history;
    expect(history.map((entry: { action: string }) => entry.action)).toEqual(expect.arrayContaining([
      'referral.direct_created', 'referral.request_information', 'referral.information_provided', 'referral.decline', 'referral.alternative_sent',
    ]));
  });
});

it('dispatches one coordinated request to multiple NGOs and keeps their responses independent', async () => {
  const adminToken = await login((await createAdmin()).email);
  const report = await verifiedCase(adminToken, cbo);
  const request = await supportRequestFor(report.id, cbo.token);
  const dispatch = '/api/cbo/support-requests/' + request.id + '/referrals';
  await api().post(dispatch).set(bearer(cbo.token)).send({ ngoIds: [ngo.org.id, otherNgo.org.id] }).expect(201);
  await api().post(dispatch).set(bearer(cbo.token)).send({ ngoIds: [ngo.org.id] }).expect(409);
  const first = await prisma.referral.findFirstOrThrow({ where: { supportRequestId: request.id, ngoId: ngo.org.id } });
  const second = await prisma.referral.findFirstOrThrow({ where: { supportRequestId: request.id, ngoId: otherNgo.org.id } });
  expect(first.origin).toBe('SUPPORT_REQUEST');
  expect(second.origin).toBe('SUPPORT_REQUEST');
  await api().patch(ngoPath + '/' + first.id + '/accept').set(bearer(ngo.token)).send({}).expect(200);
  expect((await prisma.referral.findUniqueOrThrow({ where: { id: second.id } })).status).toBe('PENDING');
  await api().patch(ngoPath + '/' + second.id + '/decline').set(bearer(otherNgo.token)).send({ reason: 'The service is currently full.' }).expect(200);
  expect((await prisma.referral.findUniqueOrThrow({ where: { id: first.id } })).status).toBe('ACCEPTED');
  expect(rows((await api().get(path).set(bearer(cbo.token)).expect(200)).body)).not.toContain(first.id);
});
