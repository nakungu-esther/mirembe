// National social statistics (externally published, verified by administrators) and Mirembe
// platform impact (counted from platform records). Two separate datasets with separate types.

export type StatisticCategory = 'EDUCATION' | 'STREET_CONNECTED_CHILDREN' | 'SUBSTANCE_USE' | 'CHILD_PROTECTION' | 'POVERTY_BASIC_NEEDS' | 'DISABILITY' | 'FOOD_INSECURITY' | 'GENDER_BASED_VIOLENCE' | 'HEALTHCARE' | 'SHELTER';
export type StatisticUnit = 'PERCENT' | 'COUNT' | 'RATE_PER_1000' | 'RATE_PER_100000';
export type StatisticValueQualifier = 'EXACT' | 'APPROXIMATE' | 'AT_LEAST';
export type GeographicLevel = 'NATIONAL' | 'REGIONAL' | 'SUB_REGIONAL' | 'DISTRICT' | 'CITY' | 'COMMUNITY' | 'STUDY_POPULATION';
export type StatisticVerificationStatus = 'PENDING_REVIEW' | 'VERIFIED' | 'REJECTED' | 'ARCHIVED';

export interface StatisticSource { id: string; organization: string; title: string; url: string; publicationYear: number | null }
export type ChartSource = Omit<StatisticSource, 'id'>;

export interface PublicStatistic {
  id: string;
  title: string;
  description: string;
  category: StatisticCategory;
  categoryLabel: string;
  indicatorCode: string;
  value: number;
  valueQualifier: StatisticValueQualifier;
  unit: StatisticUnit;
  country: string;
  geographicLevel: GeographicLevel;
  geographicArea: string;
  populationGroup: string;
  ageRange: string | null;
  breakdownDimension: string | null;
  breakdownValue: string | null;
  dataPeriod: string;
  dataYear: number;
  publicationYear: number;
  source: StatisticSource;
  sourceLocation: string | null;
  methodology: string;
  caveats: string | null;
  classification: 'OFFICIAL_UGANDA_STATISTIC' | 'UGANDA_RESEARCH_FINDING' | 'HISTORICAL_UGANDA_ESTIMATE' | 'DISTRICT_ADMINISTRATIVE_STATISTIC' | 'CBO_REPORTED_ESTIMATE';
  classificationLabel: string;
  isHeadline: boolean;
  lastVerifiedAt: string | null;
  outdated: boolean;
}

export interface ChartPoint { statisticId: string; label: string; value: number; valueQualifier: StatisticValueQualifier }

export interface StatisticTrend {
  key: string;
  indicatorCode: string;
  title: string;
  category: StatisticCategory;
  unit: StatisticUnit;
  geographicArea: string;
  breakdown: string | null;
  populationGroup: string;
  dataPeriods: string[];
  direction?: 'INCREASING' | 'DECREASING' | 'NO_MEANINGFUL_CHANGE' | 'INSUFFICIENT_COMPARABLE_DATA';
  missingYears?: number[];
  points: ChartPoint[];
  sources: ChartSource[];
  caveats: string[];
}

export interface StatisticComparison {
  key: string;
  indicatorCode: string;
  title: string;
  category: StatisticCategory;
  unit: StatisticUnit;
  dataPeriod: string;
  geographicLevel: GeographicLevel;
  dimension: string;
  items: ChartPoint[];
  sources: ChartSource[];
  caveats: string[];
}

export interface StatisticsOverview {
  kind: 'NATIONAL_STATISTICS';
  totalStatistics: number;
  sourceCount: number;
  lastVerifiedAt: string | null;
  outdatedAfterYears: number;
  headlines: PublicStatistic[];
  categories: {
    category: StatisticCategory;
    label: string;
    statistics: PublicStatistic[];
    trends: StatisticTrend[];
    comparisons: StatisticComparison[];
  }[];
}

export interface ImpactMetric { key: string; label: string; value: number | null; definition: string; notRecordedReason?: string }
export interface PlatformImpact { kind: 'MIREMBE_PLATFORM_RECORDS'; generatedAt: string; metrics: ImpactMetric[] }

// ---------------------------------------------------------------- administration

interface UserRef { id: string; fullName: string }
interface StatisticRef { id: string; title: string; dataPeriod: string; verificationStatus: StatisticVerificationStatus }

export interface AdminStatistic extends PublicStatistic {
  slug: string;
  verificationStatus: StatisticVerificationStatus;
  reviewNote: string | null;
  reviewedBy: UserRef | null;
  archivedAt: string | null;
  archiveReason: string | null;
  supersededBy: StatisticRef | null;
  supersedes: StatisticRef[];
  createdBy: UserRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminStatisticDetail extends AdminStatistic {
  history: { id: string; action: string; metadata: unknown; createdAt: string; actor: UserRef | null }[];
}

export interface AdminStatisticSource extends StatisticSource { statistics: number; verified: number }

export interface StatisticInput {
  title: string;
  description: string;
  category: StatisticCategory;
  indicatorCode: string;
  value: number;
  valueQualifier: StatisticValueQualifier;
  unit: StatisticUnit;
  country: string;
  geographicLevel: GeographicLevel;
  geographicArea: string;
  populationGroup: string;
  ageRange: string | null;
  breakdownDimension: string | null;
  breakdownValue: string | null;
  dataPeriod: string;
  dataYear: number;
  publicationYear: number;
  source: ChartSource;
  sourceLocation: string | null;
  methodology: string;
  caveats: string | null;
  isHeadline: boolean;
  supersedesId?: string;
}

export type StatisticReview = { decision: 'VERIFY'; sourceChecked: true; note?: string } | { decision: 'REJECT'; note: string };

/** A verified national figure shown on the public first page (anyone may see it). */
export interface PublicStatisticHighlight extends Pick<PublicStatistic,
  'id' | 'title' | 'categoryLabel' | 'value' | 'valueQualifier' | 'unit' | 'populationGroup' | 'geographicArea' | 'dataPeriod' | 'dataYear' | 'publicationYear' | 'caveats' | 'lastVerifiedAt'> {
  source: { organization: string; title: string; url: string };
}
