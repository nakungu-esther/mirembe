import type { Request, Response } from 'express';
import * as stats from '../services/statistics.service.js';
import { currentUser } from '../middleware/auth.js';
import { z } from 'zod';
import { idParam, recordId } from '../validators/common.js';
import {
  adminStatisticListQuery,
  archiveStatisticBody,
  createStatisticBody,
  reviewStatisticBody,
  updateStatisticBody,
} from '../validators/statistics.validators.js';
import { created, ipOf, ok, paged } from '../utils/http.js';

const id = (req: Request) => idParam.parse(req.params).id;

// Verified statistics for CBOs are served from cboOps.controller.ts.

// ---- Administrators only ----
export const adminList = async (req: Request, res: Response) => {
  const r = await stats.adminListStatistics(adminStatisticListQuery.parse(req.query));
  res.json({ data: r.items, meta: r.meta });
};
export const adminSources = async (_req: Request, res: Response) => { ok(res, await stats.adminListSources()); };
export const adminGet = async (req: Request, res: Response) => { ok(res, await stats.adminGetStatistic(id(req))); };
export const create = async (req: Request, res: Response) => {
  const { candidateId } = z.object({ candidateId: recordId().optional() }).parse(req.body);
  created(res, await stats.createStatistic(createStatisticBody.parse(req.body), currentUser(req), ipOf(req), candidateId));
};
export const update = async (req: Request, res: Response) => {
  ok(res, await stats.updateStatistic(id(req), updateStatisticBody.parse(req.body), currentUser(req), ipOf(req)));
};
export const review = async (req: Request, res: Response) => {
  ok(res, await stats.reviewStatistic(id(req), reviewStatisticBody.parse(req.body), currentUser(req), ipOf(req)));
};
export const archive = async (req: Request, res: Response) => {
  ok(res, await stats.archiveStatistic(id(req), archiveStatisticBody.parse(req.body).reason, currentUser(req), ipOf(req)));
};
