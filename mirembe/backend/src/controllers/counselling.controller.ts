import type { Request, Response } from 'express';
import * as counselling from '../services/counselling.service.js';
import { currentOrgUser, currentUser } from '../middleware/auth.js';
import { idParam } from '../validators/common.js';
import {
  sessionListQuery,
  adminCounsellorListQuery, assignCounsellorBody, counsellingCaseListQuery, counsellorListQuery, createCounsellorBody, createNoteBody,
  createSessionBody, reviewCredentialBody, updateCounsellorBody, updateSessionBody,
} from '../validators/counselling.validators.js';
import { created, ipOf, ok, paged } from '../utils/http.js';

const id = (req: Request) => idParam.parse(req.params).id;

// Rehabilitation centres
export const listCounsellors = async (req: Request, res: Response) => { ok(res, await counselling.listCounsellors(counsellorListQuery.parse(req.query), currentOrgUser(req))); };
export const getCounsellor = async (req: Request, res: Response) => { ok(res, await counselling.getCounsellor(id(req), currentOrgUser(req))); };
export const createCounsellor = async (req: Request, res: Response) => {
  created(res, await counselling.createCounsellor(createCounsellorBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const updateCounsellor = async (req: Request, res: Response) => {
  ok(res, await counselling.updateCounsellor(id(req), updateCounsellorBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};

export const listCases = async (req: Request, res: Response) => { paged(res, await counselling.listCases(counsellingCaseListQuery.parse(req.query), currentOrgUser(req))); };
export const getCase = async (req: Request, res: Response) => { ok(res, await counselling.getCase(id(req), currentOrgUser(req))); };
export const assignCounsellor = async (req: Request, res: Response) => {
  ok(res, await counselling.assignCounsellor(id(req), assignCounsellorBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const createSession = async (req: Request, res: Response) => {
  created(res, await counselling.createSession(id(req), createSessionBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const updateSession = async (req: Request, res: Response) => {
  ok(res, await counselling.updateSession(id(req), updateSessionBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const listNotes = async (req: Request, res: Response) => {
  // Confidential: never cached by the browser or any proxy.
  res.set('Cache-Control', 'no-store');
  ok(res, await counselling.listNotes(id(req), currentOrgUser(req), ipOf(req)));
};
export const addNote = async (req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  created(res, await counselling.addNote(id(req), createNoteBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};

// Administrators
export const credentialQueue = async (req: Request, res: Response) => { paged(res, await counselling.listCounsellorsForReview(adminCounsellorListQuery.parse(req.query))); };
export const reviewCredential = async (req: Request, res: Response) => {
  ok(res, await counselling.reviewCredential(id(req), reviewCredentialBody.parse(req.body), currentUser(req), ipOf(req)));
};
export const listSessions = async (req: Request, res: Response) => { paged(res, await counselling.listSessions(sessionListQuery.parse(req.query), currentOrgUser(req))); };
