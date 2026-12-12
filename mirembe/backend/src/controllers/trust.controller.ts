import type { Request, Response } from 'express';
import { currentUser } from '../middleware/auth.js';
import { idParam } from '../validators/common.js';
import { alertDecisionBody, alertListQuery, complaintBody, complaintDecisionBody, complaintListQuery, operationalBody, representativeBody } from '../validators/trust.validators.js';
import * as trust from '../services/trust.service.js';
import { created, ipOf, ok, paged } from '../utils/http.js';

const id = (req: Request) => idParam.parse(req.params).id;

export const listAlerts = async (req: Request, res: Response) => { paged(res, await trust.listAlerts(alertListQuery.parse(req.query))); };
export const decideAlert = async (req: Request, res: Response) => { ok(res, await trust.decideAlert(id(req), alertDecisionBody.parse(req.body), currentUser(req), ipOf(req))); };
export const listComplaints = async (req: Request, res: Response) => { paged(res, await trust.listComplaints(complaintListQuery.parse(req.query))); };
export const getComplaint = async (req: Request, res: Response) => { ok(res, await trust.getComplaint(id(req))); };
export const decideComplaint = async (req: Request, res: Response) => { ok(res, await trust.decideComplaint(id(req), complaintDecisionBody.parse(req.body), currentUser(req), ipOf(req))); };
export const submitComplaint = async (req: Request, res: Response) => { created(res, await trust.submitComplaint(complaintBody.parse(req.body), req.auth, ipOf(req))); };
export const recordOperational = async (req: Request, res: Response) => { created(res, await trust.recordOperational(id(req), operationalBody.parse(req.body), currentUser(req), ipOf(req))); };
export const recordRepresentative = async (req: Request, res: Response) => { created(res, await trust.recordRepresentative(id(req), representativeBody.parse(req.body), currentUser(req), ipOf(req))); };
export const records = async (req: Request, res: Response) => { ok(res, await trust.trustRecords(id(req))); };
