ALTER TYPE "StoredFilePurpose" ADD VALUE 'DIRECT_REFERRAL';

CREATE TYPE "ReferralOrigin" AS ENUM ('DIRECT_REFERRAL', 'SUPPORT_REQUEST');

ALTER TABLE "Referral"
  ALTER COLUMN "supportRequestId" DROP NOT NULL,
  ADD COLUMN "origin" "ReferralOrigin" NOT NULL DEFAULT 'SUPPORT_REQUEST',
  ADD COLUMN "cboId" TEXT,
  ADD COLUMN "serviceId" TEXT,
  ADD COLUMN "alternativeForId" TEXT,
  ADD COLUMN "caseReference" TEXT,
  ADD COLUMN "category" "SupportCategory",
  ADD COLUMN "reason" TEXT,
  ADD COLUMN "needDescription" TEXT,
  ADD COLUMN "district" TEXT,
  ADD COLUMN "subcounty" TEXT,
  ADD COLUMN "community" TEXT,
  ADD COLUMN "urgency" "Urgency",
  ADD COLUMN "peopleAffected" INTEGER,
  ADD COLUMN "preferredDate" TIMESTAMP(3),
  ADD COLUMN "consentedAt" TIMESTAMP(3),
  ADD COLUMN "message" TEXT,
  ADD COLUMN "documentIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "Referral"
  ADD CONSTRAINT "Referral_cboId_fkey" FOREIGN KEY ("cboId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Referral_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Referral_alternativeForId_fkey" FOREIGN KEY ("alternativeForId") REFERENCES "Referral"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Referral_origin_check" CHECK (
    ("origin" = 'SUPPORT_REQUEST' AND "supportRequestId" IS NOT NULL AND "cboId" IS NULL)
    OR ("origin" = 'DIRECT_REFERRAL' AND "supportRequestId" IS NULL AND "cboId" IS NOT NULL
      AND "serviceId" IS NOT NULL AND "caseReference" IS NOT NULL AND "category" IS NOT NULL
      AND "reason" IS NOT NULL AND "needDescription" IS NOT NULL AND "district" IS NOT NULL
      AND "subcounty" IS NOT NULL AND "community" IS NOT NULL AND "urgency" IS NOT NULL
      AND "peopleAffected" IS NOT NULL AND "peopleAffected" > 0
      AND "preferredDate" IS NOT NULL AND "consentedAt" IS NOT NULL)
  );

CREATE UNIQUE INDEX "Referral_cboId_ngoId_serviceId_caseReference_key"
  ON "Referral" ("cboId", "ngoId", "serviceId", "caseReference");
CREATE INDEX "Referral_cboId_status_idx" ON "Referral" ("cboId", "status");
CREATE INDEX "Referral_alternativeForId_idx" ON "Referral" ("alternativeForId");

CREATE TABLE "ReferralFollowUp" (
  "id" TEXT NOT NULL,
  "referralId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReferralFollowUp_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReferralFollowUp_referralId_fkey" FOREIGN KEY ("referralId") REFERENCES "Referral"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ReferralFollowUp_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ReferralFollowUp_referralId_createdAt_idx" ON "ReferralFollowUp" ("referralId", "createdAt");
