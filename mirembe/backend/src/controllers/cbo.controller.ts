import type { Request, Response } from 'express';
import * as reports from '../services/report.service.js';
import * as requests from '../services/supportRequest.service.js';
import { cboDashboard } from '../services/dashboard.service.js';
import { analytics } from '../services/analytics.service.js';
import { listCboInterventions } from '../services/intervention.service.js';
import { currentOrgUser } from '../middleware/auth.js';
import { idParam } from '../validators/common.js';
import { cboReportListQuery, cboReportVisibilityBody, editAssignedReportBody, verifyCaseBody } from '../validators/report.validators.js';
import {
  interventionListQuery, createSupportRequestBody, dispatchReferralsBody, eligibleNgoQuery, informationReplyBody, ngoDirectoryQuery, outcomeBody, supportRequestListQuery,
} from '../validators/supportRequest.validators.js';
import { created, ipOf, ok, paged } from '../utils/http.js';

const id = (req: Request) => idParam.parse(req.params).id;

export const dashboard = async (req: Request, res: Response) => { ok(res, await cboDashboard(currentOrgUser(req))); };
export const cboAnalytics = async (req: Request, res: Response) => { ok(res, await analytics({ kind: 'cbo', cboId: currentOrgUser(req).organizationId })); };
export const interventions = async (req: Request, res: Response) => { paged(res, await listCboInterventions(interventionListQuery.parse(req.query), currentOrgUser(req))); };

// Assigned reports and verification
export const listReports = async (req: Request, res: Response) => {
  const { visibility, ...query } = cboReportListQuery.parse(req.query);
  paged(res, await reports.listReports(query, { cboId: currentOrgUser(req).organizationId, visibility }));
};
export const getReport = async (req: Request, res: Response) => { ok(res, await reports.getReportForCbo(id(req), currentOrgUser(req))); };
export const editReport = async (req: Request, res: Response) => {
  ok(res, await reports.editAssignedReport(id(req), editAssignedReportBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const updateReportVisibility = async (req: Request, res: Response) => {
  const { visibility } = cboReportVisibilityBody.parse(req.body);
  ok(res, await reports.setAssignedReportVisibility(id(req), visibility, currentOrgUser(req), ipOf(req)));
};
export const verifyCase = async (req: Request, res: Response) => {
  created(res, await reports.verifyCase(id(req), verifyCaseBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};

// Support requests
export const createSupportRequest = async (req: Request, res: Response) => {
  created(res, await requests.createSupportRequest(createSupportRequestBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const listSupportRequests = async (req: Request, res: Response) => {
  paged(res, await requests.listSupportRequests(supportRequestListQuery.parse(req.query), { cboId: currentOrgUser(req).organizationId }));
};
export const getSupportRequest = async (req: Request, res: Response) => {
  ok(res, await requests.getSupportRequest(id(req), { cboId: currentOrgUser(req).organizationId }));
};
export const confirmOutcome = async (req: Request, res: Response) => {
  ok(res, await requests.confirmOutcome(id(req), outcomeBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};

// NGO search and multi-NGO referrals
export const ngoDirectory = async (req: Request, res: Response) => { paged(res, await requests.ngoDirectory(ngoDirectoryQuery.parse(req.query))); };
export const eligibleNgos = async (req: Request, res: Response) => {
  ok(res, await requests.eligibleNgos(eligibleNgoQuery.parse(req.query), { cboId: currentOrgUser(req).organizationId }));
};
export const dispatchReferrals = async (req: Request, res: Response) => {
  const { ngoIds } = dispatchReferralsBody.parse(req.body);
  created(res, await requests.dispatchReferrals(id(req), ngoIds, currentOrgUser(req), ipOf(req)));
};
export const listReferrals = async (req: Request, res: Response) => { ok(res, await requests.listReferralsForRequest(id(req), currentOrgUser(req))); };
export const replyToInformationRequest = async (req: Request, res: Response) => {
  const { message } = informationReplyBody.parse(req.body);
  ok(res, await requests.replyToInformationRequest(id(req), message, currentOrgUser(req), ipOf(req)));
};
