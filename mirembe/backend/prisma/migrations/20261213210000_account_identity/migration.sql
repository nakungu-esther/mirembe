-- The person who opens an organisation account. Existing accounts stay without one.
CREATE TYPE "IdentityDocumentKind" AS ENUM ('NATIONAL_ID', 'PASSPORT', 'REFUGEE_ID');

ALTER TABLE "User" ADD COLUMN "identityKind" "IdentityDocumentKind",
ADD COLUMN "identityNumber" TEXT;

CREATE UNIQUE INDEX "User_identityKind_identityNumber_key" ON "User"("identityKind", "identityNumber");
