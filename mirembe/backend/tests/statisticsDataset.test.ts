import { describe, expect, it } from 'vitest';
import { DATASET_VERIFIED_ON, SOURCES, STATISTICS } from '../prisma/data/socialStatistics.js';
import { classifyStatistic } from '../src/services/statistics.service.js';

// Source integrity of the imported dataset. No database needed.

const thisYear = new Date().getFullYear();
const active = STATISTICS.filter((s) => (s.status ?? 'VERIFIED') !== 'REJECTED');

describe('National statistics dataset', () => {
  it('gives every statistic the fields the public page relies on', () => {
    for (const s of STATISTICS) {
      expect(s.title.length, s.slug).toBeGreaterThan(5);
      expect(s.description.length, s.slug).toBeGreaterThan(10);
      expect(s.populationGroup, s.slug).toBeTruthy();
      expect(s.geographicArea, s.slug).toBeTruthy();
      expect(s.dataPeriod, s.slug).toBeTruthy();
      expect(s.methodology.length, s.slug).toBeGreaterThan(10);
      expect(s.sourceLocation, s.slug).toBeTruthy();
      expect(Number.isFinite(s.value), s.slug).toBe(true);
      expect(s.value, s.slug).toBeGreaterThanOrEqual(0);
      expect(s.dataYear, s.slug).toBeLessThanOrEqual(thisYear);
      expect(SOURCES[s.source], s.slug).toBeDefined();
    }
  });

  it('labels research samples and the street-children enumeration differently from official figures', () => {
    const bySlug = (slug: string) => STATISTICS.find((s) => s.slug === slug)!;
    const label = (slug: string) => classifyStatistic({ sourceOrganization: SOURCES[bySlug(slug).source].organization, geographicLevel: bySlug(slug).geographicLevel });
    expect(label('uhis-primary-dropout-too-expensive-2024-25')).toBe('OFFICIAL_UGANDA_STATISTIC');
    expect(label('kampala-slums-adolescents-illicit-drug-use-2019-2020')).toBe('UGANDA_RESEARCH_FINDING');
    expect(label('enumeration-2017-kampala-living-on-streets')).toBe('HISTORICAL_UGANDA_ESTIMATE');
    expect(label('unhs-2023-24-poverty-headcount-uganda')).toBe('OFFICIAL_UGANDA_STATISTIC');
  });

  it('has unique slugs', () => {
    expect(new Set(STATISTICS.map((s) => s.slug)).size).toBe(STATISTICS.length);
  });

  it('links every source to an https document and never dates publication before the data', () => {
    for (const s of Object.values(SOURCES)) {
      expect(s.url, s.title).toMatch(/^https:\/\/[^\s]+$/);
      expect(s.publicationYear).toBeLessThanOrEqual(thisYear);
    }
    for (const s of STATISTICS) expect(SOURCES[s.source].publicationYear, s.slug).toBeGreaterThanOrEqual(s.dataYear);
  });

  it('keeps percentages within 0–100 and counts whole', () => {
    for (const s of STATISTICS) {
      if (s.unit === 'PERCENT' && !/gross enrolment/i.test(s.title)) expect(s.value, s.slug).toBeLessThanOrEqual(100);
      if (/gross enrolment/i.test(s.title)) expect(s.value, s.slug).toBeLessThanOrEqual(300);
      else expect(Number.isInteger(s.value), s.slug).toBe(true);
    }
  });

  it('labels local and study figures so they are not read as national estimates', () => {
    for (const s of STATISTICS.filter((x) => x.geographicLevel === 'STUDY_POPULATION' || x.geographicLevel === 'COMMUNITY')) {
      expect(s.caveats, s.slug).toMatch(/not a national/i);
    }
  });

  it('labels the street enumeration as a historical estimate, not a current count', () => {
    for (const s of active.filter((x) => x.source === 'enumeration')) expect(s.caveats, s.slug).toMatch(/historical estimate/i);
  });

  it('never includes the unconfirmed 4,071 / 15,000 street-children figures', () => {
    expect(STATISTICS.filter((s) => s.value === 15000 || s.value === 4071)).toEqual([]);
  });

  it('has no two active statistics for the same measure (indicator, area, breakdown, period)', () => {
    const keys = active.map((s) => [s.indicatorCode, s.geographicArea.toLowerCase(), s.breakdownDimension ?? '', s.breakdownValue ?? '', s.dataPeriod].join('|'));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('uses one unit and one category per indicator code, so charted observations are comparable', () => {
    const byCode = new Map<string, Set<string>>();
    for (const s of STATISTICS) byCode.set(s.indicatorCode, (byCode.get(s.indicatorCode) ?? new Set()).add(`${s.unit}/${s.category}`));
    for (const [code, kinds] of byCode) expect(kinds.size, code).toBe(1);
  });

  it('holds back figures that could not be confirmed', () => {
    const held = STATISTICS.filter((s) => s.status === 'PENDING_REVIEW');
    for (const s of held) expect(s.reviewNote, s.slug).toBeTruthy();
    expect(DATASET_VERIFIED_ON).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('includes the researched examples with their published values', () => {
    const value = (slug: string) => STATISTICS.find((s) => s.slug === slug)?.value;
    expect(value('uhis-primary-dropout-too-expensive-2024-25')).toBe(52);
    expect(value('uhis-secondary-dropout-too-expensive-2024-25')).toBe(45);
    expect(value('uhis-s4-retention-2021-22-to-2024-25')).toBe(41.5);
    expect(value('kampala-slums-adolescents-illicit-drug-use-2019-2020')).toBe(34.9);
    expect(value('enumeration-2017-kampala-living-on-streets')).toBe(2600);
    expect(value('unhs-2023-24-poverty-headcount-uganda')).toBe(16.1);
    expect(value('unhs-2023-24-primary-ner-uganda')).toBe(77.9);
    expect(value('unhs-primary-ner-figure-2023-24')).toBe(77.8);
    expect(value('unhs-2023-24-secondary-ner-uganda')).toBe(23.3);
  });
});
