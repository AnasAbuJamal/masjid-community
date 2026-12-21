-- F-039, F-042, F-043: Independent role grant reviews, bounded push devices, and deletion legal-hold metadata.
-- Additive migration only.

CREATE TYPE "GrantReviewDecision" AS ENUM ('approved', 'revoked');
CREATE TYPE "PushPlatform" AS ENUM ('ios', 'android', 'web');

ALTER TABLE "DeletionRequest" ADD COLUMN "legalHoldActive" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "retentionCategory" TEXT,
ADD COLUMN "reviewDecisionNote" TEXT;

CREATE TABLE "RoleGrantReview" (
    "id" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "decision" "GrantReviewDecision" NOT NULL,
    "reason" TEXT NOT NULL,
    "nextReviewAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoleGrantReview_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PushDevice" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "platform" "PushPlatform" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenSuffix" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "lastErrorCode" TEXT,
    "lastRegisteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushDevice_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RoleGrantReview_grantId_reviewedAt_idx" ON "RoleGrantReview"("grantId", "reviewedAt");
CREATE INDEX "RoleGrantReview_organizationId_reviewedAt_idx" ON "RoleGrantReview"("organizationId", "reviewedAt");

CREATE INDEX "PushDevice_userId_organizationId_enabled_revokedAt_idx" ON "PushDevice"("userId", "organizationId", "enabled", "revokedAt");
CREATE UNIQUE INDEX "PushDevice_organizationId_userId_tokenHash_key" ON "PushDevice"("organizationId", "userId", "tokenHash");

ALTER TABLE "RoleGrantReview" ADD CONSTRAINT "RoleGrantReview_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "RoleGrant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RoleGrantReview" ADD CONSTRAINT "RoleGrantReview_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RoleGrantReview" ADD CONSTRAINT "RoleGrantReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PushDevice" ADD CONSTRAINT "PushDevice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PushDevice" ADD CONSTRAINT "PushDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
