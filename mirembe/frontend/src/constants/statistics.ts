import type { StatusMeta } from './status';
import type { GeographicLevel, PublicStatistic, StatisticCategory, StatisticUnit, StatisticValueQualifier, StatisticVerificationStatus } from '@/types/statistics';
import { formatNumber } from '@/utils/format';

export const STATISTIC_CATEGORIES: { value: StatisticCategory; label: string }[] = [
  { value: 'EDUCATION', label: 'Education' },
  { value: 'STREET_CONNECTED_CHILDREN', label: 'Street-connected children' },
  { value: 'SUBSTANCE_USE', label: 'Substance use and rehabilitation' },
  { value: 'CHILD_PROTECTION', label: 'Child protection' },
  { value: 'POVERTY_BASIC_NEEDS', label: 'Poverty and basic needs' },
  { value: 'FOOD_INSECURITY', label: 'Food insecurity' },
  { value: 'HEALTHCARE', label: 'Healthcare' },
  { value: 'SHELTER', label: 'Shelter' },
  { value: 'DISABILITY', label: 'Disability' },
  { value: 'GENDER_BASED_VIOLENCE', label: 'Gender-based violence' },
];
export const statisticCategoryLabel = (c: StatisticCategory) => STATISTIC_CATEGORIES.find((x) => x.value === c)?.label ?? c;

export const GEOGRAPHIC_LEVELS: Record<GeographicLevel, string> = {
  NATIONAL: 'National',
  REGIONAL: 'Regional',
  SUB_REGIONAL: 'Sub-regional',
  DISTRICT: 'District',
  CITY: 'City or town',
  COMMUNITY: 'Community',
  STUDY_POPULATION: 'Study population',
};

export const VALUE_QUALIFIERS: Record<StatisticValueQualifier, string> = {
  EXACT: 'As published',
  APPROXIMATE: 'Approximate (“about”, “roughly”)',
  AT_LEAST: 'At least (“over”, “more than”)',
};

export const STATISTIC_UNITS: Record<StatisticUnit, string> = {
  PERCENT: 'Percentage',
  COUNT: 'Number (count)',
  RATE_PER_1000: 'Rate per 1,000',
  RATE_PER_100000: 'Rate per 100,000',
};

export const STATISTIC_STATUS: Record<StatisticVerificationStatus, StatusMeta> = {
  PENDING_REVIEW: { label: 'Awaiting review', tone: 'waiting', hint: 'Not shown publicly until verified' },
  VERIFIED: { label: 'Verified', tone: 'success', hint: 'Shown to community-based organisations' },
  REJECTED: { label: 'Rejected', tone: 'danger', hint: 'Not shown publicly' },
  ARCHIVED: { label: 'Archived', tone: 'neutral', hint: 'Retired; not shown publicly' },
};

const prefix = (q: StatisticValueQualifier) => (q === 'AT_LEAST' ? 'Over ' : q === 'APPROXIMATE' ? 'About ' : '');

/** A value as the source published it: "52%", "Over 2,600", "About 1,400". */
export function formatStatisticValue(s: Pick<PublicStatistic, 'value' | 'unit' | 'valueQualifier'>, opts: { compact?: boolean } = {}) {
  const n = s.unit === 'PERCENT' ? `${formatNumber(s.value)}%`
    : s.unit === 'RATE_PER_1000' ? `${formatNumber(s.value)} per 1,000`
    : s.unit === 'RATE_PER_100000' ? `${formatNumber(s.value)} per 100,000`
    : opts.compact && s.value >= 1_000_000 ? `${formatNumber(Math.round(s.value / 100_000) / 10)} million` : formatNumber(s.value);
  return `${prefix(s.valueQualifier)}${n}`;
}

/** Where and whom a figure describes, e.g. "Uganda · Girls aged 5–17". */
export const scopeOf = (s: Pick<PublicStatistic, 'geographicArea' | 'populationGroup'>) => `${s.geographicArea} · ${s.populationGroup}`;
