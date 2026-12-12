ALTER TYPE "OrganizationVerificationStatus" ADD VALUE 'SUSPENDED';
ALTER TYPE "StoredFilePurpose" ADD VALUE 'VERIFICATION_EVIDENCE';

CREATE TYPE "VerificationCheckKind" AS ENUM ('URSB_REGISTRATION','NGO_CERTIFICATE','NGO_PERMIT','CBO_CERTIFICATE','CBO_PERMIT','REHAB_REGISTRATION','REHAB_LICENCE');
CREATE TYPE "VerificationCheckStatus" AS ENUM ('NOT_STARTED','PENDING_DOCUMENTS','PENDING_EXTERNAL_VERIFICATION','PENDING_AUTHORITY_CONFIRMATION','VERIFIED','EXPIRED','REQUIRES_REVIEW','VERIFICATION_FAILED','SUSPENDED');
CREATE TYPE "VerificationResult" AS ENUM ('MANUAL_CONFIRMATION_REQUIRED','RECORD_FOUND','RECORD_NOT_FOUND','DETAILS_MISMATCH','REGISTRY_UNAVAILABLE','NOT_APPLICABLE','DOCUMENTS_REQUESTED');

ALTER TABLE "VerificationDocument"
  ADD COLUMN "fileId" TEXT,
  ADD COLUMN "checkKind" "VerificationCheckKind",
  ADD COLUMN "withdrawnAt" TIMESTAMP(3),
  ADD COLUMN "extraction" JSONB;
CREATE UNIQUE INDEX "VerificationDocument_fileId_key" ON "VerificationDocument" ("fileId");
CREATE UNIQUE INDEX "StoredFile_id_organizationId_key" ON "StoredFile" ("id","organizationId");
CREATE UNIQUE INDEX "VerificationDocument_id_organizationId_key" ON "VerificationDocument" ("id","organizationId");
ALTER TABLE "VerificationDocument"
  ADD CONSTRAINT "VerificationDocument_fileId_organizationId_fkey" FOREIGN KEY ("fileId","organizationId") REFERENCES "StoredFile" ("id","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "OrganizationVerificationCheck" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "kind" "VerificationCheckKind" NOT NULL,
  "status" "VerificationCheckStatus" NOT NULL DEFAULT 'NOT_STARTED',
  "result" "VerificationResult",
  "provider" TEXT NOT NULL,
  "observed" JSONB,
  "evidenceDocumentId" TEXT,
  "authorityReference" TEXT,
  "reviewerId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "applicantConfirmedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "reason" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OrganizationVerificationCheck_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OrganizationVerificationCheck_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "OrganizationVerificationCheck_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "OrganizationVerificationCheck_evidenceDocumentId_organizationId_fkey" FOREIGN KEY ("evidenceDocumentId","organizationId") REFERENCES "VerificationDocument" ("id","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "OrganizationVerificationCheck_organizationId_kind_key" ON "OrganizationVerificationCheck"("organizationId","kind");
CREATE INDEX "OrganizationVerificationCheck_kind_status_idx" ON "OrganizationVerificationCheck"("kind","status");
CREATE INDEX "Organization_verificationStatus_verificationExpiresAt_idx" ON "Organization"("verificationStatus","verificationExpiresAt");
