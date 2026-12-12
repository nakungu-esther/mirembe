import {
  Accessibility, Baby, Droplets, GraduationCap, HeartHandshake, HeartPulse, Home, LifeBuoy, MessageCircleHeart, Siren, Sprout, Users, Wheat, type LucideIcon, CircleHelp,
} from 'lucide-react';
import { translateText } from '@/i18n/translate';
import type { SupportCategory } from '@/types/api';

export interface CategoryInfo {
  value: SupportCategory;
  label: string;
  short: string;
  description: string;
  examples: string[];
  icon: LucideIcon;
}

/** Display order follows the spec: basic needs first. */
export const CATEGORIES: CategoryInfo[] = [
  { value: 'FOOD', label: 'Food and basic needs', short: 'Food', icon: Wheat, description: 'Households without enough food, water or essentials to get through the week.', examples: ['Emergency food parcels', 'Feeding programmes', 'Malnutrition referrals'] },
  { value: 'HEALTH', label: 'Healthcare', short: 'Health', icon: HeartPulse, description: 'People who cannot reach or afford the care they need.', examples: ['Clinic access', 'Maternal and newborn care', 'Medicines'] },
  { value: 'EDUCATION', label: 'Education', short: 'Education', icon: GraduationCap, description: 'Children out of school or at risk of dropping out.', examples: ['School fees', 'Uniforms and materials', 'Reintegration support'] },
  { value: 'PROTECTION', label: 'Child protection', short: 'Protection', icon: Baby, description: 'Children facing abuse, neglect, exploitation or living without care.', examples: ['Unaccompanied children', 'Abuse and neglect', 'Family tracing'] },
  { value: 'SHELTER', label: 'Shelter', short: 'Shelter', icon: Home, description: 'Families without safe housing after disaster, eviction or displacement.', examples: ['Emergency shelter', 'Home repairs', 'Displacement support'] },
  { value: 'DISABILITY', label: 'Disability support', short: 'Disability', icon: Accessibility, description: 'People with disabilities who need assistive devices, care or inclusion support.', examples: ['Assistive devices', 'Rehabilitation', 'Inclusive education'] },
  { value: 'LIVELIHOOD', label: 'Livelihoods', short: 'Livelihoods', icon: Sprout, description: 'People who have lost their income or need skills to earn one.', examples: ['Vocational training', 'Small business grants', 'Youth enterprise'] },
  { value: 'COMMUNITY_DEVELOPMENT', label: 'Community development', short: 'Community', icon: Users, description: 'Needs that affect a whole community rather than one household.', examples: ['Community spaces', 'Local infrastructure', 'Group savings'] },
  { value: 'WATER_SANITATION', label: 'Water and sanitation', short: 'Water', icon: Droplets, description: 'Communities without safe water or sanitation.', examples: ['Borehole repairs', 'Safe water points', 'Latrines'] },
  { value: 'WOMEN_FAMILY', label: 'Women and family support', short: 'Women & family', icon: HeartHandshake, description: 'Mothers, families and survivors of violence who need protection or support.', examples: ['Safe spaces', 'Family support', 'Survivor services'] },
  { value: 'REHABILITATION', label: 'Rehabilitation and recovery', short: 'Rehabilitation', icon: LifeBuoy, description: 'Recovery from addiction, injury or trauma, residential or outpatient.', examples: ['Residential recovery', 'Outpatient programmes', 'Reintegration'] },
  { value: 'COUNSELLING', label: 'Counselling and psychosocial support', short: 'Counselling', icon: MessageCircleHeart, description: 'People who need counselling, mental health or psychosocial care.', examples: ['Trauma counselling', 'Support groups', 'Mental health referral'] },
  { value: 'EMERGENCY', label: 'Emergency assistance', short: 'Emergency', icon: Siren, description: 'Immediate help after a disaster, displacement or crisis.', examples: ['Disaster relief', 'Displacement', 'Crisis response'] },
  { value: 'OTHER', label: 'Other needs', short: 'Other', icon: CircleHelp, description: 'Anything else a community needs help with.', examples: [] },
];

const byValue = new Map(CATEGORIES.map((c) => [c.value, c]));
export const categoryInfo = (value: SupportCategory): CategoryInfo => byValue.get(value) ?? CATEGORIES[CATEGORIES.length - 1]!;
export const categoryLabel = (value: SupportCategory) => translateText(categoryInfo(value).label);
export const categoryShort = (value: SupportCategory) => translateText(categoryInfo(value).short);
