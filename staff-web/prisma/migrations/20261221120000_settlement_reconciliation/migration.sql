-- F-031: Settlement & bank reconciliation engine (maker/checker, balanced journals).
-- Additive migration only; preserves existing ProviderPayout register semantics.

CREATE TYPE "SettlementItemKind" AS ENUM ('charge', 'refund', 'fee', 'adjustment', 'dispute', 'dispute_reversal', 'payout');

CREATE TYPE "SettlementBatchStatus" AS ENUM ('open', 'balanced', 'discrepancy', 'proposed_reconciled', 'reconciled');

CREATE TYPE "ExceptionResolutionStatus" AS ENUM ('requested', 'resolved', 'rejected');

CREATE TYPE "ExceptionResolutionCode" AS ENUM ('bank_statement_matched', 'provider_fee_documented', 'refund_confirmed', 'bank_return_resolved', 'ledger_adjusted', 'duplicate_note_superseded');

CREATE TABLE "SettlementBatch" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "payoutId" TEXT,
    "label" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "bankStatementRef" TEXT,
    "bankDepositedMinor" INTEGER,
    "bankDepositedAt" TIMESTAMP(3),
    "grossChargeMinor" INTEGER NOT NULL DEFAULT 0,
    "refundMinor" INTEGER NOT NULL DEFAULT 0,
    "feeMinor" INTEGER NOT NULL DEFAULT 0,
    "adjustmentMinor" INTEGER NOT NULL DEFAULT 0,
    "disputeMinor" INTEGER NOT NULL DEFAULT 0,
    "netCalculatedMinor" INTEGER NOT NULL DEFAULT 0,
    "varianceMinor" INTEGER,
    "unmatchedCount" INTEGER NOT NULL DEFAULT 0,
    "status" "SettlementBatchStatus" NOT NULL DEFAULT 'open',
    "preparedById" TEXT NOT NULL,
    "proposedById" TEXT,
    "proposedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "journalEntryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SettlementBatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SettlementLineItem" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "providerTxnId" TEXT NOT NULL,
    "kind" "SettlementItemKind" NOT NULL,
    "grossMinor" INTEGER NOT NULL,
    "feeMinor" INTEGER NOT NULL DEFAULT 0,
    "netMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "sourceType" TEXT,
    "sourceId" TEXT,
    "paymentIntentId" TEXT,
    "matched" BOOLEAN NOT NULL DEFAULT false,
    "mismatchReason" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SettlementLineItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayoutExceptionResolution" (
    "id" TEXT NOT NULL,
    "noteId" TEXT NOT NULL,
    "payoutId" TEXT NOT NULL,
    "resolutionCode" "ExceptionResolutionCode" NOT NULL,
    "status" "ExceptionResolutionStatus" NOT NULL DEFAULT 'requested',
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "PayoutExceptionResolution_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SettlementBatch_payoutId_key" ON "SettlementBatch"("payoutId");
CREATE UNIQUE INDEX "SettlementBatch_journalEntryId_key" ON "SettlementBatch"("journalEntryId");
CREATE INDEX "SettlementBatch_organizationId_status_createdAt_idx" ON "SettlementBatch"("organizationId", "status", "createdAt");

CREATE UNIQUE INDEX "SettlementLineItem_providerTxnId_key" ON "SettlementLineItem"("providerTxnId");
CREATE INDEX "SettlementLineItem_batchId_kind_occurredAt_idx" ON "SettlementLineItem"("batchId", "kind", "occurredAt");
CREATE INDEX "SettlementLineItem_paymentIntentId_idx" ON "SettlementLineItem"("paymentIntentId");

CREATE UNIQUE INDEX "PayoutExceptionResolution_noteId_key" ON "PayoutExceptionResolution"("noteId");
CREATE INDEX "PayoutExceptionResolution_payoutId_status_idx" ON "PayoutExceptionResolution"("payoutId", "status");

ALTER TABLE "SettlementBatch" ADD CONSTRAINT "SettlementBatch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SettlementBatch" ADD CONSTRAINT "SettlementBatch_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "ProviderPayout"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SettlementBatch" ADD CONSTRAINT "SettlementBatch_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SettlementBatch" ADD CONSTRAINT "SettlementBatch_proposedById_fkey" FOREIGN KEY ("proposedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SettlementBatch" ADD CONSTRAINT "SettlementBatch_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SettlementBatch" ADD CONSTRAINT "SettlementBatch_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SettlementLineItem" ADD CONSTRAINT "SettlementLineItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "SettlementBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PayoutExceptionResolution" ADD CONSTRAINT "PayoutExceptionResolution_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "PayoutReviewNote"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PayoutExceptionResolution" ADD CONSTRAINT "PayoutExceptionResolution_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "ProviderPayout"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PayoutExceptionResolution" ADD CONSTRAINT "PayoutExceptionResolution_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PayoutExceptionResolution" ADD CONSTRAINT "PayoutExceptionResolution_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
