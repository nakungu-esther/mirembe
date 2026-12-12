-- Public listing flag for services (Find Support). Existing services stay publicly listed.
ALTER TABLE "Service" ADD COLUMN "isPubliclyListed" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX "Service_isActive_isPubliclyListed_idx" ON "Service"("isActive", "isPubliclyListed");
