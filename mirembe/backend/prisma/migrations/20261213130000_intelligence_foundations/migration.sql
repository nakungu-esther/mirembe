-- Intelligence records and extra capacity states. Additive only: no rows are changed or removed.
ALTER TYPE "ServiceAvailability" ADD VALUE 'FULL';
ALTER TYPE "ServiceAvailability" ADD VALUE 'TEMPORARILY_UNAVAILABLE';
ALTER TYPE "ServiceAvailability" ADD VALUE 'CLOSED';

CREATE TYPE "WorkflowEventType" AS ENUM (
  'REPORT_ASSIGNED', 'SUPPORT_REQUEST_CREATED', 'REFERRAL_SUBMITTED', 'REFERRAL_DISPATCHED',
  'REFERRAL_ACCEPTED', 'REFERRAL_DECLINED', 'INFORMATION_REQUESTED', 'REFERRAL_UNANSWERED',
  'INTERVENTION_STARTED', 'INTERVENTION_PROGRESSED', 'INTERVENTION_COMPLETED',
  'OUTCOME_CONFIRMED', 'CASE_ESCALATED'
);
CREATE TYPE "AutomationTaskStatus" AS ENUM ('PENDING', 'DONE', 'CANCELLED');
CREATE TYPE "AiInteractionStatus" AS ENUM ('SUCCEEDED', 'UNAVAILABLE', 'INVALID_OUTPUT', 'FAILED');
CREATE TYPE "RecommendationFeedback" AS ENUM ('HELPFUL', 'NOT_HELPFUL', 'OVERRIDDEN');

CREATE TABLE "WorkflowEvent" (
  "id" TEXT NOT NULL,
  "type" "WorkflowEventType" NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "actorId" TEXT,
  "supportRequestId" TEXT,
  "referralId" TEXT,
  "reportId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WorkflowEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AutomationTask" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "supportRequestId" TEXT,
  "referralId" TEXT,
  "kind" TEXT NOT NULL,
  "dueAt" TIMESTAMP(3),
  "status" "AutomationTaskStatus" NOT NULL DEFAULT 'PENDING',
  "idempotencyKey" TEXT NOT NULL,
  "cancelledById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AutomationTask_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AiInteraction" (
  "id" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "organizationId" TEXT,
  "purpose" TEXT NOT NULL,
  "model" TEXT,
  "status" "AiInteractionStatus" NOT NULL,
  "durationMs" INTEGER,
  "recordRefs" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiInteraction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Recommendation" (
  "id" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "supportRequestId" TEXT,
  "providerId" TEXT NOT NULL,
  "score" INTEGER NOT NULL,
  "explanation" TEXT NOT NULL,
  "rejectionReasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "selected" BOOLEAN NOT NULL DEFAULT false,
  "selectedAt" TIMESTAMP(3),
  "feedback" "RecommendationFeedback",
  "feedbackNote" TEXT,
  "source" TEXT NOT NULL DEFAULT 'DETERMINISTIC',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Recommendation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CaseSummary" (
  "id" TEXT NOT NULL,
  "supportRequestId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "sourceIds" JSONB NOT NULL,
  "facts" JSONB NOT NULL,
  "summary" TEXT,
  "generatedBy" TEXT NOT NULL,
  "model" TEXT,
  "correctedText" TEXT,
  "correctedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CaseSummary_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WorkflowEvent_idempotencyKey_key" ON "WorkflowEvent"("idempotencyKey");
CREATE INDEX "WorkflowEvent_organizationId_createdAt_idx" ON "WorkflowEvent"("organizationId", "createdAt");
CREATE INDEX "WorkflowEvent_supportRequestId_createdAt_idx" ON "WorkflowEvent"("supportRequestId", "createdAt");
CREATE UNIQUE INDEX "AutomationTask_idempotencyKey_key" ON "AutomationTask"("idempotencyKey");
CREATE INDEX "AutomationTask_organizationId_status_dueAt_idx" ON "AutomationTask"("organizationId", "status", "dueAt");
CREATE INDEX "AiInteraction_organizationId_createdAt_idx" ON "AiInteraction"("organizationId", "createdAt");
CREATE INDEX "AiInteraction_purpose_status_idx" ON "AiInteraction"("purpose", "status");
CREATE INDEX "Recommendation_organizationId_supportRequestId_createdAt_idx" ON "Recommendation"("organizationId", "supportRequestId", "createdAt");
CREATE INDEX "Recommendation_batchId_idx" ON "Recommendation"("batchId");
CREATE INDEX "CaseSummary_supportRequestId_createdAt_idx" ON "CaseSummary"("supportRequestId", "createdAt");

ALTER TABLE "WorkflowEvent" ADD CONSTRAINT "WorkflowEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkflowEvent" ADD CONSTRAINT "WorkflowEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "WorkflowEvent" ADD CONSTRAINT "WorkflowEvent_supportRequestId_fkey" FOREIGN KEY ("supportRequestId") REFERENCES "SupportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkflowEvent" ADD CONSTRAINT "WorkflowEvent_referralId_fkey" FOREIGN KEY ("referralId") REFERENCES "Referral"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AutomationTask" ADD CONSTRAINT "AutomationTask_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AutomationTask" ADD CONSTRAINT "AutomationTask_supportRequestId_fkey" FOREIGN KEY ("supportRequestId") REFERENCES "SupportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AutomationTask" ADD CONSTRAINT "AutomationTask_referralId_fkey" FOREIGN KEY ("referralId") REFERENCES "Referral"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AutomationTask" ADD CONSTRAINT "AutomationTask_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AiInteraction" ADD CONSTRAINT "AiInteraction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AiInteraction" ADD CONSTRAINT "AiInteraction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Recommendation" ADD CONSTRAINT "Recommendation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Recommendation" ADD CONSTRAINT "Recommendation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Recommendation" ADD CONSTRAINT "Recommendation_supportRequestId_fkey" FOREIGN KEY ("supportRequestId") REFERENCES "SupportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Recommendation" ADD CONSTRAINT "Recommendation_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CaseSummary" ADD CONSTRAINT "CaseSummary_supportRequestId_fkey" FOREIGN KEY ("supportRequestId") REFERENCES "SupportRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CaseSummary" ADD CONSTRAINT "CaseSummary_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CaseSummary" ADD CONSTRAINT "CaseSummary_correctedById_fkey" FOREIGN KEY ("correctedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
