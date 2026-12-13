import type { Request, Response } from 'express';
import * as reports from '../services/report.service.js';
import * as orgs from '../services/organization.service.js';
import { publicStats } from '../services/analytics.service.js';
import { publicStatisticHighlights } from '../services/statistics.service.js';
import { submitReportBody, trackCodeQuery, trackParams } from '../validators/report.validators.js';
import { registerOrganizationBody } from '../validators/organization.validators.js';
import { created, ipOf, ok, paged } from '../utils/http.js';
import * as directory from '../services/directory.service.js';
import { directoryIdParams, directoryListQuery, directoryMapQuery } from '../validators/directory.validators.js';
import * as publicServices from '../services/publicServices.service.js';
import { enquiryBody, publicIdParams, publicServiceSearchQuery } from '../validators/publicServices.validators.js';
import { sendEnquiry } from '../services/enquiry.service.js';
import { submissionLanguage } from '../i18n/languages.js';

const requestedLanguage = (req: Request) => submissionLanguage(req.header('accept-language') ?? undefined);

export async function submitReport(req: Request, res: Response) {
  created(res, await reports.submitReport(submitReportBody.parse(req.body), ipOf(req)));
}

export async function trackReport(req: Request, res: Response) {
  const { referenceNumber } = trackParams.parse(req.params);
  ok(res, await reports.trackReport(referenceNumber, trackCodeQuery.parse(req.query).code));
}

export async function stats(_req: Request, res: Response) {
  ok(res, await publicStats());
}

export async function registerOrganization(req: Request, res: Response) {
  created(res, await orgs.registerOrganization(registerOrganizationBody.parse(req.body), ipOf(req)));
}

// ---- Public support directory ----

export async function directoryList(req: Request, res: Response) {
  paged(res, await directory.listDirectory(directoryListQuery.parse(req.query), requestedLanguage(req)));
}

export async function directoryMap(req: Request, res: Response) {
  res.json(await directory.mapDirectory(directoryMapQuery.parse(req.query)));
}

export async function directoryOrganisation(req: Request, res: Response) {
  ok(res, await directory.getDirectoryOrganisation(directoryIdParams.parse(req.params).id, requestedLanguage(req)));
}

// ---- Find Support (read-only; never creates a report, request or referral) ----

export async function searchServices(req: Request, res: Response) {
  paged(res, await publicServices.searchServices(publicServiceSearchQuery.parse(req.query)));
}

export async function getService(req: Request, res: Response) {
  ok(res, await publicServices.getPublicService(publicIdParams.parse(req.params).id));
}

export async function serviceCategories(_req: Request, res: Response) {
  ok(res, await publicServices.publicCategories());
}

export async function districts(_req: Request, res: Response) {
  ok(res, await publicServices.publicDistricts());
}

/** Same public profile as the directory: verified organisations and their publicly listed services only. */
export async function publicOrganisation(req: Request, res: Response) {
  ok(res, await directory.getDirectoryOrganisation(publicIdParams.parse(req.params).id));
}

/** Contact details left on Find Support for the matching organisations (with consent). Not a report. */
export async function enquiry(req: Request, res: Response) {
  const result = await sendEnquiry(enquiryBody.parse(req.body));
  if (result.sentTo === 0) ok(res, result);
  else created(res, result);
}

// A few verified national figures for the public first page. The full statistics stay CBO-only.
export async function statisticHighlights(_req: Request, res: Response) {
  ok(res, await publicStatisticHighlights());
}
