-- The publisher's alternate route returned HTML. Keep the same source and use its verified PDF route.
UPDATE "TrustedStatisticSource"
SET "config" = jsonb_set(
      "config", '{url}', to_jsonb('https://link.springer.com/content/pdf/10.1186/s12889-024-19250-x.pdf'::text)
    ),
    "nextSyncAt" = CURRENT_TIMESTAMP,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = '503a6018-f4d0-44c1-8df4-6b9a3d124404'
  AND "config"->>'url' = 'https://bmcpublichealth.biomedcentral.com/counter/pdf/10.1186/s12889-024-19250-x';
