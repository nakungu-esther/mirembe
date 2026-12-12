-- National social statistics and their sources. Separate from platform records; only VERIFIED rows are public.
-- CreateEnum
CREATE TYPE "StatisticCategory" AS ENUM ('EDUCATION', 'STREET_CONNECTED_CHILDREN', 'SUBSTANCE_USE', 'CHILD_PROTECTION', 'POVERTY_BASIC_NEEDS');

-- CreateEnum
CREATE TYPE "StatisticUnit" AS ENUM ('PERCENT', 'COUNT');

-- CreateEnum
CREATE TYPE "StatisticValueQualifier" AS ENUM ('EXACT', 'APPROXIMATE', 'AT_LEAST');

-- CreateEnum
CREATE TYPE "GeographicLevel" AS ENUM ('NATIONAL', 'REGIONAL', 'SUB_REGIONAL', 'DISTRICT', 'CITY', 'COMMUNITY', 'STUDY_POPULATION');

-- CreateEnum
CREATE TYPE "StatisticVerificationStatus" AS ENUM ('PENDING_REVIEW', 'VERIFIED', 'REJECTED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "StatisticSource" (
    "id" TEXT NOT NULL,
    "organization" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "publicationYear" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StatisticSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialStatistic" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "StatisticCategory" NOT NULL,
    "indicatorCode" TEXT NOT NULL,
    "value" DECIMAL(16,3) NOT NULL,
    "valueQualifier" "StatisticValueQualifier" NOT NULL DEFAULT 'EXACT',
    "unit" "StatisticUnit" NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'Uganda',
    "geographicLevel" "GeographicLevel" NOT NULL,
    "geographicArea" TEXT NOT NULL,
    "populationGroup" TEXT NOT NULL,
    "ageRange" TEXT,
    "breakdownDimension" TEXT,
    "breakdownValue" TEXT,
    "dataPeriod" TEXT NOT NULL,
    "dataYear" INTEGER NOT NULL,
    "publicationYear" INTEGER NOT NULL,
    "sourceId" TEXT NOT NULL,
    "sourceLocation" TEXT,
    "methodology" TEXT NOT NULL,
    "caveats" TEXT,
    "isHeadline" BOOLEAN NOT NULL DEFAULT false,
    "verificationStatus" "StatisticVerificationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "lastVerifiedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "archivedAt" TIMESTAMP(3),
    "archiveReason" TEXT,
    "supersededById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialStatistic_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StatisticSource_url_key" ON "StatisticSource"("url");

-- CreateIndex
CREATE UNIQUE INDEX "SocialStatistic_slug_key" ON "SocialStatistic"("slug");

-- CreateIndex
CREATE INDEX "SocialStatistic_verificationStatus_category_idx" ON "SocialStatistic"("verificationStatus", "category");

-- CreateIndex
CREATE INDEX "SocialStatistic_indicatorCode_dataYear_idx" ON "SocialStatistic"("indicatorCode", "dataYear");

-- CreateIndex
CREATE INDEX "SocialStatistic_sourceId_idx" ON "SocialStatistic"("sourceId");

-- AddForeignKey
ALTER TABLE "SocialStatistic" ADD CONSTRAINT "SocialStatistic_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "StatisticSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialStatistic" ADD CONSTRAINT "SocialStatistic_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialStatistic" ADD CONSTRAINT "SocialStatistic_supersededById_fkey" FOREIGN KEY ("supersededById") REFERENCES "SocialStatistic"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialStatistic" ADD CONSTRAINT "SocialStatistic_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

