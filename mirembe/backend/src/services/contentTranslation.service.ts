import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { badRequest, notFound } from '../utils/errors.js';
import type { OrgUser } from '../types/auth.js';
import { submissionLanguage } from '../i18n/languages.js';

const ORGANISATION_FIELDS = ['description', 'eligibilityCriteria', 'howToRequestSupport'] as const;
const SERVICE_FIELDS = ['name', 'description', 'eligibility', 'applicationInstructions', 'referralRequirements'] as const;

export const contentTranslationBody = z.object({
  entityType: z.enum(['Organization', 'Service']),
  entityId: z.guid(),
  field: z.string().trim().min(1).max(80),
  language: z.enum(['en', 'lg', 'nyn', 'teo', 'ach', 'sw']),
  text: z.string().trim().min(1).max(5000),
});

/** Saves a human translation beside the original. The organisation or service row is not updated. */
export async function saveContentTranslation(input: z.infer<typeof contentTranslationBody>, user: OrgUser) {
  const allowed = input.entityType === 'Organization' ? ORGANISATION_FIELDS : SERVICE_FIELDS;
  if (!(allowed as readonly string[]).includes(input.field)) throw badRequest('That field cannot be translated here');
  if (input.entityType === 'Organization' && input.entityId !== user.organizationId) throw notFound('Organisation');
  if (input.entityType === 'Service') {
    const service = await prisma.service.findFirst({ where: { id: input.entityId, organizationId: user.organizationId }, select: { id: true } });
    if (!service) throw notFound('Service');
  }
  return prisma.contentTranslation.upsert({
    where: { entityType_entityId_field_language: { entityType: input.entityType, entityId: input.entityId, field: input.field, language: input.language } },
    create: input,
    update: { text: input.text },
  });
}

type Copy = {
  id: string;
  description?: string | null;
  eligibilitySummary?: string | null;
  howToRequestSupport?: string | null;
  services?: { id: string; name?: string; description?: string | null; eligibility?: string | null; applicationInstructions?: string | null; referralRequirements?: string | null }[];
};

/** Applies stored human translations for display. Original rows are left as submitted. */
export async function applyHumanTranslations<T extends Copy>(items: T[], language: string | undefined): Promise<T[]> {
  const code = submissionLanguage(language);
  if (code === 'en' || items.length === 0) return items;
  const serviceIds = items.flatMap((item) => item.services?.map((service) => service.id) ?? []);
  const rows = await prisma.contentTranslation.findMany({
    where: {
      language: code,
      OR: [
        { entityType: 'Organization', entityId: { in: items.map((item) => item.id) } },
        ...(serviceIds.length ? [{ entityType: 'Service', entityId: { in: serviceIds } } satisfies Prisma.ContentTranslationWhereInput] : []),
      ],
    },
  });
  if (rows.length === 0) return items;
  const text = new Map(rows.map((row) => [`${row.entityType}:${row.entityId}:${row.field}`, row.text]));
  return items.map((item) => {
    const description = text.get(`Organization:${item.id}:description`);
    const eligibility = text.get(`Organization:${item.id}:eligibilityCriteria`);
    const howTo = text.get(`Organization:${item.id}:howToRequestSupport`);
    const services = item.services?.map((service) => {
      const name = text.get(`Service:${service.id}:name`);
      const serviceDescription = text.get(`Service:${service.id}:description`);
      const serviceEligibility = text.get(`Service:${service.id}:eligibility`);
      const instructions = text.get(`Service:${service.id}:applicationInstructions`);
      const referral = text.get(`Service:${service.id}:referralRequirements`);
      if (!name && !serviceDescription && !serviceEligibility && !instructions && !referral) return service;
      return {
        ...service,
        ...(name ? { name } : {}),
        ...(serviceDescription ? { description: serviceDescription } : {}),
        ...(serviceEligibility ? { eligibility: serviceEligibility } : {}),
        ...(instructions ? { applicationInstructions: instructions } : {}),
        ...(referral ? { referralRequirements: referral } : {}),
        humanTranslated: true,
      };
    });
    const servicesChanged = !!services && services.some((service, index) => service !== item.services?.[index]);
    if (!description && !eligibility && !howTo && !servicesChanged) return item;
    return {
      ...item,
      ...(description ? { description } : {}),
      ...(eligibility ? { eligibilitySummary: eligibility } : {}),
      ...(howTo ? { howToRequestSupport: howTo } : {}),
      ...(services ? { services } : {}),
      humanTranslated: true,
      contentLanguage: code,
    };
  });
}
