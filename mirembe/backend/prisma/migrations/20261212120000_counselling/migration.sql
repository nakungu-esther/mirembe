-- CreateEnum
CREATE TYPE "CounsellingType" AS ENUM ('INDIVIDUAL', 'GROUP', 'FAMILY', 'ADDICTION', 'MENTAL_HEALTH', 'TRAUMA', 'CRISIS', 'RELAPSE_PREVENTION', 'AFTERCARE');

-- CreateEnum
CREATE TYPE "DeliveryMode" AS ENUM ('IN_PERSON', 'REMOTE');

-- CreateEnum
CREATE TYPE "CredentialStatus" AS ENUM ('NOT_PROVIDED', 'UNVERIFIED', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "CounsellingSessionStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'MISSED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "counsellingTypes" "CounsellingType"[] DEFAULT ARRAY[]::"CounsellingType"[],
ADD COLUMN     "deliveryModes" "DeliveryMode"[] DEFAULT ARRAY[]::"DeliveryMode"[];

-- AlterTable
ALTER TABLE "Intervention" ADD COLUMN     "counsellorId" TEXT;

-- CreateTable
CREATE TABLE "Counsellor" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "qualifications" TEXT NOT NULL,
    "specialisations" "CounsellingType"[] DEFAULT ARRAY[]::"CounsellingType"[],
    "deliveryModes" "DeliveryMode"[] DEFAULT ARRAY[]::"DeliveryMode"[],
    "availability" "ServiceAvailability" NOT NULL DEFAULT 'AVAILABLE',
    "availabilityNote" TEXT,
    "registrationBody" TEXT,
    "registrationNumber" TEXT,
    "credentialStatus" "CredentialStatus" NOT NULL DEFAULT 'NOT_PROVIDED',
    "credentialReviewNote" TEXT,
    "credentialReviewedAt" TIMESTAMP(3),
    "credentialReviewedById" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Counsellor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CounsellingSession" (
    "id" TEXT NOT NULL,
    "interventionId" TEXT NOT NULL,
    "counsellorId" TEXT NOT NULL,
    "type" "CounsellingType" NOT NULL,
    "deliveryMode" "DeliveryMode" NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER,
    "isFollowUp" BOOLEAN NOT NULL DEFAULT false,
    "status" "CounsellingSessionStatus" NOT NULL DEFAULT 'SCHEDULED',
    "completedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CounsellingSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CounsellingNote" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "encryptedBody" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CounsellingNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Counsellor_organizationId_isActive_idx" ON "Counsellor"("organizationId", "isActive");

-- CreateIndex
CREATE INDEX "Counsellor_credentialStatus_idx" ON "Counsellor"("credentialStatus");

-- CreateIndex
CREATE INDEX "CounsellingSession_interventionId_scheduledAt_idx" ON "CounsellingSession"("interventionId", "scheduledAt");

-- CreateIndex
CREATE INDEX "CounsellingSession_counsellorId_scheduledAt_idx" ON "CounsellingSession"("counsellorId", "scheduledAt");

-- CreateIndex
CREATE INDEX "CounsellingNote_sessionId_createdAt_idx" ON "CounsellingNote"("sessionId", "createdAt");

-- AddForeignKey
ALTER TABLE "Intervention" ADD CONSTRAINT "Intervention_counsellorId_fkey" FOREIGN KEY ("counsellorId") REFERENCES "Counsellor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Counsellor" ADD CONSTRAINT "Counsellor_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Counsellor" ADD CONSTRAINT "Counsellor_credentialReviewedById_fkey" FOREIGN KEY ("credentialReviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CounsellingSession" ADD CONSTRAINT "CounsellingSession_interventionId_fkey" FOREIGN KEY ("interventionId") REFERENCES "Intervention"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CounsellingSession" ADD CONSTRAINT "CounsellingSession_counsellorId_fkey" FOREIGN KEY ("counsellorId") REFERENCES "Counsellor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CounsellingSession" ADD CONSTRAINT "CounsellingSession_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CounsellingNote" ADD CONSTRAINT "CounsellingNote_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "CounsellingSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CounsellingNote" ADD CONSTRAINT "CounsellingNote_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

