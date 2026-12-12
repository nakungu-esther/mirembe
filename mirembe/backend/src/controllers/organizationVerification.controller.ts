import type { Request, Response } from 'express';
import { z } from 'zod';
import { currentOrgUser, currentUser } from '../middleware/auth.js';
import { idParam } from '../validators/common.js';
import { registrationDetails } from '../validators/organization.validators.js';
import { authorityDecisionBody, lookupBody, uploadVerificationQuery } from '../validators/verification.validators.js';
import * as workflow from '../services/organizationVerification.service.js';
import { saveUpload } from '../services/file.service.js';
import { readUrsb, ursbManualProvider } from '../services/ursbVerification.provider.js';
import { prisma } from '../lib/prisma.js';
import { paginationQuery, pageArgs, pageMeta } from '../utils/pagination.js';
import { created, ipOf, ok, paged } from '../utils/http.js';

const id = (req: Request) => idParam.parse(req.params).id;
const profile = z.object({ registration: registrationDetails, subcounty: z.string().trim().min(2).max(80).optional() });

export const previewUrsb = async (req: Request, res: Response) => {
  const body = lookupBody.parse(req.body);
  ok(res, await readUrsb(ursbManualProvider, { number: body.registrationNumber, name: body.name }));
};
export const requestUrsb = async (req: Request, res: Response) => { ok(res, await workflow.requestUrsb(currentOrgUser(req)), 202); };
export const confirmUrsb = async (req: Request, res: Response) => { ok(res, await workflow.confirmUrsb(currentOrgUser(req), ipOf(req))); };
export const revise = async (req: Request, res: Response) => { ok(res, await workflow.reviseRegistration(profile.parse(req.body), currentOrgUser(req), ipOf(req))); };
export const authority = async (req: Request, res: Response) => {
  ok(res, await workflow.recordAuthorityCheck(id(req), authorityDecisionBody.parse(req.body), currentUser(req), ipOf(req)));
};
export const upload = async (req: Request, res: Response) => {
  const { name } = uploadVerificationQuery.parse(req.query);
  created(res, await saveUpload({ name, body: req.body, purpose: 'VERIFICATION_EVIDENCE' }, currentOrgUser(req), ipOf(req)));
};
export const history = async (req: Request, res: Response) => {
  const q = z.object(paginationQuery).parse(req.query);
  const where = { entityType: 'Organization', entityId: id(req), action: { startsWith: 'organization.' } };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({ where, ...pageArgs(q), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, action: true, createdAt: true, metadata: true, actor: { select: { id: true, fullName: true } } } }),
    prisma.auditLog.count({ where }),
  ]);
  paged(res, { items, meta: pageMeta(q, total) });
};
