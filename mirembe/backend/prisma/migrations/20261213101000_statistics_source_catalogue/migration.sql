-- Starter publisher configurations. All extracted observations start in the review queue.
INSERT INTO "TrustedStatisticSource"
("id", "name", "organization", "kind", "connector", "baseUrl", "allowedHosts", "config", "autoVerify", "isActive", "frequency", "updatedAt")
VALUES
('503a6018-f4d0-44c1-8df4-6b9a3d124400', 'UBOS publications', 'Uganda Bureau of Statistics',
 'NATIONAL_STATISTICS_OFFICE', 'WORDPRESS_MEDIA', 'https://www.ubos.org', ARRAY['www.ubos.org'],
 '{"maxPages":2,"maxDocumentsPerRun":3,"maxCandidatesPerDocument":25}', false, true, 'WEEKLY', CURRENT_TIMESTAMP),
('503a6018-f4d0-44c1-8df4-6b9a3d124401', 'Uganda Open Data Platform', 'Uganda Open Data Platform',
 'OPEN_DATA_PLATFORM', 'UGANDA_OPEN_DATA', 'https://uod-server.aistudio.ug',
 ARRAY['uod-server.aistudio.ug','opendata.ug'], '{"maxPages":3}', false, true, 'WEEKLY', CURRENT_TIMESTAMP),
('503a6018-f4d0-44c1-8df4-6b9a3d124402', 'UNICEF Uganda data', 'UNICEF',
 'UN_AGENCY', 'SDMX_API', 'https://sdmx.data.unicef.org/ws/public/sdmxapi/rest', ARRAY['sdmx.data.unicef.org'],
 '{"indicators":[{"code":"PT_CHLD_Y0T4_REG","category":"CHILD_PROTECTION"}]}', false, true, 'WEEKLY', CURRENT_TIMESTAMP),
('503a6018-f4d0-44c1-8df4-6b9a3d124403', 'Uganda Violence Against Children Survey', 'Ministry of Gender, Labour and Social Development',
 'GOVERNMENT_MINISTRY', 'PDF_FILE', 'https://www.unicef.org/uganda', ARRAY['www.unicef.org'],
 '{"url":"https://www.unicef.org/uganda/media/2156/file/Violence%20Against%20Children%20Survey%202018.pdf","title":"Uganda Violence Against Children Survey: Findings from a National Survey, 2015","publicationYear":2018,"publishedBy":"Ministry of Gender, Labour and Social Development (with UBOS, CDC and UNICEF Uganda)","maxCandidates":30}', false, true, 'WEEKLY', CURRENT_TIMESTAMP),
('503a6018-f4d0-44c1-8df4-6b9a3d124404', 'Kampala adolescent substance-use study', 'BMC Public Health (peer-reviewed; Kalungi et al.)',
 'RESEARCH_INSTITUTION', 'PDF_FILE', 'https://bmcpublichealth.biomedcentral.com', ARRAY['bmcpublichealth.biomedcentral.com','link.springer.com'],
 '{"url":"https://bmcpublichealth.biomedcentral.com/counter/pdf/10.1186/s12889-024-19250-x","title":"Prevalence and factors associated with illicit drug and high-risk alcohol use among adolescents living in urban slums of Kampala, Uganda","publicationYear":2024,"maxCandidates":25}', false, true, 'WEEKLY', CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;
