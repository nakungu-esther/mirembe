import { describe, expect, it } from 'vitest';
import { deriveRequestStatus, type StatusInput } from '../src/services/requestStatus.js';

type Ref = StatusInput['referrals'][number];
const ref = (status: Ref['status'], intervention?: NonNullable<Ref['intervention']>['status']): Ref => ({ status, intervention: intervention ? { status: intervention } : null });
const input = (referrals: Ref[], extra: Partial<StatusInput> = {}): StatusInput => ({
  status: 'DISPATCHED', escalatedAt: null, responseDeadline: new Date(Date.now() + 3600_000), referrals, ...extra,
});

describe('deriveRequestStatus', () => {
  it('stays DISPATCHED while NGOs have not answered', () => {
    expect(deriveRequestStatus(input([ref('PENDING'), ref('MORE_INFORMATION_REQUIRED')])).status).toBe('DISPATCHED');
  });

  it('is PARTIALLY_ACCEPTED when one accepts and others are still deciding', () => {
    expect(deriveRequestStatus(input([ref('ACCEPTED'), ref('PENDING'), ref('DECLINED')])).status).toBe('PARTIALLY_ACCEPTED');
  });

  it('is ACCEPTED when nobody is still deciding and at least one accepted', () => {
    expect(deriveRequestStatus(input([ref('ACCEPTED'), ref('DECLINED')])).status).toBe('ACCEPTED');
  });

  it('is IN_PROGRESS once an accepted referral has active work', () => {
    expect(deriveRequestStatus(input([ref('ACCEPTED', 'IN_PROGRESS'), ref('PENDING')])).status).toBe('IN_PROGRESS');
  });

  it('flags UNRESOLVED when every NGO declines', () => {
    expect(deriveRequestStatus(input([ref('DECLINED'), ref('DECLINED')]))).toEqual({ status: 'UNRESOLVED', unresolvedReason: 'ALL_DECLINED' });
  });

  it('ignores cancelled referrals when judging "all declined"', () => {
    expect(deriveRequestStatus(input([ref('DECLINED'), ref('CANCELLED')])).status).toBe('UNRESOLVED');
  });

  it('flags UNRESOLVED when the response window passes without acceptance', () => {
    const past = input([ref('PENDING'), ref('DECLINED')], { responseDeadline: new Date(Date.now() - 1000) });
    expect(deriveRequestStatus(past)).toEqual({ status: 'UNRESOLVED', unresolvedReason: 'NO_RESPONSE' });
  });

  it('does not flag an overdue request that someone already accepted', () => {
    const past = input([ref('ACCEPTED'), ref('PENDING')], { responseDeadline: new Date(Date.now() - 1000) });
    expect(deriveRequestStatus(past).status).toBe('PARTIALLY_ACCEPTED');
  });

  it('flags UNRESOLVED when every accepted intervention was unsuccessful', () => {
    expect(deriveRequestStatus(input([ref('ACCEPTED', 'UNSUCCESSFUL'), ref('DECLINED')]))).toEqual({ status: 'UNRESOLVED', unresolvedReason: 'INTERVENTIONS_UNSUCCESSFUL' });
  });

  it('keeps an escalated request ESCALATED until an NGO accepts', () => {
    const escalatedAt = new Date();
    expect(deriveRequestStatus(input([ref('DECLINED'), ref('PENDING')], { status: 'ESCALATED', escalatedAt })).status).toBe('ESCALATED');
    expect(deriveRequestStatus(input([ref('DECLINED'), ref('ACCEPTED')], { status: 'ESCALATED', escalatedAt })).status).toBe('ACCEPTED');
  });

  it('never changes RESOLVED or CLOSED automatically', () => {
    expect(deriveRequestStatus(input([ref('DECLINED')], { status: 'RESOLVED' })).status).toBe('RESOLVED');
    expect(deriveRequestStatus(input([ref('DECLINED')], { status: 'CLOSED' })).status).toBe('CLOSED');
  });

  it('is OPEN before anything is dispatched', () => {
    expect(deriveRequestStatus(input([], { status: 'OPEN', responseDeadline: null })).status).toBe('OPEN');
  });
});
