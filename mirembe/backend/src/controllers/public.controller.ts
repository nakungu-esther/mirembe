import type { Request, Response } from 'express';
import * as reports from '../services/report.service.js';
import * as orgs from '../services/organization.service.js';
import { publicStats } from '../services/analytics.service.js';
import { submitReportBody, trackParams } from '../validators/report.validators.js';
import { registerOrganizationBody } from '../validators/organization.validators.js';
import { created, ipOf, ok, paged } from '../utils/http.js';
import * as directory from '../services/directory.service.js';
import { directoryIdParams, directoryListQuery, directoryMapQuery } from '../validators/directory.validators.js';

export async function submitReport(req: Request, res: Response) {
  created(res, await reports.submitReport(submitReportBody.parse(req.body), ipOf(req)));
}

export async function trackReport(req: Request, res: Response) {
  const { referenceNumber } = trackParams.parse(req.params);
  ok(res, await reports.trackReport(referenceNumber));
}

export async function stats(_req: Request, res: Response) {
  ok(res, await publicStats());
}

export async function registerOrganization(req: Request, res: Response) {
  created(res, await orgs.registerOrganization(registerOrganizationBody.parse(req.body), ipOf(req)));
}

// ---- Public support directory ----

export async function directoryList(req: Request, res: Response) {
  paged(res, await directory.listDirectory(directoryListQuery.parse(req.query)));
}

export async function directoryMap(req: Request, res: Response) {
  res.json(await directory.mapDirectory(directoryMapQuery.parse(req.query)));
}

export async function directoryOrganisation(req: Request, res: Response) {
  ok(res, await directory.getDirectoryOrganisation(directoryIdParams.parse(req.params).id));
}
