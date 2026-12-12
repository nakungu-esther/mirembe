/**
 * Public organisation directory and extended organisation registration.
 * These types are the frontend side of the contract in docs/public-directory-api.md.
 */

export type DirectoryOrganisationType = 'NGO' | 'CBO' | 'REHABILITATION_CENTRE';

/** The directory's categories are the platform's SupportCategory values (minus report-only ones). */
export type ServiceCategoryKey = Exclude<import('./api').SupportCategory, 'WATER_SANITATION' | 'COMMUNITY_DEVELOPMENT'>;

export type ServiceAvailability = 'AVAILABLE' | 'LIMITED' | 'WAITLIST' | 'UNAVAILABLE';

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
  page?: number;
  pageSize?: number;
}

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
  | { kind: 'NGO'; ursbNumber?: string; ngoBureauNumber: string; certificateNumber?: string; permitNumber: string; permitExpiry: string }
  | { kind: 'CBO'; cboRegistrationNumber: string; registrationDistrict: string; certificateNumber?: string; permitNumber?: string }
  | { kind: 'REHABILITATION_CENTRE'; legalRegistrationNumber: string; licenceType: string; licensingAuthority: string; licenceNumber: string; licenceExpiry?: string };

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
    districtsServed: string[];
    availableCapacity?: number;
    registration: RegistrationDetailsInput;
    services: ServiceRegistrationInput[];
    delivery: ServiceDeliveryInput;
  };
  contact: { fullName: string; email: string; phone: string; password: string };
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
