ALTER TABLE "Organization" ADD COLUMN "capacityReportedAt" TIMESTAMP(3);
ALTER TABLE "Service" ADD COLUMN "capacityReportedAt" TIMESTAMP(3);
CREATE INDEX "AuditLog_entityType_entityId_action_createdAt_idx"
  ON "AuditLog" ("entityType", "entityId", "action", "createdAt");
