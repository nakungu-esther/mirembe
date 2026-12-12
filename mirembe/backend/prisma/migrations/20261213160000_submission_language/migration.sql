-- Language of a public submission, kept separate from the original words.
ALTER TABLE "PublicReport" ADD COLUMN "submittedLanguage" TEXT NOT NULL DEFAULT 'en';
ALTER TABLE "MembershipApplication" ADD COLUMN "submittedLanguage" TEXT NOT NULL DEFAULT 'en';

-- Human translations of organisation and service copy. The original columns are not changed.
CREATE TABLE "ContentTranslation" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ContentTranslation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ContentTranslation_entityType_entityId_field_language_key" ON "ContentTranslation"("entityType", "entityId", "field", "language");
CREATE INDEX "ContentTranslation_entityType_entityId_language_idx" ON "ContentTranslation"("entityType", "entityId", "language");
