import type { Request, Response } from 'express';
import * as referrals from '../services/referral.service.js';
import * as interventions from '../services/intervention.service.js';
import { ngoDashboard } from '../services/dashboard.service.js';
import { analytics } from '../services/analytics.service.js';
import { currentOrgUser } from '../middleware/auth.js';
import { idParam } from '../validators/common.js';
import {
  acceptReferralBody, createInterventionBody, declineReferralBody, interventionListQuery, referralListQuery, requestInformationBody, updateInterventionBody,
} from '../validators/supportRequest.validators.js';
import { created, ipOf, ok, paged } from '../utils/http.js';

const id = (req: Request) => idParam.parse(req.params).id;

export const dashboard = async (req: Request, res: Response) => { ok(res, await ngoDashboard(currentOrgUser(req))); };
export const ngoAnalytics = async (req: Request, res: Response) => { ok(res, await analytics({ kind: 'ngo', ngoId: currentOrgUser(req).organizationId })); };

export const listReferrals = async (req: Request, res: Response) => { paged(res, await referrals.listReferrals(referralListQuery.parse(req.query), currentOrgUser(req))); };
export const getReferral = async (req: Request, res: Response) => { ok(res, await referrals.getReferral(id(req), currentOrgUser(req))); };

export const accept = async (req: Request, res: Response) => {
  const { note } = acceptReferralBody.parse(req.body ?? {});
  ok(res, await referrals.respond(id(req), { kind: 'accept', note }, currentOrgUser(req), ipOf(req)));
};
export const decline = async (req: Request, res: Response) => {
  const { reason } = declineReferralBody.parse(req.body);
  ok(res, await referrals.respond(id(req), { kind: 'decline', reason }, currentOrgUser(req), ipOf(req)));
};
export const requestInformation = async (req: Request, res: Response) => {
  const { message } = requestInformationBody.parse(req.body);
  ok(res, await referrals.respond(id(req), { kind: 'request-information', message }, currentOrgUser(req), ipOf(req)));
};

export const createIntervention = async (req: Request, res: Response) => {
  created(res, await interventions.createIntervention(id(req), createInterventionBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const listInterventions = async (req: Request, res: Response) => {
  paged(res, await interventions.listInterventions(interventionListQuery.parse(req.query), currentOrgUser(req)));
};
export const updateIntervention = async (req: Request, res: Response) => {
  ok(res, await interventions.updateIntervention(id(req), updateInterventionBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const getIntervention = async (req: Request, res: Response) => { ok(res, await interventions.getIntervention(id(req), currentOrgUser(req))); };
