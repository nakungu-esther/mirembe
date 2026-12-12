/**
 * Keyword classification of publications and passages into Mirembe's statistic categories. It
 * only suggests: an imported statistic's category comes from the source configuration, and a PDF
 * candidate's suggested category is confirmed by an administrator.
 */
import type { StatisticCategory } from '@prisma/client';

const w = (...words: string[]) => words.map((x) => new RegExp(`\\b${x}`, 'i'));

export const CATEGORY_KEYWORDS: Record<StatisticCategory, RegExp[]> = {
  EDUCATION: w('school', 'drop-?outs?', 'enrol+ment', 'education', 'out[- ]of[- ]school', 'literacy', 'pupils?', 'learners?', 'school attendance', 'completion rate', 'baseline education'),
  STREET_CONNECTED_CHILDREN: w('street[- ]connected', 'street children', 'children (living|working) (on|in) the streets?', 'street[- ]living'),
  SUBSTANCE_USE: w('alcohol', 'drugs?\\b', 'substance', 'narcotic', 'cannabis', 'marijuana', 'tobacco', 'smok(ing|ers?)'),
  CHILD_PROTECTION: w('child labou?r', 'child marriage', 'early marriage', 'married before', 'violence against children', 'orphans?', 'birth registration', 'child protection', 'child abuse', 'children in care'),
  POVERTY_BASIC_NEEDS: w('poverty', 'poor households?', 'deprivation', 'vulnerab', 'household consumption', 'multidimensional', 'national household survey', 'income'),
  FOOD_INSECURITY: w('food (in)?security', 'hunger', 'undernourish', 'malnutrition', 'stunt(ed|ing)', 'wasting', 'underweight', 'food consumption'),
  HEALTHCARE: w('health', 'mortality', 'immuni[sz]ation', 'vaccinat', 'hiv', 'malaria', 'maternal', 'antenatal', 'demographic and health'),
  SHELTER: w('housing', 'shelter', 'dwellings?', 'slums?', 'homeless'),
  DISABILITY: w('disabilit', 'impairment', 'functional difficult'),
  GENDER_BASED_VIOLENCE: w('gender[- ]based violence', 'gbv', 'intimate partner', 'sexual violence', 'domestic violence', 'violence against women', 'physical violence'),
};

/** Categories a text mentions, most mentioned first. */
export function classify(text: string): StatisticCategory[] {
  const scores = (Object.entries(CATEGORY_KEYWORDS) as [StatisticCategory, RegExp[]][])
    .map(([category, patterns]) => [category, patterns.filter((p) => p.test(text)).length] as const)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  return scores.map(([c]) => c);
}

/** Documents that publish statistics, as opposed to notices, tenders or adverts. */
const STATISTICAL = w('survey', 'census', 'statistic', 'abstract', 'report', 'fact ?sheet', 'indicators?', 'profile', 'assessment', 'bulletin', 'analysis', 'situation', 'study', 'data', 'estimates');
const NOT_STATISTICAL = w('tender', 'procurement', 'bids?\\b', 'bidding', 'vacanc', 'recruit', 'job', 'terms of reference', 'posting', 'shortlist', 'interview', 'circular', 'appointment', 'payroll', 'advert', 'expression of interest', 'application form', 'invitation', 'minutes');

export interface Relevance { relevant: boolean; categories: StatisticCategory[]; reason: string }

/**
 * Whether a publication title (and description) is worth reading. Custom keywords from the
 * source configuration, when given, must also match.
 */
export function relevance(text: string, requiredKeywords: string[] = []): Relevance {
  if (NOT_STATISTICAL.some((p) => p.test(text))) return { relevant: false, categories: [], reason: 'Administrative notice, not a statistical publication' };
  const categories = classify(text);
  if (requiredKeywords.length && !requiredKeywords.some((k) => text.toLowerCase().includes(k.toLowerCase()))) {
    return { relevant: false, categories, reason: 'None of the source’s keywords appear in the title' };
  }
  if (!categories.length) return { relevant: false, categories, reason: 'No social-statistics topic in the title' };
  if (!STATISTICAL.some((p) => p.test(text))) return { relevant: false, categories, reason: 'Not a report, survey or dataset' };
  return { relevant: true, categories, reason: `Topics: ${categories.join(', ')}` };
}
