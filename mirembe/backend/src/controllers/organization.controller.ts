import type { Request, Response } from 'express';
import { z } from 'zod';
import { capacityHistory } from '../services/capacityReporting.service.js';
import * as orgs from '../services/organization.service.js';
import * as offerings from '../services/offering.service.js';
import * as notifications from '../services/notification.service.js';
import { currentOrgUser, currentUser } from '../middleware/auth.js';
import { idParam } from '../validators/common.js';
import { createServiceBody, organizationListQuery, serviceListQuery, updateOrganizationBody, updateServiceBody, verificationDocumentBody } from '../validators/organization.validators.js';
import { paginationQuery } from '../utils/pagination.js';
import * as enquiries from '../services/enquiry.service.js';
import { enquiryListQuery, enquiryUpdateBody } from '../validators/enquiry.validators.js';
import { created, ipOf, ok, paged } from '../utils/http.js';
import { contentTranslationBody, saveContentTranslation } from '../services/contentTranslation.service.js';

const id = (req: Request) => idParam.parse(req.params).id;

// Organisations
export const getMine = async (req: Request, res: Response) => { ok(res, await orgs.getMyOrganization(currentOrgUser(req))); };
export const updateMine = async (req: Request, res: Response) => {
  ok(res, await orgs.updateMyOrganization(updateOrganizationBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const saveTranslation = async (req: Request, res: Response) => {
  created(res, await saveContentTranslation(contentTranslationBody.parse(req.body), currentOrgUser(req)));
};
// Verification (self-service)
export const getVerification = async (req: Request, res: Response) => { ok(res, await orgs.getVerification(currentOrgUser(req))); };
export const addDocument = async (req: Request, res: Response) => {
  created(res, await orgs.addVerificationDocument(verificationDocumentBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const removeDocument = async (req: Request, res: Response) => {
  await orgs.removeVerificationDocument(id(req), currentOrgUser(req), ipOf(req));
  res.status(204).end();
};
export const resubmit = async (req: Request, res: Response) => { ok(res, await orgs.resubmitForVerification(currentOrgUser(req), ipOf(req))); };

export const list = async (req: Request, res: Response) => { paged(res, await orgs.listOrganizations(organizationListQuery.parse(req.query))); };
export const getOne = async (req: Request, res: Response) => { ok(res, await orgs.getOrganization(id(req), currentUser(req))); };

export const ownCapacityHistory = async (req: Request, res: Response) => { paged(res, await capacityHistory(currentOrgUser(req), z.object(paginationQuery).parse(req.query))); };
export const serviceCapacityHistory = async (req: Request, res: Response) => { paged(res, await capacityHistory(currentOrgUser(req), z.object(paginationQuery).parse(req.query), id(req))); };

// Services offered
export const createService = async (req: Request, res: Response) => {
  created(res, await offerings.createOffering(createServiceBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const listServices = async (req: Request, res: Response) => { ok(res, await offerings.listOfferings(serviceListQuery.parse(req.query), currentUser(req))); };
export const updateService = async (req: Request, res: Response) => {
  ok(res, await offerings.updateOffering(id(req), updateServiceBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
export const deleteService = async (req: Request, res: Response) => {
  await offerings.deleteOffering(id(req), currentOrgUser(req), ipOf(req));
  res.status(204).end();
};

// Notifications
const notificationQuery = z.object({
  page: paginationQuery.page,
  pageSize: paginationQuery.pageSize,
  unreadOnly: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
});

export const listNotifications = async (req: Request, res: Response) => {
  const result = await notifications.listNotifications(currentUser(req).id, notificationQuery.parse(req.query));
  res.json({ data: result.items, meta: result.meta });
};
export const readNotification = async (req: Request, res: Response) => {
  await notifications.markRead(currentUser(req).id, id(req));
  res.status(204).end();
};
export const readAllNotifications = async (req: Request, res: Response) => {
  ok(res, { updated: await notifications.markAllRead(currentUser(req).id) });
};

// Find Support enquiries addressed to the caller's organisation
export const listEnquiries = async (req: Request, res: Response) => {
  const r = await enquiries.listEnquiries(enquiryListQuery.parse(req.query), currentOrgUser(req));
  res.json({ data: r.items, meta: r.meta });
};
export const updateEnquiry = async (req: Request, res: Response) => {
  ok(res, await enquiries.updateEnquiry(id(req), enquiryUpdateBody.parse(req.body), currentOrgUser(req), ipOf(req)));
};
