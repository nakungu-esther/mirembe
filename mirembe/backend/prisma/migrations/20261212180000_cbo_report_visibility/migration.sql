CREATE TYPE "CboReportVisibility" AS ENUM ('ACTIVE', 'ARCHIVED', 'REMOVED');

ALTER TABLE "PublicReport"
ADD COLUMN "cboVisibility" "CboReportVisibility" NOT NULL DEFAULT 'ACTIVE';
