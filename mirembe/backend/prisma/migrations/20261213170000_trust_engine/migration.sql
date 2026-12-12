CREATE TYPE "FraudAlertKind" AS ENUM ('DUPLICATE_REGISTRATION_NUMBER', 'DUPLICATE_DOCUMENT', 'NAME_MISMATCH', 'REPEATED_REGISTRATION', 'EXPIRED_PERMIT', 'PROFILE_CHANGE');
CREATE TYPE "FraudAlertStatus" AS ENUM ('OPEN', 'UNDER_INVESTIGATION', 'DISMISSED', 'CONFIRMED');
CREATE TYPE "FraudComplaintCategory" AS ENUM ('FAKE_ORGANISATION', 'IMPERSONATION', 'FORGED_CERTIFICATE', 'UNAUTHORISED_FUNDRAISING', 'PAYMENT_FOR_REFERRAL', 'SERVICE_MISREPRESENTATION', 'BENEFICIARY_MISUSE', 'OTHER');
CREATE TYPE "FraudComplaintStatus" AS ENUM ('SUBMITTED', 'UNDER_INVESTIGATION', 'ADDITIONAL_INFORMATION_REQUIRED', 'SUBSTANTIATED', 'UNSUBSTANTIATED', 'RESOLVED', 'CLOSED');
CREATE TYPE "OperationalCheckKind" AS ENUM ('OFFICE_ADDRESS', 'CONTACT', 'SITE_VISIT', 'SERVICE', 'CAPACITY');
CREATE TYPE "RepresentativeCheckStatus" AS ENUM ('RECORDED', 'CONTACT_CHECKED', 'AUTHORISATION_ON_FILE');

CREATE TABLE "FraudAlert" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "kind" "FraudAlertKind" NOT NULL,
  "status" "FraudAlertStatus" NOT NULL DEFAULT 'OPEN',
  "fingerprint" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "evidence" JSONB NOT NULL,
  "investigatorId" TEXT,
  "findings" TEXT,
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FraudAlert_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FraudAlert_status_createdAt_idx" ON "FraudAlert"("status", "createdAt");
CREATE INDEX "FraudAlert_organizationId_kind_fingerprint_idx" ON "FraudAlert"("organizationId", "kind", "fingerprint");
ALTER TABLE "FraudAlert" ADD CONSTRAINT "FraudAlert_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FraudAlert" ADD CONSTRAINT "FraudAlert_investigatorId_fkey" FOREIGN KEY ("investigatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "FraudComplaint" (
  "id" TEXT NOT NULL,
  "referenceNumber" TEXT NOT NULL,
  "organizationId" TEXT,
  "organisationName" TEXT NOT NULL,
  "category" "FraudComplaintCategory" NOT NULL,
  "description" TEXT NOT NULL,
  "confidential" BOOLEAN NOT NULL DEFAULT true,
  "reporterName" TEXT,
  "reporterContact" TEXT,
  "reporterUserId" TEXT,
  "status" "FraudComplaintStatus" NOT NULL DEFAULT 'SUBMITTED',
  "investigatorId" TEXT,
  "investigationNotes" TEXT,
  "resolution" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FraudComplaint_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FraudComplaint_referenceNumber_key" ON "FraudComplaint"("referenceNumber");
CREATE INDEX "FraudComplaint_status_createdAt_idx" ON "FraudComplaint"("status", "createdAt");
CREATE INDEX "FraudComplaint_organizationId_idx" ON "FraudComplaint"("organizationId");
ALTER TABLE "FraudComplaint" ADD CONSTRAINT "FraudComplaint_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FraudComplaint" ADD CONSTRAINT "FraudComplaint_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FraudComplaint" ADD CONSTRAINT "FraudComplaint_investigatorId_fkey" FOREIGN KEY ("investigatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "OperationalVerification" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "kind" "OperationalCheckKind" NOT NULL,
  "observedAt" TIMESTAMP(3) NOT NULL,
  "notes" TEXT NOT NULL,
  "locationNote" TEXT,
  "evidenceDocumentId" TEXT,
  "reviewerId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OperationalVerification_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OperationalVerification_organizationId_kind_idx" ON "OperationalVerification"("organizationId", "kind");
ALTER TABLE "OperationalVerification" ADD CONSTRAINT "OperationalVerification_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OperationalVerification" ADD CONSTRAINT "OperationalVerification_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "RepresentativeVerification" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "fullName" TEXT NOT NULL,
  "position" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT,
  "relationship" TEXT NOT NULL,
  "emailDomainMatchesWebsite" BOOLEAN NOT NULL,
  "authorisationDocumentId" TEXT,
  "status" "RepresentativeCheckStatus" NOT NULL,
  "note" TEXT NOT NULL,
  "reviewerId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RepresentativeVerification_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RepresentativeVerification_organizationId_idx" ON "RepresentativeVerification"("organizationId");
ALTER TABLE "RepresentativeVerification" ADD CONSTRAINT "RepresentativeVerification_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RepresentativeVerification" ADD CONSTRAINT "RepresentativeVerification_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "StoredFile_sha256_idx" ON "StoredFile"("sha256");
