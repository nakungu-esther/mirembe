-- CreateEnum
CREATE TYPE "VerificationDocumentType" AS ENUM ('REGISTRATION_CERTIFICATE', 'OPERATING_PERMIT', 'CONSTITUTION', 'TAX_CLEARANCE', 'REFERENCE_LETTER', 'OTHER');

-- AlterEnum
ALTER TYPE "OrganizationVerificationStatus" ADD VALUE 'UNDER_REVIEW';

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "contactPerson" TEXT,
ADD COLUMN     "rejectionReason" TEXT,
ADD COLUMN     "reviewStartedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "VerificationDocument" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "type" "VerificationDocumentType" NOT NULL,
    "title" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "note" TEXT,
    "submittedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VerificationDocument_organizationId_idx" ON "VerificationDocument"("organizationId");

-- AddForeignKey
ALTER TABLE "VerificationDocument" ADD CONSTRAINT "VerificationDocument_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationDocument" ADD CONSTRAINT "VerificationDocument_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
