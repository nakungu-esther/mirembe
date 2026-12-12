-- CBO operations: staff roles and invitations, private file storage, membership, needs assessments,
-- compliance reports, case outcomes, escalation history; admin report verification; extra service,
-- organisation, support request, referral and intervention fields. Additive only: no data is changed or removed.
-- CreateEnum
CREATE TYPE "CboStaffRole" AS ENUM ('CBO_ADMINISTRATOR', 'CASE_COORDINATOR', 'COMMUNITY_OUTREACH_OFFICER', 'MEMBERSHIP_OFFICER', 'REPORTING_OFFICER');


-- CreateEnum
CREATE TYPE "StoredFilePurpose" AS ENUM ('SUPPORT_REQUEST', 'NEEDS_ASSESSMENT', 'CASE_OUTCOME', 'INTERVENTION_EVIDENCE', 'SERVICE', 'MEMBERSHIP', 'ORGANISATION_DOCUMENT', 'COMPLIANCE');


-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('PENDING', 'MORE_INFORMATION_REQUIRED', 'APPROVED', 'DECLINED', 'DEACTIVATED');


-- CreateEnum
CREATE TYPE "ComplianceReportType" AS ENUM ('ACTIVITY_REPORT', 'FINANCIAL_REPORT', 'WORK_PLAN_BUDGET', 'ANNUAL_RETURN');


-- CreateEnum
CREATE TYPE "ComplianceReportStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED', 'CHANGES_REQUESTED');


-- CreateEnum
CREATE TYPE "CaseOutcomeStatus" AS ENUM ('SUCCESSFULLY_SUPPORTED', 'PARTIALLY_SUPPORTED', 'UNRESOLVED', 'REFERRED_TO_ANOTHER_PROVIDER', 'CLOSED_WITH_EXPLANATION');


-- CreateEnum
CREATE TYPE "EscalationNoteKind" AS ENUM ('FOLLOW_UP', 'ALTERNATIVE_PROVIDER_REQUEST', 'ADMIN_ESCALATION');


-- AlterTable
ALTER TABLE "User" ADD COLUMN     "deactivationReason" TEXT,
ADD COLUMN     "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "staffRole" "CboStaffRole";


-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "governanceStructure" TEXT,
ADD COLUMN     "leadership" JSONB,
ADD COLUMN     "parish" TEXT,
ADD COLUMN     "subcounty" TEXT;


-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "contactEmail" TEXT,
ADD COLUMN     "contactPerson" TEXT,
ADD COLUMN     "contactPhone" TEXT,
ADD COLUMN     "documentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "subcounties" TEXT[] DEFAULT ARRAY[]::TEXT[];


-- AlterTable
ALTER TABLE "PublicReport" ADD COLUMN     "verificationNotes" TEXT,
ADD COLUMN     "verifiedAt" TIMESTAMP(3),
ADD COLUMN     "verifiedById" TEXT;


-- AlterTable
ALTER TABLE "SupportRequest" ADD COLUMN     "additionalInformation" TEXT,
ADD COLUMN     "documentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "expectedAssistanceDate" TIMESTAMP(3),
ADD COLUMN     "subcounty" TEXT;


-- AlterTable
ALTER TABLE "Referral" ADD COLUMN     "cancellationReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3);


-- AlterTable
ALTER TABLE "Intervention" ADD COLUMN     "challenges" TEXT,
ADD COLUMN     "evidenceFileIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "evidenceSummary" TEXT,
ADD COLUMN     "expectedCompletionDate" TIMESTAMP(3),
ADD COLUMN     "updateRequestNote" TEXT,
ADD COLUMN     "updateRequestedAt" TIMESTAMP(3);


-- CreateTable
CREATE TABLE "OrganizationInvitation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "staffRole" "CboStaffRole" NOT NULL,
    "permissions" TEXT[],
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "acceptedUserId" TEXT,
    "revokedAt" TIMESTAMP(3),
    "invitedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrganizationInvitation_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE "StoredFile" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "uploadedById" TEXT,
    "purpose" "StoredFilePurpose" NOT NULL,
    "label" TEXT,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoredFile_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE "MembershipApplication" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "district" TEXT NOT NULL,
    "subcounty" TEXT,
    "reason" TEXT NOT NULL,
    "experience" TEXT,
    "documentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "consentedAt" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'PUBLIC',
    "recordedById" TEXT,
    "status" "MembershipStatus" NOT NULL DEFAULT 'PENDING',
    "decisionReason" TEXT,
    "informationRequest" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "deactivatedAt" TIMESTAMP(3),
    "deactivationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MembershipApplication_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE "NeedsAssessment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "subcounty" TEXT NOT NULL,
    "parish" TEXT,
    "village" TEXT,
    "assessmentDate" TIMESTAMP(3) NOT NULL,
    "category" "SupportCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "estimatedAffected" INTEGER,
    "ageGroup" TEXT,
    "evidenceSource" TEXT NOT NULL,
    "priority" "Urgency" NOT NULL,
    "existingInterventions" TEXT,
    "unmetNeeds" TEXT NOT NULL,
    "recommendedSupport" TEXT NOT NULL,
    "documentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NeedsAssessment_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE "ComplianceReport" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "type" "ComplianceReportType" NOT NULL,
    "title" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "summary" TEXT,
    "totalIncome" DECIMAL(16,2),
    "totalExpenditure" DECIMAL(16,2),
    "budgetAmount" DECIMAL(16,2),
    "documentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "ComplianceReportStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ComplianceReport_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE "CaseOutcome" (
    "id" TEXT NOT NULL,
    "supportRequestId" TEXT NOT NULL,
    "interventionId" TEXT,
    "status" "CaseOutcomeStatus" NOT NULL,
    "assistanceReceived" TEXT NOT NULL,
    "peopleSupported" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "remainingNeeds" TEXT,
    "followUpRequired" BOOLEAN NOT NULL DEFAULT false,
    "followUpDate" TIMESTAMP(3),
    "documentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "confirmedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CaseOutcome_pkey" PRIMARY KEY ("id")
);


-- CreateTable
CREATE TABLE "EscalationNote" (
    "id" TEXT NOT NULL,
    "supportRequestId" TEXT NOT NULL,
    "authorId" TEXT,
    "kind" "EscalationNoteKind" NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EscalationNote_pkey" PRIMARY KEY ("id")
);


-- CreateIndex
CREATE UNIQUE INDEX "OrganizationInvitation_tokenHash_key" ON "OrganizationInvitation"("tokenHash");


-- CreateIndex
CREATE INDEX "OrganizationInvitation_organizationId_createdAt_idx" ON "OrganizationInvitation"("organizationId", "createdAt");


-- CreateIndex
CREATE UNIQUE INDEX "StoredFile_storageKey_key" ON "StoredFile"("storageKey");


-- CreateIndex
CREATE INDEX "StoredFile_organizationId_purpose_idx" ON "StoredFile"("organizationId", "purpose");


-- CreateIndex
CREATE INDEX "MembershipApplication_organizationId_status_createdAt_idx" ON "MembershipApplication"("organizationId", "status", "createdAt");


-- CreateIndex
CREATE INDEX "NeedsAssessment_organizationId_assessmentDate_idx" ON "NeedsAssessment"("organizationId", "assessmentDate");


-- CreateIndex
CREATE INDEX "NeedsAssessment_organizationId_category_idx" ON "NeedsAssessment"("organizationId", "category");


-- CreateIndex
CREATE INDEX "ComplianceReport_organizationId_type_periodEnd_idx" ON "ComplianceReport"("organizationId", "type", "periodEnd");


-- CreateIndex
CREATE INDEX "ComplianceReport_status_idx" ON "ComplianceReport"("status");


-- CreateIndex
CREATE INDEX "CaseOutcome_supportRequestId_createdAt_idx" ON "CaseOutcome"("supportRequestId", "createdAt");


-- CreateIndex
CREATE INDEX "EscalationNote_supportRequestId_createdAt_idx" ON "EscalationNote"("supportRequestId", "createdAt");


-- AddForeignKey
ALTER TABLE "PublicReport" ADD CONSTRAINT "PublicReport_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "OrganizationInvitation" ADD CONSTRAINT "OrganizationInvitation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "OrganizationInvitation" ADD CONSTRAINT "OrganizationInvitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "MembershipApplication" ADD CONSTRAINT "MembershipApplication_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "MembershipApplication" ADD CONSTRAINT "MembershipApplication_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "MembershipApplication" ADD CONSTRAINT "MembershipApplication_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "NeedsAssessment" ADD CONSTRAINT "NeedsAssessment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "NeedsAssessment" ADD CONSTRAINT "NeedsAssessment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "ComplianceReport" ADD CONSTRAINT "ComplianceReport_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "ComplianceReport" ADD CONSTRAINT "ComplianceReport_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "ComplianceReport" ADD CONSTRAINT "ComplianceReport_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "CaseOutcome" ADD CONSTRAINT "CaseOutcome_supportRequestId_fkey" FOREIGN KEY ("supportRequestId") REFERENCES "SupportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "CaseOutcome" ADD CONSTRAINT "CaseOutcome_interventionId_fkey" FOREIGN KEY ("interventionId") REFERENCES "Intervention"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "CaseOutcome" ADD CONSTRAINT "CaseOutcome_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "EscalationNote" ADD CONSTRAINT "EscalationNote_supportRequestId_fkey" FOREIGN KEY ("supportRequestId") REFERENCES "SupportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- AddForeignKey
ALTER TABLE "EscalationNote" ADD CONSTRAINT "EscalationNote_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
