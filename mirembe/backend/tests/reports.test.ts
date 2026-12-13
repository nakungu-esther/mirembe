import { beforeEach, describe, expect, it } from 'vitest';
import { api, resetDb, validReport } from './helpers.js';
import { prisma } from '../src/lib/prisma.js';
import { nextReference, formatReference } from '../src/utils/reference.js';

beforeEach(resetDb);

describe('Reference numbers', () => {
  it('formats as PREFIX-YEAR-00001', () => {
    expect(formatReference('MIR-2026', 1)).toBe('MIR-2026-00001');
    expect(formatReference('MIR-2026', 123456)).toBe('MIR-2026-123456');
  });

  it('increments per year and never repeats under concurrency', async () => {
    const year = new Date().getUTCFullYear();
    const refs = await Promise.all(Array.from({ length: 25 }, () => nextReference(prisma, 'MIR')));
    expect(new Set(refs).size).toBe(25);
    expect(refs.sort()).toContain(`MIR-${year}-00001`);
    expect(refs).toContain(`MIR-${year}-00025`);
  });

  it('keeps separate counters per prefix', async () => {
    const year = new Date().getUTCFullYear();
    await nextReference(prisma, 'MIR');
    expect(await nextReference(prisma, 'REQ')).toBe(`REQ-${year}-00001`);
  });
});

describe('POST /api/reports (public submission)', () => {
  it('accepts a report without an account and returns a reference number', async () => {
    const res = await api().post('/api/reports').send({ ...validReport, reporterName: 'A neighbour', reporterContact: '+256700000000' }).expect(201);
    expect(res.body.data.referenceNumber).toMatch(/^MIR-\d{4}-00001$/);
    expect(res.body.data.status).toBe('SUBMITTED');

    const stored = await prisma.publicReport.findUniqueOrThrow({ where: { referenceNumber: res.body.data.referenceNumber } });
    expect(stored.reporterContact).toBe('+256700000000');
    expect(stored.consentToShare).toBe(true);
    expect(stored.urgency).toBe('MEDIUM');
    expect(stored.trackingCodeHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.trackingCodeHash).not.toBe(res.body.data.trackingCode);
    expect(await prisma.auditLog.count({ where: { action: 'report.submitted' } })).toBe(1);
  });

  it('gives each report its own sequential reference', async () => {
    const a = await api().post('/api/reports').send(validReport).expect(201);
    const b = await api().post('/api/reports').send(validReport).expect(201);
    expect(a.body.data.referenceNumber).not.toBe(b.body.data.referenceNumber);
    expect(b.body.data.referenceNumber.endsWith('00002')).toBe(true);
  });

  it('rejects invalid input with field-level errors', async () => {
    const res = await api().post('/api/reports').send({ ...validReport, description: 'too short', peopleAffected: 0 }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['description', 'peopleAffected']));
  });

  it('rejects submissions that fill the honeypot field', async () => {
    await api().post('/api/reports').send({ ...validReport, website: 'http://spam.example' }).expect(400);
  });

  it('ignores attempts to set internal fields', async () => {
    const res = await api().post('/api/reports').send({ ...validReport, status: 'VERIFIED', assignedCboId: 'x' }).expect(201);
    const stored = await prisma.publicReport.findUniqueOrThrow({ where: { referenceNumber: res.body.data.referenceNumber } });
    expect(stored.status).toBe('SUBMITTED');
    expect(stored.assignedCboId).toBeNull();
  });
});

describe('GET /api/reports/track/:reference', () => {
  it('exposes only the limited public status', async () => {
    const { body } = await api().post('/api/reports').send({ ...validReport, reporterName: 'Secret Name', reporterContact: '0700' }).expect(201);
    await api().get(`/api/reports/track/${body.data.referenceNumber}`).expect(404);
    const res = await api().get(`/api/reports/track/${body.data.referenceNumber.toLowerCase()}`).query({ code: body.data.trackingCode }).expect(200);
    expect(Object.keys(res.body.data).sort()).toEqual(['acceptedBy', 'category', 'description', 'district', 'lastUpdatedAt', 'name', 'referenceNumber', 'stage', 'submittedAt']);
    expect(res.body.data.stage).toBe('Received');
    expect(res.body.data.name).toBe('Secret Name');
    expect(JSON.stringify(res.body)).not.toContain('0700');
    expect(JSON.stringify(res.body)).not.toContain(validReport.description);
  });

  it('returns 404 for unknown references and 400 for malformed ones', async () => {
    await api().get('/api/reports/track/MIR-2026-99999').expect(404);
    await api().get('/api/reports/track/not-a-ref').expect(400);
  });
});
