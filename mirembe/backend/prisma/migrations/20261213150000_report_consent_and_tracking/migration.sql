-- Public reports: where, how urgent, consent to share, and a tracking code.
-- Existing rows keep working: urgency defaults to MEDIUM and tracking stays reference-only until a new report is submitted.
ALTER TABLE "PublicReport" ADD COLUMN "subcounty" TEXT;
ALTER TABLE "PublicReport" ADD COLUMN "urgency" "Urgency" NOT NULL DEFAULT 'MEDIUM';
ALTER TABLE "PublicReport" ADD COLUMN "consentToShare" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PublicReport" ADD COLUMN "trackingCodeHash" TEXT;
