-- A report can be sent to more than one verified CBO when it is submitted.
CREATE TABLE "ReportRecipient" (
  "reportId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReportRecipient_pkey" PRIMARY KEY ("reportId", "organizationId")
);

CREATE INDEX "ReportRecipient_organizationId_idx" ON "ReportRecipient"("organizationId");

ALTER TABLE "ReportRecipient" ADD CONSTRAINT "ReportRecipient_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "PublicReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportRecipient" ADD CONSTRAINT "ReportRecipient_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
