// Handlers for the CBO operational dashboard beyond the original case flow: referral tracking,
// interventions, outcomes, escalations, community intelligence, membership, staff, profile, compliance,
// and documents. Every handler runs behind authenticate + requireRole('CBO') + requireVerifiedOrg (or the
// equivalent for files), and each service scopes its queries to the caller's organisation.
import type { Request, Response } from 'express';
import { z } from 'zod';
import { CaseOutcomeStatus } from '@prisma/client';
import { currentOrgUser, currentUser } from '../middleware/auth.js';
import { idParam } from '../validators/common.js';
import { paginationQuery } from '../utils/pagination.js';
import { created, ipOf, ok, paged } from '../utils/http.js';
import * as cases from '../services/cboCase.service.js';
import * as interventions from '../services/intervention.service.js';
import * as needs from '../services/needs.service.js';
import * as membership from '../services/membership.service.js';
import * as staff from '../services/staff.service.js';
import * as compliance from '../services/compliance.service.js';
import * as files from '../services/file.service.js';
import * as stats from '../services/statistics.service.js';
import * as reports from '../services/report.service.js';
import { updateProfileSections } from '../services/organization.service.js';
import { referralListQuery } from '../validators/supportRequest.validators.js';
import { publicStatisticListQuery } from '../validators/statistics.validators.js';
import {
  acceptInvitationBody, adminVerifyReportBody, cancelReferralBody, caseOutcomeBody, complianceBody, complianceListQuery, complianceReviewBody,
  complianceUpdateBody, escalationListQuery, escalationNoteBody, fileListQuery, invitationTokenParam, inviteBody, membershipDecisionBody,
  membershipListQuery, needsAssessmentBody, needsAssessmentUpdateBody, needsListQuery, profileSectionsBody, publicMembershipBody,
  recordMembershipBody, requestUpdateBody, staffUpdateBody, uploadQuery,
} from '../validators/cbo.validators.js';

const id = (req: Request) => idParam.parse(req.params).id;
const scope = (req: Request) => ({ organizationId: currentOrgUser(req).organizationId });

// ---- Referral tracking ----
const cboReferralQuery = referralListQuery.extend({ search: z.string().trim().max(100).optional() });
export const listReferrals = async (req: Request, res: Response) => { paged(res, await cases.listCboReferrals(cboReferralQuery.parse(req.query), currentOrgUser(req))); };
export const getReferral = async (req: Request, res: Response) => { ok(res, await cases.getCboReferral(id(req), currentOrgUser(req))); };
export const cancelReferral = async (req: Request, res: Response) => {
  ok(res, await cases.cancelReferral(id(req), cancelReferralBody.parse(req.body).reason, currentOrgUser(req), ipOf(req)));
};

// ---- Interventions (read-only for the CBO, plus update requests) ----
export const getIntervention = async (req: Request, res: Response) => { ok(res, await interventions.getCboIntervention(id(req), currentOrgUser(req))); };
export const requestInterventionUpdate = async (req: Request, res: Response) => {
  ok(res, await interventions.requestInterventionUpdate(id(req), requestUpdateBody.parse(req.body).message, currentOrgUser(req), ipOf(req)));
};

// ---- Outcomes and escalations ----
const outcomeListQuery = z.object({ ...paginationQuery, status: z.enum(CaseOutcomeStatus).optional(), search: z.string().trim().max(100).optional() });
export const recordOutcome = async (req: Request, res: Response) => {
  created(res, await cases.recordOutcome(id(req), caseOutcomeBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const listOutcomes = async (req: Request, res: Response) => { paged(res, await cases.listOutcomes(outcomeListQuery.parse(req.query), currentOrgUser(req))); };
export const getOutcome = async (req: Request, res: Response) => { ok(res, await cases.getOutcome(id(req), currentOrgUser(req))); };
export const listEscalations = async (req: Request, res: Response) => {
  const r = await cases.listEscalations(escalationListQuery.parse(req.query), currentOrgUser(req));
  res.json({ data: r.items, meta: { ...r.meta, counts: r.counts } });
};
export const addEscalationNote = async (req: Request, res: Response) => {
  created(res, await cases.addEscalationNote(id(req), escalationNoteBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};

// ---- Community intelligence ----
export const statisticsOverview = async (_req: Request, res: Response) => { ok(res, await stats.publicStatisticsOverview()); };
export const statisticsList = async (req: Request, res: Response) => { paged(res, await stats.listPublicStatistics(publicStatisticListQuery.parse(req.query))); };
export const statisticGet = async (req: Request, res: Response) => { ok(res, await stats.getPublicStatistic(id(req))); };
export const platformImpact = async (_req: Request, res: Response) => { ok(res, await stats.platformImpact()); };
export const listAssessments = async (req: Request, res: Response) => {
  const r = await needs.listAssessments(needsListQuery.parse(req.query), currentOrgUser(req));
  res.json({ data: r.items, meta: r.meta, disclaimer: r.disclaimer });
};
export const getAssessment = async (req: Request, res: Response) => { ok(res, await needs.getAssessment(id(req), currentOrgUser(req))); };
export const createAssessment = async (req: Request, res: Response) => {
  created(res, await needs.createAssessment(needsAssessmentBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const updateAssessment = async (req: Request, res: Response) => {
  ok(res, await needs.updateAssessment(id(req), needsAssessmentUpdateBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const archiveAssessment = async (req: Request, res: Response) => { ok(res, await needs.archiveAssessment(id(req), currentOrgUser(req), ipOf(req))); };
export const trends = async (req: Request, res: Response) => { ok(res, await needs.communityTrends(currentOrgUser(req))); };

// ---- Membership ----
export const listMembership = async (req: Request, res: Response) => { paged(res, await membership.listApplications(membershipListQuery.parse(req.query), currentOrgUser(req))); };
export const getMembership = async (req: Request, res: Response) => { ok(res, await membership.getApplication(id(req), currentOrgUser(req))); };
export const recordMembership = async (req: Request, res: Response) => {
  created(res, await membership.recordApplication(recordMembershipBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const decideMembership = async (req: Request, res: Response) => {
  ok(res, await membership.decide(id(req), membershipDecisionBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
/** Public: apply to a verified CBO. */
export const applyForMembership = async (req: Request, res: Response) => {
  created(res, await membership.submitPublicApplication(id(req), publicMembershipBody.parse(req.body), ipOf(req)));
};

// ---- Organisation users ----
export const listStaff = async (req: Request, res: Response) => { ok(res, await staff.listStaff(currentOrgUser(req))); };
export const getStaff = async (req: Request, res: Response) => { ok(res, await staff.getStaffMember(id(req), currentOrgUser(req))); };
export const invite = async (req: Request, res: Response) => { created(res, await staff.invite(inviteBody.parse(req.body), currentOrgUser(req), ipOf(req))); };
export const revokeInvitation = async (req: Request, res: Response) => {
  await staff.revokeInvitation(id(req), currentOrgUser(req), ipOf(req));
  res.status(204).end();
};
export const updateStaff = async (req: Request, res: Response) => { ok(res, await staff.updateStaff(id(req), staffUpdateBody.parse(req.body), currentOrgUser(req), ipOf(req))); };
/** Public (the invitee has no account yet): look up and accept an invitation by its token. */
export const describeInvitation = async (req: Request, res: Response) => { ok(res, await staff.describeInvitation(invitationTokenParam.parse(req.params).token)); };
export const acceptInvitation = async (req: Request, res: Response) => {
  created(res, await staff.acceptInvitation(invitationTokenParam.parse(req.params).token, acceptInvitationBody.parse(req.body), ipOf(req)));
};

// ---- Organisation profile ----
export const updateProfile = async (req: Request, res: Response) => { ok(res, await updateProfileSections(profileSectionsBody.parse(req.body), currentOrgUser(req), ipOf(req))); };

// ---- Compliance ----
export const listCompliance = async (req: Request, res: Response) => {
  const r = await compliance.listReports(complianceListQuery.parse(req.query), scope(req));
  res.json({ data: r.items, meta: r.meta, notice: r.notice });
};
export const getCompliance = async (req: Request, res: Response) => { ok(res, await compliance.getReport(id(req), scope(req))); };
export const createCompliance = async (req: Request, res: Response) => { created(res, await compliance.createReport(complianceBody.parse(req.body), currentOrgUser(req), ipOf(req))); };
export const updateCompliance = async (req: Request, res: Response) => {
  ok(res, await compliance.updateReport(id(req), complianceUpdateBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const complianceReminders = async (req: Request, res: Response) => { ok(res, await compliance.complianceReminders(currentOrgUser(req))); };
// Administrators
export const adminListCompliance = async (req: Request, res: Response) => {
  const r = await compliance.listReports(complianceListQuery.parse(req.query), {});
  res.json({ data: r.items, meta: r.meta, notice: r.notice });
};
export const adminGetCompliance = async (req: Request, res: Response) => { ok(res, await compliance.getReport(id(req), {})); };
export const adminReviewCompliance = async (req: Request, res: Response) => {
  ok(res, await compliance.reviewReport(id(req), complianceReviewBody.parse(req.body), currentUser(req), ipOf(req)));
};
export const adminVerifyReport = async (req: Request, res: Response) => {
  ok(res, await reports.verifyReport(id(req), adminVerifyReportBody.parse(req.body), currentUser(req), ipOf(req)));
};

// ---- Documents ----
export const upload = async (req: Request, res: Response) => {
  const q = uploadQuery.parse(req.query);
  created(res, await files.saveUpload({ body: req.body, name: q.name, purpose: q.purpose, label: q.label }, currentOrgUser(req), ipOf(req)));
};
export const listFiles = async (req: Request, res: Response) => { ok(res, await files.listOwnFiles(currentOrgUser(req), fileListQuery.parse(req.query).purpose)); };
export const download = async (req: Request, res: Response) => {
  const { file, fullPath } = await files.openFile(id(req), currentUser(req), ipOf(req));
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.originalName)}"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(fullPath);
};
export const removeFile = async (req: Request, res: Response) => {
  await files.removeOwnFile(id(req), currentOrgUser(req), ipOf(req));
  res.status(204).end();
};
