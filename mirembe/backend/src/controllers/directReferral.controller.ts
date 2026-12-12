import type { Request, Response } from 'express';
import { z } from 'zod';
import { currentOrgUser } from '../middleware/auth.js';
import { category, idParam, optionalText } from '../validators/common.js';
import { referralListQuery } from '../validators/supportRequest.validators.js';
import { created, ipOf, ok, paged } from '../utils/http.js';
import * as service from '../services/directReferral.service.js';

const listQuery = referralListQuery.extend({ search: optionalText(120), followedUp: z.literal('true').transform(() => true).optional() });
const id = (req: Request) => idParam.parse(req.params).id;

export const providers = async (req: Request, res: Response) => {
  ok(res, await service.listDirectProviders(category.parse(req.query.category)));
};
export const list = async (req: Request, res: Response) => {
  paged(res, await service.listDirect(listQuery.parse(req.query), currentOrgUser(req)));
};
export const get = async (req: Request, res: Response) => {
  ok(res, await service.getDirect(id(req), currentOrgUser(req)));
};
export const create = async (req: Request, res: Response) => {
  created(res, await service.createDirect(service.createDirectBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const followUp = async (req: Request, res: Response) => {
  created(res, await service.followUp(id(req), service.messageBody.parse(req.body).message, currentOrgUser(req), ipOf(req)));
};
