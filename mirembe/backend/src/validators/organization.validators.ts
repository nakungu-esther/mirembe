import { z } from 'zod';
import { VerificationCheckKind, CounsellingType, DeliveryMode, LocationVisibility, OrganizationType, OrganizationVerificationStatus, Role, ServiceAvailability, VerificationDocumentType } from '@prisma/client';
import { category, district, optionalText, recordId } from './common.js';
import { listQuery } from '../utils/pagination.js';

export const password = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/\d/, 'Include at least one number');

const email = z.email('Enter a valid email address').trim().toLowerCase().max(160);

const profileFields = {
  description: optionalText(2000),
  contactPerson: optionalText(120),
  email,
  phone: optionalText(40),
  address: optionalText(300),
  district,
  districtsServed: z.array(district).max(150).default([]),
  eligibilityCriteria: optionalText(2000),
  availableCapacity: z.coerce.number().int().min(0).max(100000).default(0),
};

const today = () => new Date().toISOString().slice(0, 10);
const isoDate = z.iso.date();
const notExpired = (msg: string) => isoDate.refine((d) => d >= today(), msg);
const regNo = (msg: string) => z.string().trim().min(2, msg).max(80);

/** Registration numbers, permits and licences. Each organisation type has its own requirements. */
export const registrationDetails = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('NGO'),
    origin: z.enum(['UGANDAN', 'FOREIGN']).default('UGANDAN'),
    countryOfIncorporation: optionalText(80),
    foreignRegistrationNumber: optionalText(80),
    ursbNumber: optionalText(80),
    legalEntityType: optionalText(100),
    issuingAuthority: optionalText(160),
    certificateIssueDate: isoDate.optional(),
    permitIssueDate: isoDate.optional(),
    ngoBureauNumber: regNo('Enter the NGO Bureau registration number'),
    certificateNumber: optionalText(80),
    permitNumber: regNo('Enter the permit of operation number'),
    permitExpiry: notExpired('This permit has expired'),
  }).superRefine((value, ctx) => {
    if (value.origin === 'FOREIGN') {
      if (!value.countryOfIncorporation) ctx.addIssue({ code: 'custom', path: ['countryOfIncorporation'], message: 'Enter the country of incorporation' });
      if (!value.foreignRegistrationNumber) ctx.addIssue({ code: 'custom', path: ['foreignRegistrationNumber'], message: 'Enter the foreign registration number' });
      if (value.ursbNumber) ctx.addIssue({ code: 'custom', path: ['ursbNumber'], message: 'A foreign organisation does not submit a Ugandan URSB number' });
    }
  }),
  z.object({
    kind: z.literal('CBO'),
    cboRegistrationNumber: regNo('Enter the CBO registration number'),
    registrationDistrict: district,
    issuingAuthority: optionalText(160),
    certificateIssueDate: isoDate.optional(),
    permitIssueDate: isoDate.optional(),
    permitExpiry: notExpired('This permit has expired').optional(),
    certificateNumber: optionalText(80),
    permitNumber: optionalText(80),
  }),
  // Rehabilitation centres are licensed facilities: no NGO Bureau number is required.
  z.object({
    kind: z.literal('REHABILITATION_CENTRE'),
    legalRegistrationNumber: regNo('Enter the legal registration number'),
    licenceType: z.string().trim().min(3, 'Name the operating licence or facility approval').max(160),
    licensingAuthority: z.string().trim().min(2, 'Name the licensing authority').max(160),
    licenceNumber: regNo('Enter the licence number'),
    licenceIssueDate: isoDate.optional(),
    licenceExpiry: notExpired('This licence has expired').optional(),
  }),
]);

/** Fields every service has, at registration and when managed later. */
const serviceFields = {
  name: z.string().trim().min(2, 'Service name is required').max(120),
  category,
  description: optionalText(2000),
  eligibility: optionalText(1000),
  assistanceType: optionalText(120),
  districtsServed: z.array(district).max(150).optional(),
  targetBeneficiaries: z.array(z.string().trim().min(2).max(60)).max(20).optional(),
  availability: z.enum(ServiceAvailability).optional(),
  availableCapacity: z.coerce.number().int().min(0).max(100000).nullable().optional(),
  referralRequirements: optionalText(600),
  applicationInstructions: optionalText(600),
  subcounties: z.array(z.string().trim().min(2).max(80)).max(100).optional(),
  contactPerson: optionalText(120),
  contactPhone: optionalText(40),
  contactEmail: z.email('Enter a valid email address').trim().toLowerCase().max(160).optional().or(z.literal('').transform(() => undefined)),
  // Uploaded files (purpose SERVICE) of the organisation's own.
  documentIds: z.array(recordId('Invalid document id')).max(10).optional(),
  // Counselling services only (category COUNSELLING); checked against the category in the service layer.
  counsellingTypes: z.array(z.enum(CounsellingType)).max(9).transform((v) => [...new Set(v)]).optional(),
  deliveryModes: z.array(z.enum(DeliveryMode)).max(2).transform((v) => [...new Set(v)]).optional(),
};

/** Uganda, with a little margin. */
export const latitude = z.number().min(-1.6, 'Latitude must be in Uganda').max(4.4, 'Latitude must be in Uganda');
export const longitude = z.number().min(29.4, 'Longitude must be in Uganda').max(35.1, 'Longitude must be in Uganda');

export const registerOrganizationBody = z.object({
  organization: z
    .object({
      name: z.string().trim().min(3, 'Organisation name is required').max(160),
      type: z.enum(OrganizationType),
      registrationNumber: optionalText(80),
      subcounty: optionalText(80),
      ...profileFields,
      website: optionalText(200),
      location: z.object({ latitude, longitude, visibility: z.enum(LocationVisibility) }).optional(),
      registration: registrationDetails.optional(),
      services: z
        .array(z.object({ ...serviceFields, description: z.string().trim().min(10, 'Describe the service').max(2000) }))
        .max(60, 'Register at most 60 services; add more after verification')
        .optional(),
      delivery: z
        .object({
          districtsServed: z.array(district).max(150),
          communitiesServed: optionalText(500),
          operatingHours: z.string().trim().min(2, 'Enter your operating hours').max(200),
          availability: z.enum(ServiceAvailability),
          availableCapacity: z.coerce.number().int().min(0).max(100000).optional(),
          acceptsPublicEnquiries: z.boolean(),
          requiresReferral: z.boolean(),
        })
        .optional(),
    })
    // The registration details must be for the type being registered.
    .refine((o) => !o.registration || o.registration.kind === o.type, { message: 'Registration details do not match the organisation type', path: ['registration', 'kind'] })
    // Service names are unique within an organisation.
    .refine((o) => new Set((o.services ?? []).map((s) => s.name.toLowerCase())).size === (o.services ?? []).length, {
      message: 'Two services have the same name', path: ['services'],
    }),
  contact: z.object({
    fullName: z.string().trim().min(2, 'Your name is required').max(120),
    email,
    phone: optionalText(40),
    password,
    identityKind: z.enum(['NATIONAL_ID', 'PASSPORT', 'REFUGEE_ID']),
    identityNumber: z.string().trim().min(1, 'Enter the number on the identity card').max(40),
  }).superRefine((contact, ctx) => {
    const number = contact.identityNumber.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const valid = contact.identityKind === 'NATIONAL_ID' ? /^[A-Z0-9]{14}$/.test(number) : /^[A-Z0-9]{6,20}$/.test(number);
    if (!valid) ctx.addIssue({
      code: 'custom', path: ['identityNumber'],
      message: contact.identityKind === 'NATIONAL_ID' ? 'A national ID number is 14 letters and numbers' : 'Enter the number as it appears on the document',
    });
  }),
});

export const updateOrganizationBody = z
  .object({
    description: profileFields.description,
    contactPerson: profileFields.contactPerson,
    website: optionalText(200),
    communitiesServed: optionalText(500),
    operatingHours: optionalText(200),
    availability: z.enum(ServiceAvailability).optional(),
    acceptsPublicEnquiries: z.boolean().optional(),
    requiresReferral: z.boolean().optional(),
    howToRequestSupport: optionalText(1000),
    latitude: latitude.optional(),
    longitude: longitude.optional(),
    locationVisibility: z.enum(LocationVisibility).optional(),
    email: email.optional(),
    phone: profileFields.phone,
    address: profileFields.address,
    district: district.optional(),
    districtsServed: z.array(district).max(150).optional(),
    eligibilityCriteria: profileFields.eligibilityCriteria,
    availableCapacity: z.coerce.number().int().min(0).max(100000).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update')
  .refine((v) => (v.latitude === undefined) === (v.longitude === undefined), { message: 'Give both latitude and longitude', path: ['longitude'] });

export const organizationListQuery = listQuery(['name', 'createdAt', 'district', 'availableCapacity'], 'name').extend({
  type: z.enum(OrganizationType).optional(),
  status: z.enum(OrganizationVerificationStatus).optional(),
  district: z.string().trim().max(80).optional(),
  category: category.optional(),
  provider: z.enum(['URSB_MANUAL', 'NGO_BUREAU_MANUAL', 'DISTRICT_AUTHORITY_MANUAL', 'LEGAL_AUTHORITY_MANUAL', 'LICENSING_AUTHORITY_MANUAL']).optional(),
  search: z.string().trim().max(100).optional(),
});

/** UNDER_REVIEW: the administrator has started checking. REJECTED needs a reason the organisation will see. */
export const verifyOrganizationBody = z
  .object({
    // EXPIRED is set by the system when a permit or licence lapses, never by hand.
    status: z.enum(['UNDER_REVIEW', 'VERIFIED', 'REJECTED', 'UNAVAILABLE', 'SUSPENDED']),
    expiresAt: isoDate.optional(),
    note: optionalText(1000),
    // A matching upload is not proof. Both must be true before an organisation can be approved.
    registerChecked: z.boolean().optional(),
    personChecked: z.boolean().optional(),
  })
  .refine((v) => !['VERIFIED', 'SUSPENDED'].includes(v.status) || (v.note && v.note.length >= 5), { message: 'Give a reason for the decision', path: ['note'] })
  .refine((v) => v.status !== 'REJECTED' || (v.note && v.note.length >= 5), { message: 'Give a reason for rejecting', path: ['note'] })
  .refine((v) => v.status !== 'UNAVAILABLE' || (v.note && v.note.length >= 5), { message: 'Explain why verification could not be completed', path: ['note'] })
  .refine((v) => v.status !== 'VERIFIED' || (v.registerChecked === true && v.personChecked === true), {
    message: 'Confirm the issuing register and the person. A matching document is not enough.',
    path: ['registerChecked'],
  });

export const verificationDocumentBody = z.object({
  fileId: recordId().optional(),
  checkKind: z.enum(VerificationCheckKind).optional(),
  type: z.enum(VerificationDocumentType),
  title: z.string().trim().min(3, 'Name the document').max(120),
  reference: z.string().trim().min(3, 'Give the document number or a secure link').max(300),
  note: optionalText(500),
}).refine((v) => !v.checkKind || !!v.fileId, { message: 'Upload the document for this check', path: ['fileId'] });

// ---- Services offered ----

// isPubliclyListed: whether the service appears in public Find Support results and public profiles.
export const createServiceBody = z.object({ ...serviceFields, isActive: z.boolean().default(true), isPubliclyListed: z.boolean().default(true) });

export const updateServiceBody = z
  .object({
    ...serviceFields,
    name: serviceFields.name.optional(),
    category: category.optional(),
    isActive: z.boolean().optional(),
    isPubliclyListed: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update');

export const serviceListQuery = z.object({
  organizationId: recordId().optional(),
  category: category.optional(),
  includeInactive: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
});

// ---- Users and settings (admin) ----

export const loginBody = z.object({
  email: z.email('Enter a valid email address').trim().toLowerCase(),
  password: z.string().min(1, 'Enter your password').max(128),
});

export const createUserBody = z
  .object({
    email,
    fullName: z.string().trim().min(2).max(120),
    password,
    role: z.enum(Role),
    organizationId: recordId().optional(),
  })
  .refine((v) => (v.role === 'ADMIN') === !v.organizationId, {
    message: 'CBO and NGO users need an organisation; administrators must not have one',
    path: ['organizationId'],
  });

export const updateUserBody = z
  .object({ fullName: z.string().trim().min(2).max(120).optional(), isActive: z.boolean().optional() })
  .refine((v) => v.fullName !== undefined || v.isActive !== undefined, 'Nothing to update');

export const userListQuery = listQuery(['createdAt', 'fullName', 'email', 'lastLoginAt'], 'createdAt').extend({
  role: z.enum(Role).optional(),
  organizationId: recordId().optional(),
  search: z.string().trim().max(100).optional(),
  isActive: z.enum(['true', 'false']).optional().transform((v) => (v === undefined ? undefined : v === 'true')),
});

export const settingsBody = z.object({
  responseWindowHours: z.coerce.number().int().min(1).max(720),
});

// ---- Account settings (the signed-in user) ----

export const updateProfileBody = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your full name').max(120).optional(),
    phone: z.string().trim().max(40).optional().transform((v) => (v === undefined ? undefined : v === '' ? null : v)),
  })
  .refine((v) => v.fullName !== undefined || v.phone !== undefined, 'Nothing to update');

export const changePasswordBody = z.object({
  currentPassword: z.string().min(1, 'Enter your current password').max(128),
  newPassword: password,
});
