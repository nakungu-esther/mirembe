-- Find Support enquiries: contact details left (with consent) for matching organisations.
CREATE TYPE "EnquiryStatus" AS ENUM ('NEW', 'CONTACTED', 'CLOSED');

CREATE TABLE "SupportEnquiry" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "message" TEXT,
    "criteria" JSONB NOT NULL,
    "consentedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupportEnquiry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SupportEnquiryRecipient" (
    "id" TEXT NOT NULL,
    "enquiryId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "serviceIds" TEXT[],
    "status" "EnquiryStatus" NOT NULL DEFAULT 'NEW',
    "note" TEXT,
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SupportEnquiryRecipient_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SupportEnquiry_createdAt_idx" ON "SupportEnquiry"("createdAt");
CREATE INDEX "SupportEnquiryRecipient_organizationId_status_createdAt_idx" ON "SupportEnquiryRecipient"("organizationId", "status", "createdAt");
CREATE UNIQUE INDEX "SupportEnquiryRecipient_enquiryId_organizationId_key" ON "SupportEnquiryRecipient"("enquiryId", "organizationId");

ALTER TABLE "SupportEnquiryRecipient" ADD CONSTRAINT "SupportEnquiryRecipient_enquiryId_fkey" FOREIGN KEY ("enquiryId") REFERENCES "SupportEnquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupportEnquiryRecipient" ADD CONSTRAINT "SupportEnquiryRecipient_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
