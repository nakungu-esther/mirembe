-- When a CBO accepts a report that was also sent to the administrator.
ALTER TABLE "ReportRecipient" ADD COLUMN "acceptedAt" TIMESTAMP(3);
