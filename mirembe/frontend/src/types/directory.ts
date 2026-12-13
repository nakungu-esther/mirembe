/**
 * Public organisation directory and extended organisation registration.
 * These types are the frontend side of the contract in docs/public-directory-api.md.
 */

export type DirectoryOrganisationType = 'NGO' | 'CBO' | 'REHABILITATION_CENTRE';

/** The directory's categories are the platform's SupportCategory values (minus report-only ones). */
export type ServiceCategoryKey = Exclude<import('./api').SupportCategory, 'WATER_SANITATION' | 'COMMUNITY_DEVELOPMENT'>;

export type ServiceAvailability = 'AVAILABLE' | 'LIMITED' | 'WAITLIST' | 'UNAVAILABLE' | 'FULL' | 'TEMPORARILY_UNAVAILABLE' | 'CLOSED';

/** Only VERIFIED organisations should ever be returned; the UI checks again and drops anything else. */
export type PublicVerificationStatus = import('./api').OrganizationVerificationStatus;

export interface PublicServiceSummary {
  id: string;
  name: string;
  category: ServiceCategoryKey;
  availability: ServiceAvailability;
}

export interface PublicService extends PublicServiceSummary {
  description: string | null;
  assistanceType: string | null;
  eligibility: string | null;
  districtsServed: string[];
  targetBeneficiaries: string[];
  availableCapacity: number | null;
  referralRequirements: string | null;
  applicationInstructions: string | null;
}

/**
 * Where an organisation is shown on the public map.
 * EXACT: its office or facility. APPROXIMATE: a point the server has moved to somewhere in the
 * general area, used for shelters, rehabilitation centres and others whose exact location must
 * stay private. The frontend draws APPROXIMATE locations as an area, never as a pin.
 */
export type LocationPrecision = 'EXACT' | 'APPROXIMATE';
export interface PublicLocation { latitude: number; longitude: number; precision: LocationPrecision }

/** What the organisation chooses at registration; the server may still withhold the exact point. */
export type LocationVisibility = 'EXACT' | 'APPROXIMATE';

/** One card in the directory. Contains no beneficiary or case information. */
export interface PublicOrganisationSummary {
  id: string;
  name: string;
  type: DirectoryOrganisationType;
  verificationStatus: PublicVerificationStatus;
  verifiedAt: string | null;
  confirmedChecks?: string[];
  district: string;
  districtsServed: string[];
  description: string | null;
  eligibilitySummary: string | null;
  availability: ServiceAvailability;
  acceptsPublicEnquiries: boolean;
  services: PublicServiceSummary[];
  /** null when the organisation has no public location. */
  location: PublicLocation | null;
}

export interface PublicOrganisationProfile extends Omit<PublicOrganisationSummary, 'services'> {
  email: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  communitiesServed: string | null;
  operatingHours: string | null;
  availableCapacity: number | null;
  requiresReferral: boolean;
  howToRequestSupport: string | null;
  services: PublicService[];
}

/** Filters for the map: the same as the directory, without paging. */
export type MapQuery = Pick<DirectoryQuery, 'search' | 'category' | 'district' | 'type' | 'availability'>;

export interface MapResult {
  data: PublicOrganisationSummary[];
  meta: { total: number; withoutLocation: number; truncated: boolean };
}

export interface DirectoryQuery {
  search?: string;
  category?: ServiceCategoryKey;
  district?: string;
  type?: DirectoryOrganisationType;
  availability?: ServiceAvailability;
  /** Find Support only: who the help is for, and how soon it is needed (ordering only). */
  beneficiary?: BeneficiaryGroup;
  urgency?: SearchUrgency;
  page?: number;
  pageSize?: number;
}

// ---------------- Find Support (service search) ----------------

/** Who the visitor is looking for help for. */
export type BeneficiaryGroup = 'MYSELF' | 'CHILD' | 'FAMILY' | 'DISABILITY' | 'COMMUNITY' | 'SOMEONE_ELSE';

/** A search preference only: it orders results and never creates a report or request. */
export type SearchUrgency = 'URGENT' | 'SOON' | 'NOT_SURE';

/** Query of GET /api/public/services. */
export interface ServiceSearchQuery {
  category?: ServiceCategoryKey;
  district?: string;
  subCounty?: string;
  keyword?: string;
  beneficiary?: BeneficiaryGroup;
  urgency?: SearchUrgency;
  type?: DirectoryOrganisationType;
  availability?: ServiceAvailability;
  page?: number;
  limit?: number;
}

/** One Find Support result: a publicly listed service of a verified organisation. */
export interface PublicServiceResult extends PublicService {
  /** When the organisation last updated the service, availability included. */
  availabilityUpdatedAt: string;
  requiresReferral: boolean;
  /** The service's own instructions, else the organisation's general ones. */
  howToAccess: string | null;
  organization: {
    id: string;
    name: string;
    type: DirectoryOrganisationType;
    verificationStatus: PublicVerificationStatus;
    verifiedAt: string | null;
  confirmedChecks?: string[];
    district: string;
    acceptsPublicEnquiries: boolean;
    operatingHours: string | null;
    contact: { email: string | null; phone: string | null; website: string | null };
  };
}

export interface PublicCategoryCount { value: ServiceCategoryKey; label: string; serviceCount: number }
export interface PublicDistrictCount { district: string; serviceCount: number }

// ---------------- Registration ----------------

export interface ServiceRegistrationInput {
  category: ServiceCategoryKey;
  name: string;
  description: string;
  assistanceType: string;
  eligibility: string;
  districtsServed: string[];
  targetBeneficiaries: string[];
  availability: ServiceAvailability;
  availableCapacity?: number;
  referralRequirements?: string;
  applicationInstructions: string;
}

export type RegistrationDetailsInput =
  | { kind: 'NGO'; origin?: 'UGANDAN' | 'FOREIGN'; countryOfIncorporation?: string; foreignRegistrationNumber?: string; ursbNumber?: string; legalEntityType?: string; ngoBureauNumber: string; certificateNumber?: string; permitNumber: string; permitExpiry: string; permitIssueDate?: string; issuingAuthority?: string; certificateIssueDate?: string }
  | { kind: 'CBO'; cboRegistrationNumber: string; registrationDistrict: string; certificateNumber?: string; permitNumber?: string; issuingAuthority?: string; certificateIssueDate?: string; permitIssueDate?: string; permitExpiry?: string }
  | { kind: 'REHABILITATION_CENTRE'; legalRegistrationNumber: string; licenceType: string; licensingAuthority: string; licenceNumber: string; licenceExpiry?: string; licenceIssueDate?: string };

export interface ServiceDeliveryInput {
  districtsServed: string[];
  communitiesServed?: string;
  operatingHours: string;
  availability: ServiceAvailability;
  availableCapacity?: number;
  acceptsPublicEnquiries: boolean;
  requiresReferral: boolean;
}

/**
 * Body of POST /api/auth/register. The organization and contact envelopes match what the
 * current API accepts; website, registration, services, delivery and contact.phone are the extension.
 */
export interface OrganisationRegistrationRequest {
  organization: {
    type: DirectoryOrganisationType;
    name: string;
    description: string;
    email: string;
    phone: string;
    district: string;
    address: string;
    location: { latitude: number; longitude: number; visibility: LocationVisibility };
    website?: string;
    registrationNumber?: string;
    subcounty?: string;
    districtsServed: string[];
    availableCapacity?: number;
    registration: RegistrationDetailsInput;
    services: ServiceRegistrationInput[];
    delivery: ServiceDeliveryInput;
  };
  contact: { fullName: string; email: string; phone: string; password: string; identityKind: 'NATIONAL_ID' | 'PASSPORT' | 'REFUGEE_ID'; identityNumber: string };
}

export interface OrganisationRegistrationResponse {
  organization: {
    id: string;
    name: string;
    type: DirectoryOrganisationType;
    verificationStatus: PublicVerificationStatus;
    /** Present once the API stores registered services. */
    services?: { id: string; name: string; category: ServiceCategoryKey }[];
  };
}

// ---------------- Find Support enquiries ----------------

/** Contact details a visitor leaves so matching organisations can get back to them. */
export interface EnquiryInput {
  name?: string;
  phone?: string;
  email?: string;
  message?: string;
  consent: true;
  search: Omit<ServiceSearchQuery, 'page' | 'limit'>;
}

export interface EnquiryResult { id: string | null; sentTo: number; organisations: { id: string; name: string }[] }

export type EnquiryStatus = 'NEW' | 'CONTACTED' | 'CLOSED';

/** An organisation's copy of an enquiry, in its inbox. */
export interface OrganisationEnquiry {
  id: string;
  status: EnquiryStatus;
  note: string | null;
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
  enquiry: {
    name: string | null; phone: string | null; email: string | null; message: string | null;
    criteria: Omit<ServiceSearchQuery, 'page' | 'limit'>; consentedAt: string;
  };
  services: { id: string; name: string; category: ServiceCategoryKey }[];
}
