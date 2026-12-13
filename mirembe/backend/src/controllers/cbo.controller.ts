import type { Request, Response } from 'express';
import * as reports from '../services/report.service.js';
import * as requests from '../services/supportRequest.service.js';
import { cboDashboard } from '../services/dashboard.service.js';
import { analytics } from '../services/analytics.service.js';
import { listCboInterventions } from '../services/intervention.service.js';
import { currentOrgUser } from '../middleware/auth.js';
import { idParam } from '../validators/common.js';
import { reportListQuery } from '../validators/report.validators.js';
import {
  interventionListQuery, createSupportRequestBody, dispatchReferralsBody, eligibleNgoQuery, informationReplyBody, ngoDirectoryQuery, supportRequestListQuery,
} from '../validators/supportRequest.validators.js';
import { created, ipOf, ok, paged } from '../utils/http.js';

const id = (req: Request) => idParam.parse(req.params).id;

export const dashboard = async (req: Request, res: Response) => { ok(res, await cboDashboard(currentOrgUser(req))); };
export const cboAnalytics = async (req: Request, res: Response) => { ok(res, await analytics({ kind: 'cbo', cboId: currentOrgUser(req).organizationId })); };
export const interventions = async (req: Request, res: Response) => { paged(res, await listCboInterventions(interventionListQuery.parse(req.query), currentOrgUser(req))); };

// Assigned reports (verified by administrators; CBOs never verify)
export const listReports = async (req: Request, res: Response) => {
  paged(res, await reports.listReports(reportListQuery.parse(req.query), { cboId: currentOrgUser(req).organizationId }));
};
export const getReport = async (req: Request, res: Response) => { ok(res, await reports.getReportForCbo(id(req), currentOrgUser(req))); };
export const acceptReport = async (req: Request, res: Response) => { ok(res, await reports.acceptReport(id(req), currentOrgUser(req), ipOf(req))); };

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
export const getNgo = async (req: Request, res: Response) => { ok(res, await requests.getNgoForCbo(id(req))); };
