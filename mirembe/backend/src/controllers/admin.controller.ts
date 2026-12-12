import type { Request, Response } from 'express';
import * as reports from '../services/report.service.js';
import * as orgs from '../services/organization.service.js';
import * as requests from '../services/supportRequest.service.js';
import * as users from '../services/user.service.js';
import * as settings from '../services/settings.service.js';
import { listAuditLogs, auditListQuery } from '../services/audit.service.js';
import { adminDashboard } from '../services/dashboard.service.js';
import { analytics, serviceCategoryOverview } from '../services/analytics.service.js';
import { currentUser } from '../middleware/auth.js';
import { idParam } from '../validators/common.js';
import { assignReportBody, reportListQuery, reviewReportBody } from '../validators/report.validators.js';
import { createUserBody, organizationListQuery, settingsBody, updateUserBody, userListQuery, verifyOrganizationBody } from '../validators/organization.validators.js';
import { adminReferralListQuery, eligibleNgoQuery, escalateBody, supportRequestListQuery } from '../validators/supportRequest.validators.js';
import { adminListReferrals } from '../services/referral.service.js';
import { created, ipOf, ok, paged } from '../utils/http.js';

const id = (req: Request) => idParam.parse(req.params).id;

export const dashboard = async (_req: Request, res: Response) => { ok(res, await adminDashboard()); };
export const serviceCategories = async (_req: Request, res: Response) => { ok(res, await serviceCategoryOverview()); };
export const platformAnalytics = async (_req: Request, res: Response) => { ok(res, await analytics({ kind: 'platform' })); };

// Reports
export const listReports = async (req: Request, res: Response) => { paged(res, await reports.listReports(reportListQuery.parse(req.query))); };
export const getReport = async (req: Request, res: Response) => { ok(res, await reports.getReportForAdmin(id(req))); };
export const reviewReport = async (req: Request, res: Response) => {
  ok(res, await reports.reviewReport(id(req), reviewReportBody.parse(req.body), currentUser(req), ipOf(req)));
};
export const assignReport = async (req: Request, res: Response) => {
  ok(res, await reports.assignReport(id(req), assignReportBody.parse(req.body), currentUser(req), ipOf(req)));
};

// Organisations
export const listOrganizations = async (req: Request, res: Response) => { paged(res, await orgs.adminListOrganizations(organizationListQuery.parse(req.query))); };
export const getOrganization = async (req: Request, res: Response) => { ok(res, await orgs.adminGetOrganization(id(req))); };
export const verifyOrganization = async (req: Request, res: Response) => {
  ok(res, await orgs.verifyOrganization(id(req), verifyOrganizationBody.parse(req.body), currentUser(req), ipOf(req)));
};

// Support requests, unresolved and escalation
export const listSupportRequests = async (req: Request, res: Response) => { paged(res, await requests.listSupportRequests(supportRequestListQuery.parse(req.query))); };
export const getSupportRequest = async (req: Request, res: Response) => { ok(res, await requests.getSupportRequest(id(req))); };
export const unresolvedRequests = async (_req: Request, res: Response) => { ok(res, await requests.listUnresolved()); };
export const alternativeNgos = async (req: Request, res: Response) => {
  const q = eligibleNgoQuery.parse({ ...req.query, supportRequestId: id(req) });
  ok(res, (await requests.eligibleNgos(q)).filter((n) => !n.alreadyReferred));
};
export const escalate = async (req: Request, res: Response) => {
  ok(res, await requests.escalate(id(req), escalateBody.parse(req.body), currentUser(req), ipOf(req)));
};

// Users, settings, audit
export const listUsers = async (req: Request, res: Response) => { paged(res, await users.listUsers(userListQuery.parse(req.query))); };
export const createUser = async (req: Request, res: Response) => { created(res, await users.createUser(createUserBody.parse(req.body), currentUser(req), ipOf(req))); };
export const updateUser = async (req: Request, res: Response) => { ok(res, await users.updateUser(id(req), updateUserBody.parse(req.body), currentUser(req), ipOf(req))); };
export const getSettings = async (_req: Request, res: Response) => { ok(res, await settings.getSettings()); };
export const updateSettings = async (req: Request, res: Response) => { ok(res, await settings.updateSettings(settingsBody.parse(req.body), currentUser(req).id)); };
export const auditLogs = async (req: Request, res: Response) => { paged(res, await listAuditLogs(auditListQuery.parse(req.query))); };

// Referral monitoring
export const listReferrals = async (req: Request, res: Response) => { const r = await adminListReferrals(adminReferralListQuery.parse(req.query)); res.json({ data: r.items, meta: r.meta }); };
