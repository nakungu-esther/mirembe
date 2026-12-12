import {
  Accessibility, Apple, Baby, BookOpen, Briefcase, CircleHelp, HeartHandshake, HeartPulse, Home, LifeBuoy, MessageCircleHeart, Siren,
  Building2, HandHeart, Users, type LucideIcon,
} from 'lucide-react';
import { translateText } from '@/i18n/translate';
import type { BeneficiaryGroup, DirectoryOrganisationType, SearchUrgency, ServiceAvailability, ServiceCategoryKey } from '@/types/directory';

/**
 * Service categories used by the public directory and organisation registration.
 * An organisation appears under a category only if it registered a service in it.
 */
export interface ServiceCategoryInfo {
  value: ServiceCategoryKey;
  label: string;
  short: string;
  description: string;
  icon: LucideIcon;
}

export const SERVICE_CATEGORIES: ServiceCategoryInfo[] = [
  { value: 'EDUCATION', label: 'Education and School Fees', short: 'Education', icon: BookOpen, description: 'School fees, scholarships, materials and help returning to school.' },
  { value: 'FOOD', label: 'Food and Nutrition', short: 'Food', icon: Apple, description: 'Food parcels, feeding programmes and nutrition support.' },
  { value: 'HEALTH', label: 'Healthcare and Medical Assistance', short: 'Healthcare', icon: HeartPulse, description: 'Clinic access, treatment costs, medicines and maternal care.' },
  { value: 'PROTECTION', label: 'Child Protection', short: 'Child protection', icon: Baby, description: 'Children facing abuse, neglect, exploitation or living without care.' },
  { value: 'SHELTER', label: 'Shelter and Accommodation', short: 'Shelter', icon: Home, description: 'Emergency shelter, safe housing and home repairs.' },
  { value: 'DISABILITY', label: 'Disability Support', short: 'Disability', icon: Accessibility, description: 'Assistive devices, therapy, care and inclusion support.' },
  { value: 'LIVELIHOOD', label: 'Livelihoods and Skills Training', short: 'Livelihoods', icon: Briefcase, description: 'Vocational training, small business support and employment.' },
  { value: 'WOMEN_FAMILY', label: 'Women and Family Support', short: 'Women & family', icon: HeartHandshake, description: 'Support for mothers, families and survivors of violence.' },
  { value: 'REHABILITATION', label: 'Rehabilitation and Recovery', short: 'Rehabilitation', icon: LifeBuoy, description: 'Recovery from addiction, injury or trauma, residential or outpatient.' },
  { value: 'COUNSELLING', label: 'Counselling and Psychosocial Support', short: 'Counselling', icon: MessageCircleHeart, description: 'Counselling, mental health and psychosocial care.' },
  { value: 'EMERGENCY', label: 'Emergency Assistance', short: 'Emergency', icon: Siren, description: 'Immediate help after disasters, displacement or crisis.' },
  { value: 'OTHER', label: 'Other Services', short: 'Other', icon: CircleHelp, description: 'Other support not covered above.' },
];

const categoryMap = new Map(SERVICE_CATEGORIES.map((c) => [c.value, c]));
export function serviceCategory(value: string): ServiceCategoryInfo {
  const info = categoryMap.get(value as ServiceCategoryKey) ?? SERVICE_CATEGORIES[SERVICE_CATEGORIES.length - 1]!;
  return { ...info, label: translateText(info.label), short: translateText(info.short), description: translateText(info.description) };
}
export const isServiceCategory = (value: string | null | undefined): value is ServiceCategoryKey => !!value && categoryMap.has(value as ServiceCategoryKey);

export interface OrganisationTypeInfo {
  value: DirectoryOrganisationType;
  label: string;
  short: string;
  description: string;
  icon: LucideIcon;
}

export const ORGANISATION_TYPES: OrganisationTypeInfo[] = [
  { value: 'NGO', label: 'Non-Governmental Organisation', short: 'NGO', icon: HandHeart, description: 'Delivers support such as food, health, shelter or education, often across several districts.' },
  { value: 'CBO', label: 'Community-Based Organisation', short: 'CBO', icon: Users, description: 'Works inside a community: identifies needs, verifies them and coordinates help.' },
  { value: 'REHABILITATION_CENTRE', label: 'Rehabilitation Centre', short: 'Rehabilitation centre', icon: Building2, description: 'A licensed facility offering recovery, rehabilitation or residential care.' },
];
const typeMap = new Map(ORGANISATION_TYPES.map((t) => [t.value, t]));
export function organisationType(value: string) {
  const info = typeMap.get(value as DirectoryOrganisationType) ?? ORGANISATION_TYPES[0]!;
  return { ...info, label: translateText(info.label), short: translateText(info.short), description: translateText(info.description) };
}
export const isOrganisationType = (value: string | null | undefined): value is DirectoryOrganisationType => !!value && typeMap.has(value as DirectoryOrganisationType);

export const AVAILABILITY: { value: ServiceAvailability; label: string; hint: string; tone: 'success' | 'warning' | 'info' | 'neutral' }[] = [
  { value: 'AVAILABLE', label: 'Available now', hint: 'Taking on new people', tone: 'success' },
  { value: 'LIMITED', label: 'Limited availability', hint: 'Some places left', tone: 'warning' },
  { value: 'WAITLIST', label: 'Waiting list', hint: 'New requests join a queue', tone: 'info' },
  { value: 'UNAVAILABLE', label: 'Not currently available', hint: 'Not taking new requests', tone: 'neutral' },
  { value: 'FULL', label: 'Full', hint: 'No places left', tone: 'warning' },
  { value: 'TEMPORARILY_UNAVAILABLE', label: 'Temporarily unavailable', hint: 'Paused for now', tone: 'neutral' },
  { value: 'CLOSED', label: 'Closed', hint: 'No longer offered', tone: 'neutral' },
];
const availabilityMap = new Map(AVAILABILITY.map((a) => [a.value, a]));
export const availabilityInfo = (value: string) => availabilityMap.get(value as ServiceAvailability) ?? AVAILABILITY[3]!;
export const isAvailability = (value: string | null | undefined): value is ServiceAvailability => !!value && availabilityMap.has(value as ServiceAvailability);

export const ASSISTANCE_TYPES = [
  'Direct support or in-kind items',
  'Financial assistance',
  'Medical or clinical care',
  'Counselling or advice',
  'Training or education',
  'Residential care',
  'Referral to other services',
  'Other',
] as const;

export const TARGET_BENEFICIARIES = [
  'Children', 'Young people', 'Women', 'Older people', 'People with disabilities', 'Families', 'Refugees', 'People in recovery', 'Anyone in need',
] as const;

export const DIRECTORY_PAGE_SIZE = 12;

/** Find Support results per page. */
export const SERVICE_PAGE_SIZE = 10;

/** Who the help is for. Matched on the server against the target beneficiaries above. */
export const BENEFICIARY_GROUPS: { value: BeneficiaryGroup; label: string }[] = [
  { value: 'MYSELF', label: 'Myself' },
  { value: 'CHILD', label: 'A child' },
  { value: 'FAMILY', label: 'A family' },
  { value: 'DISABILITY', label: 'A person with a disability' },
  { value: 'COMMUNITY', label: 'A community' },
  { value: 'SOMEONE_ELSE', label: 'Someone else' },
];
const beneficiaryMap = new Map(BENEFICIARY_GROUPS.map((b) => [b.value, b]));
export const beneficiaryGroup = (value: string) => beneficiaryMap.get(value as BeneficiaryGroup);
export const isBeneficiaryGroup = (value: string | null | undefined): value is BeneficiaryGroup => !!value && beneficiaryMap.has(value as BeneficiaryGroup);

/** How soon help is needed: a search preference that only changes the order of results. */
export const SEARCH_URGENCY: { value: SearchUrgency; label: string }[] = [
  { value: 'URGENT', label: 'Urgent' },
  { value: 'SOON', label: 'Needed soon' },
  { value: 'NOT_SURE', label: 'Not sure' },
];
const urgencyMap = new Map(SEARCH_URGENCY.map((u) => [u.value, u]));
export const searchUrgency = (value: string) => urgencyMap.get(value as SearchUrgency);
export const isSearchUrgency = (value: string | null | undefined): value is SearchUrgency => !!value && urgencyMap.has(value as SearchUrgency);
