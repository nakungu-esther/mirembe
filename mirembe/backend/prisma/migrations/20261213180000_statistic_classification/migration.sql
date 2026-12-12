CREATE TYPE "StatisticClassification" AS ENUM ('OFFICIAL_UGANDA_STATISTIC', 'UGANDA_RESEARCH_FINDING', 'HISTORICAL_UGANDA_ESTIMATE', 'DISTRICT_ADMINISTRATIVE_STATISTIC', 'CBO_REPORTED_ESTIMATE');

ALTER TABLE "SocialStatistic" ADD COLUMN "classification" "StatisticClassification" NOT NULL DEFAULT 'OFFICIAL_UGANDA_STATISTIC';

-- Peer-reviewed studies and figures limited to one study group are research findings, not national statistics.
UPDATE "SocialStatistic" AS s
SET "classification" = 'UGANDA_RESEARCH_FINDING'
FROM "StatisticSource" AS src
WHERE s."sourceId" = src.id
  AND (
    s."geographicLevel" IN ('STUDY_POPULATION', 'COMMUNITY')
    OR src.organization ILIKE '%peer-reviewed%'
  );

-- The 2017 street-children enumeration is a historical estimate. It is not a current count.
UPDATE "SocialStatistic" AS s
SET "classification" = 'HISTORICAL_UGANDA_ESTIMATE'
FROM "StatisticSource" AS src
WHERE s."sourceId" = src.id
  AND (src.organization ILIKE '%Retrak%' OR src.title ILIKE '%Enumeration of Children on the Streets%');

ALTER TABLE "NeedsAssessment" ADD COLUMN "genderBreakdown" TEXT;
ALTER TABLE "NeedsAssessment" ADD COLUMN "archivedAt" TIMESTAMP(3);
