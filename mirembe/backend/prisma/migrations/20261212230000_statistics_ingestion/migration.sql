-- CreateEnum
CREATE TYPE "StatisticConnector" AS ENUM ('SDMX_API', 'KNOEMA_CATALOGUE', 'WORDPRESS_MEDIA', 'CKAN_API', 'CSV_FILE', 'EXCEL_FILE', 'PDF_FILE');

-- CreateEnum
CREATE TYPE "StatisticSourceKind" AS ENUM ('NATIONAL_STATISTICS_OFFICE', 'OPEN_DATA_PLATFORM', 'GOVERNMENT_MINISTRY', 'UN_AGENCY', 'RESEARCH_INSTITUTION');

-- CreateEnum
CREATE TYPE "SyncFrequency" AS ENUM ('DAILY', 'WEEKLY');

-- CreateEnum
CREATE TYPE "PublicationFileType" AS ENUM ('API', 'CSV', 'EXCEL', 'PDF', 'DATASET');

-- CreateEnum
CREATE TYPE "PublicationStatus" AS ENUM ('DISCOVERED', 'EXTRACTED', 'NEEDS_REVIEW', 'NO_STATISTICS', 'IGNORED', 'REPLACED', 'FAILED');

-- CreateEnum
CREATE TYPE "SyncJobStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED');

-- CreateEnum
CREATE TYPE "SyncTrigger" AS ENUM ('SCHEDULED', 'MANUAL', 'RETRY');

-- CreateEnum
CREATE TYPE "ImportLogLevel" AS ENUM ('INFO', 'WARNING', 'ERROR');

-- CreateEnum
CREATE TYPE "StatisticOrigin" AS ENUM ('MANUAL', 'IMPORTED');

-- CreateEnum
CREATE TYPE "VerificationMethod" AS ENUM ('AUTOMATIC', 'MANUAL');

-- CreateEnum
CREATE TYPE "CandidateStatus" AS ENUM ('PENDING_REVIEW', 'PROMOTED', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "StatisticCategory" ADD VALUE 'FOOD_INSECURITY';
ALTER TYPE "StatisticCategory" ADD VALUE 'HEALTHCARE';
ALTER TYPE "StatisticCategory" ADD VALUE 'SHELTER';
ALTER TYPE "StatisticCategory" ADD VALUE 'DISABILITY';
ALTER TYPE "StatisticCategory" ADD VALUE 'GENDER_BASED_VIOLENCE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "StatisticUnit" ADD VALUE 'RATE_PER_1000';
ALTER TYPE "StatisticUnit" ADD VALUE 'RATE_PER_100000';

-- AlterTable
ALTER TABLE "StatisticSource" ADD COLUMN     "contentVersion" TEXT,
ADD COLUMN     "discoveredAt" TIMESTAMP(3),
ADD COLUMN     "discoveryStatus" "PublicationStatus",
ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "fileType" "PublicationFileType",
ADD COLUMN     "lastCheckedAt" TIMESTAMP(3),
ADD COLUMN     "publishedAt" TIMESTAMP(3),
ADD COLUMN     "relevance" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "replacedById" TEXT,
ADD COLUMN     "statusNote" TEXT,
ADD COLUMN     "trustedSourceId" TEXT;

-- AlterTable
ALTER TABLE "SocialStatistic" ADD COLUMN     "extractionMethod" TEXT,
ADD COLUMN     "importJobId" TEXT,
ADD COLUMN     "origin" "StatisticOrigin" NOT NULL DEFAULT 'MANUAL',
ADD COLUMN     "rawRecord" JSONB,
ADD COLUMN     "sourceRecordRef" TEXT,
ADD COLUMN     "trustedSourceId" TEXT,
ADD COLUMN     "validationChecks" JSONB,
ADD COLUMN     "verificationMethod" "VerificationMethod";

-- CreateTable
CREATE TABLE "TrustedStatisticSource" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "organization" TEXT NOT NULL,
    "kind" "StatisticSourceKind" NOT NULL,
    "connector" "StatisticConnector" NOT NULL,
    "baseUrl" TEXT NOT NULL,
    "allowedHosts" TEXT[],
    "config" JSONB NOT NULL DEFAULT '{}',
    "autoVerify" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "frequency" "SyncFrequency" NOT NULL DEFAULT 'WEEKLY',
    "lastSyncedAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "nextSyncAt" TIMESTAMP(3),
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrustedStatisticSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SourceSyncJob" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "trigger" "SyncTrigger" NOT NULL,
    "status" "SyncJobStatus" NOT NULL DEFAULT 'QUEUED',
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "runAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "heartbeatAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "publicationsFound" INTEGER NOT NULL DEFAULT 0,
    "publicationsNew" INTEGER NOT NULL DEFAULT 0,
    "publicationsUpdated" INTEGER NOT NULL DEFAULT 0,
    "statisticsCreated" INTEGER NOT NULL DEFAULT 0,
    "statisticsVerified" INTEGER NOT NULL DEFAULT 0,
    "statisticsForReview" INTEGER NOT NULL DEFAULT 0,
    "candidatesCreated" INTEGER NOT NULL DEFAULT 0,
    "duplicatesSkipped" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "triggeredById" TEXT,
    "retryOfId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SourceSyncJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StatisticImportLog" (
    "id" TEXT NOT NULL,
    "jobId" TEXT,
    "sourceId" TEXT,
    "publicationId" TEXT,
    "statisticId" TEXT,
    "candidateId" TEXT,
    "level" "ImportLogLevel" NOT NULL DEFAULT 'INFO',
    "action" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatisticImportLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StatisticVerificationHistory" (
    "id" TEXT NOT NULL,
    "statisticId" TEXT NOT NULL,
    "fromStatus" "StatisticVerificationStatus",
    "toStatus" "StatisticVerificationStatus" NOT NULL,
    "method" "VerificationMethod" NOT NULL,
    "actorId" TEXT,
    "checks" JSONB,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatisticVerificationHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StatisticCandidate" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "publicationId" TEXT NOT NULL,
    "jobId" TEXT,
    "extractionMethod" TEXT NOT NULL,
    "rawValue" TEXT NOT NULL,
    "value" DECIMAL(16,3),
    "unit" "StatisticUnit",
    "evidence" TEXT NOT NULL,
    "sourceLocation" TEXT NOT NULL,
    "suggestedCategory" "StatisticCategory",
    "yearsMentioned" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "reason" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "status" "CandidateStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "statisticId" TEXT,
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatisticCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TrustedStatisticSource_name_key" ON "TrustedStatisticSource"("name");

-- CreateIndex
CREATE INDEX "TrustedStatisticSource_isActive_nextSyncAt_idx" ON "TrustedStatisticSource"("isActive", "nextSyncAt");

-- CreateIndex
CREATE INDEX "SourceSyncJob_status_runAfter_idx" ON "SourceSyncJob"("status", "runAfter");

-- CreateIndex
CREATE INDEX "SourceSyncJob_sourceId_createdAt_idx" ON "SourceSyncJob"("sourceId", "createdAt");

-- CreateIndex
CREATE INDEX "StatisticImportLog_jobId_createdAt_idx" ON "StatisticImportLog"("jobId", "createdAt");

-- CreateIndex
CREATE INDEX "StatisticImportLog_statisticId_idx" ON "StatisticImportLog"("statisticId");

-- CreateIndex
CREATE INDEX "StatisticImportLog_publicationId_idx" ON "StatisticImportLog"("publicationId");

-- CreateIndex
CREATE INDEX "StatisticVerificationHistory_statisticId_createdAt_idx" ON "StatisticVerificationHistory"("statisticId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StatisticCandidate_dedupeKey_key" ON "StatisticCandidate"("dedupeKey");

-- CreateIndex
CREATE INDEX "StatisticCandidate_status_createdAt_idx" ON "StatisticCandidate"("status", "createdAt");

-- CreateIndex
CREATE INDEX "StatisticCandidate_publicationId_idx" ON "StatisticCandidate"("publicationId");

-- CreateIndex
CREATE INDEX "StatisticSource_discoveryStatus_idx" ON "StatisticSource"("discoveryStatus");

-- CreateIndex
CREATE UNIQUE INDEX "StatisticSource_trustedSourceId_externalId_key" ON "StatisticSource"("trustedSourceId", "externalId");

-- AddForeignKey
ALTER TABLE "StatisticSource" ADD CONSTRAINT "StatisticSource_trustedSourceId_fkey" FOREIGN KEY ("trustedSourceId") REFERENCES "TrustedStatisticSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatisticSource" ADD CONSTRAINT "StatisticSource_replacedById_fkey" FOREIGN KEY ("replacedById") REFERENCES "StatisticSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrustedStatisticSource" ADD CONSTRAINT "TrustedStatisticSource_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SourceSyncJob" ADD CONSTRAINT "SourceSyncJob_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "TrustedStatisticSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SourceSyncJob" ADD CONSTRAINT "SourceSyncJob_triggeredById_fkey" FOREIGN KEY ("triggeredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatisticImportLog" ADD CONSTRAINT "StatisticImportLog_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "SourceSyncJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatisticImportLog" ADD CONSTRAINT "StatisticImportLog_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "TrustedStatisticSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatisticImportLog" ADD CONSTRAINT "StatisticImportLog_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "StatisticSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatisticVerificationHistory" ADD CONSTRAINT "StatisticVerificationHistory_statisticId_fkey" FOREIGN KEY ("statisticId") REFERENCES "SocialStatistic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatisticVerificationHistory" ADD CONSTRAINT "StatisticVerificationHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatisticCandidate" ADD CONSTRAINT "StatisticCandidate_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "TrustedStatisticSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatisticCandidate" ADD CONSTRAINT "StatisticCandidate_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "StatisticSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatisticCandidate" ADD CONSTRAINT "StatisticCandidate_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialStatistic" ADD CONSTRAINT "SocialStatistic_trustedSourceId_fkey" FOREIGN KEY ("trustedSourceId") REFERENCES "TrustedStatisticSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- At most one queued or running synchronisation per source, so two workers (or a manual and a
-- scheduled trigger) can never import the same source at the same time.
CREATE UNIQUE INDEX "SourceSyncJob_one_active_per_source" ON "SourceSyncJob"("sourceId") WHERE "status" IN ('QUEUED', 'RUNNING');
