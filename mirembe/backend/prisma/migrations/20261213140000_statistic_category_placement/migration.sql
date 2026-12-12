-- Move existing figures into the category that matches what they measure.
-- Values, sources and verification status are left unchanged. Shelter and
-- gender-based violence stay empty until a figure is verified from a source.
UPDATE "SocialStatistic"
SET "category" = 'DISABILITY', "updatedAt" = CURRENT_TIMESTAMP
WHERE "slug" IN (
  'census-2024-children-with-disability-2-17',
  'census-2024-children-with-disability-2-17-share'
) AND "category" = 'POVERTY_BASIC_NEEDS';

UPDATE "SocialStatistic"
SET "category" = 'HEALTHCARE', "updatedAt" = CURRENT_TIMESTAMP
WHERE "indicatorCode" IN ('UHIS_HEALTH_NOT_CONSULTED_TOO_COSTLY', 'UDHS_STUNTING_UNDER_5')
  AND "category" = 'POVERTY_BASIC_NEEDS';
