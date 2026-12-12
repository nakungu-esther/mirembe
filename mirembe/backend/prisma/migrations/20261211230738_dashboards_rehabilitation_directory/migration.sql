-- CreateEnum
CREATE TYPE "ServiceAvailability" AS ENUM ('AVAILABLE', 'LIMITED', 'WAITLIST', 'UNAVAILABLE');

-- CreateEnum
CREATE TYPE "LocationVisibility" AS ENUM ('EXACT', 'APPROXIMATE');

-- AlterEnum
ALTER TYPE "OrganizationType" ADD VALUE 'REHABILITATION_CENTRE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OrganizationVerificationStatus" ADD VALUE 'EXPIRED';
ALTER TYPE "OrganizationVerificationStatus" ADD VALUE 'UNAVAILABLE';

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'REHABILITATION_CENTRE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SupportCategory" ADD VALUE 'WOMEN_FAMILY';
ALTER TYPE "SupportCategory" ADD VALUE 'REHABILITATION';
ALTER TYPE "SupportCategory" ADD VALUE 'COUNSELLING';
ALTER TYPE "SupportCategory" ADD VALUE 'EMERGENCY';

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "acceptsPublicEnquiries" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "availability" "ServiceAvailability" NOT NULL DEFAULT 'AVAILABLE',
ADD COLUMN     "communitiesServed" TEXT,
ADD COLUMN     "howToRequestSupport" TEXT,
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "locationVisibility" "LocationVisibility" NOT NULL DEFAULT 'EXACT',
ADD COLUMN     "longitude" DOUBLE PRECISION,
ADD COLUMN     "operatingHours" TEXT,
ADD COLUMN     "publicLatitude" DOUBLE PRECISION,
ADD COLUMN     "publicLongitude" DOUBLE PRECISION,
ADD COLUMN     "registrationDetails" JSONB,
ADD COLUMN     "requiresReferral" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "verificationExpiresAt" TIMESTAMP(3),
ADD COLUMN     "verificationMethod" TEXT,
ADD COLUMN     "website" TEXT;

-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "applicationInstructions" TEXT,
ADD COLUMN     "assistanceType" TEXT,
ADD COLUMN     "availability" "ServiceAvailability" NOT NULL DEFAULT 'AVAILABLE',
ADD COLUMN     "availableCapacity" INTEGER,
ADD COLUMN     "districtsServed" TEXT[],
ADD COLUMN     "referralRequirements" TEXT,
ADD COLUMN     "targetBeneficiaries" TEXT[];

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "phone" TEXT;
