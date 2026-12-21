import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireVerified } from "@/lib/auth";
import { appendIntegrityAudit } from "@/lib/integrity-audit";
import { assertSameOrigin, handled, HttpError, jsonBody, ok } from "@/lib/http";
import {
  buildSettlementJournalLegs,
  computeBatchTotals,
  validateSettlementLine,
} from "@/lib/reconciliation";

const kinds = [
  "charge",
  "refund",
  "fee",
  "adjustment",
  "dispute",
  "dispute_reversal",
  "payout",
] as const;

const resolutionCodes = [
  "bank_statement_matched",
  "provider_fee_documented",
  "refund_confirmed",
  "bank_return_resolved",
  "ledger_adjusted",
  "duplicate_note_superseded",
] as const;

const createBatchSchema = z
  .object({
    kind: z.literal("create_batch"),
    label: z.string().trim().min(3).max(80).regex(/^[A-Za-z0-9._ -]+$/),
    payoutId: z.string().min(8).max(128).optional(),
    periodStart: z.iso.datetime(),
    periodEnd: z.iso.datetime(),
  })
  .strict();

const lineSchema = z
  .object({
    providerTxnId: z.string().min(6).max(128).regex(/^[A-Za-z0-9_-]+$/),
    kind: z.enum(kinds),
    grossMinor: z.number().int().min(-100_000_000).max(100_000_000),
    feeMinor: z.number().int().min(0).max(100_000_000).default(0),
    netMinor: z.number().int().min(-100_000_000).max(100_000_000),
    currency: z.literal("usd").default("usd"),
    paymentIntentId: z.string().min(4).max(128).regex(/^[A-Za-z0-9_-]+$/).optional(),
    occurredAt: z.iso.datetime(),
  })
  .strict();

const ingestLinesSchema = z
  .object({
    kind: z.literal("ingest_lines"),
    batchId: z.string().min(8).max(128),
    lines: z.array(lineSchema).min(1).max(200),
  })
  .strict();

const recordBankDepositSchema = z
  .object({
    kind: z.literal("record_bank_deposit"),
    batchId: z.string().min(8).max(128),
    bankStatementRef: z.string().trim().min(4).max(64).regex(/^[A-Za-z0-9._-]+$/),
    bankDepositedMinor: z.number().int().min(-100_000_000).max(100_000_000),
    bankDepositedAt: z.iso.datetime(),
  })
  .strict();

const proposeReconcileSchema = z
  .object({
    kind: z.literal("propose_reconcile"),
    batchId: z.string().min(8).max(128),
  })
  .strict();

const approveReconcileSchema = z
  .object({
    kind: z.literal("approve_reconcile"),
    batchId: z.string().min(8).max(128),
  })
  .strict();

const requestResolutionSchema = z
  .object({
    kind: z.literal("request_exception_resolution"),
    noteId: z.string().min(8).max(128),
    resolutionCode: z.enum(resolutionCodes),
  })
  .strict();

const decideResolutionSchema = z
  .object({
    kind: z.literal("decide_exception_resolution"),
    resolutionId: z.string().min(8).max(128),
    decision: z.enum(["resolved", "rejected"]),
  })
  .strict();

const postSchema = z.discriminatedUnion("kind", [
  createBatchSchema,
  ingestLinesSchema,
  recordBankDepositSchema,
  proposeReconcileSchema,
  approveReconcileSchema,
  requestResolutionSchema,
  decideResolutionSchema,
]);

type DbTx = Prisma.TransactionClient;

async function matchSettlementLine(
  tx: DbTx,
  orgId: string,
  line: z.infer<typeof lineSchema>
): Promise<{
  matched: boolean;
  sourceType: "donation" | "tuition" | null;
  sourceId: string | null;
  mismatchReason: string | null;
}> {
  if (line.kind === "fee" || line.kind === "adjustment" || line.kind === "payout") {
    return { matched: true, sourceType: null, sourceId: null, mismatchReason: null };
  }
  if (!line.paymentIntentId) {
    return {
      matched: false,
      sourceType: null,
      sourceId: null,
      mismatchReason: "missing_payment_intent",
    };
  }
  const donation = await tx.donation.findUnique({
    where: { paymentIntentId: line.paymentIntentId },
    include: { campaign: { select: { organizationId: true } } },
  });
  const invoice = !donation
    ? await tx.schoolInvoice.findUnique({
        where: { paymentIntentId: line.paymentIntentId },
      })
    : null;
  if (!donation && !invoice) {
    return {
      matched: false,
      sourceType: null,
      sourceId: null,
      mismatchReason: "payment_intent_not_found",
    };
  }
  const sourceOrgId = donation ? donation.campaign.organizationId : invoice!.organizationId;
  if (sourceOrgId !== orgId) {
    return {
      matched: false,
      sourceType: null,
      sourceId: null,
      mismatchReason: "wrong_organization",
    };
  }
  const expectedMinor = donation ? donation.amountMinor : invoice!.amountMinor;
  const sourceCurrency = donation ? donation.currency : invoice!.currency;
  const sourceStatus = donation ? donation.status : invoice!.status;
  const sourceType = donation ? "donation" : "tuition";
  const sourceId = donation ? donation.id : invoice!.id;

  if (sourceCurrency !== line.currency) {
    return { matched: false, sourceType, sourceId, mismatchReason: "currency_mismatch" };
  }
  if (Math.abs(line.grossMinor) !== expectedMinor) {
    return { matched: false, sourceType, sourceId, mismatchReason: "amount_mismatch" };
  }
  if (line.kind === "charge" && sourceStatus !== "paid" && sourceStatus !== "refunded") {
    return { matched: false, sourceType, sourceId, mismatchReason: "source_not_paid" };
  }
  if (line.kind === "refund" && sourceStatus !== "refunded") {
    return { matched: false, sourceType, sourceId, mismatchReason: "source_not_refunded" };
  }
  return { matched: true, sourceType, sourceId, mismatchReason: null };
}

async function recalculateBatch(tx: DbTx, batchId: string) {
  const batch = await tx.settlementBatch.findUniqueOrThrow({
    where: { id: batchId },
    include: {
      payout: { select: { amountMinor: true } },
      items: {
        select: {
          kind: true,
          grossMinor: true,
          feeMinor: true,
          netMinor: true,
          matched: true,
        },
      },
    },
  });
  const totals = computeBatchTotals(
    batch.items,
    batch.bankDepositedMinor,
    batch.payout?.amountMinor ?? null
  );
  return tx.settlementBatch.update({
    where: { id: batchId },
    data: {
      grossChargeMinor: totals.grossChargeMinor,
      refundMinor: totals.refundMinor,
      feeMinor: totals.feeMinor,
      adjustmentMinor: totals.adjustmentMinor,
      disputeMinor: totals.disputeMinor,
      netCalculatedMinor: totals.netCalculatedMinor,
      varianceMinor: totals.varianceMinor,
      unmatchedCount: totals.unmatchedCount,
      status: totals.derivedStatus,
    },
  });
}

export async function GET(req: NextRequest) {
  return handled(async () => {
    await requireVerified(req, ["admin", "finance"]);
    const org = await db.organization.findFirst({
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true },
    });
    if (!org) throw new HttpError(503, "NOT_CONFIGURED", "Organization unavailable.");

    const batchId = req.nextUrl.searchParams.get("batchId");
    if (batchId) {
      if (!/^[A-Za-z0-9_-]{8,128}$/.test(batchId)) {
        throw new HttpError(422, "BAD_QUERY", "Invalid batch identifier.");
      }
      const batch = await db.settlementBatch.findFirst({
        where: { id: batchId, organizationId: org.id },
        include: {
          payout: {
            select: {
              id: true,
              providerPayoutId: true,
              amountMinor: true,
              currency: true,
              state: true,
            },
          },
          preparedBy: { select: { id: true, firstName: true, lastName: true } },
          proposedBy: { select: { id: true, firstName: true, lastName: true } },
          approvedBy: { select: { id: true, firstName: true, lastName: true } },
          journalEntry: {
            select: {
              id: true,
              postedAt: true,
              lines: {
                select: {
                  debitMinor: true,
                  creditMinor: true,
                  account: { select: { code: true, name: true, currency: true } },
                },
              },
            },
          },
          items: { orderBy: [{ occurredAt: "asc" }, { id: "asc" }], take: 500 },
        },
      });
      if (!batch) throw new HttpError(404, "BATCH_NOT_FOUND", "Settlement batch unavailable.");
      return ok({ batch, organization: org });
    }

    const [batches, resolutions, payouts] = await Promise.all([
      db.settlementBatch.findMany({
        where: { organizationId: org.id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 100,
        include: {
          payout: {
            select: { id: true, providerPayoutId: true, amountMinor: true, state: true },
          },
          preparedBy: { select: { id: true, firstName: true, lastName: true } },
          proposedBy: { select: { id: true, firstName: true, lastName: true } },
          approvedBy: { select: { id: true, firstName: true, lastName: true } },
          _count: { select: { items: true } },
        },
      }),
      db.payoutExceptionResolution.findMany({
        where: { payout: { organizationId: org.id } },
        orderBy: [{ createdAt: "desc" }],
        take: 100,
        include: {
          note: { select: { id: true, body: true } },
          payout: { select: { id: true, providerPayoutId: true } },
          requestedBy: { select: { id: true, firstName: true, lastName: true } },
          decidedBy: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
      db.providerPayout.findMany({
        where: { organizationId: org.id, settlementBatch: null },
        orderBy: [{ observedAt: "desc" }],
        take: 50,
        select: {
          id: true,
          providerPayoutId: true,
          amountMinor: true,
          currency: true,
          state: true,
        },
      }),
    ]);

    return ok({
      organization: org,
      batches,
      resolutions,
      unbatchedPayouts: payouts,
      policy:
        "Settlement reconciliation requires exact balance-line math, matching verified payments, recorded bank deposit evidence, and separate maker/checker MFA-verified approval before posting a balanced journal.",
    });
  });
}

export async function POST(req: NextRequest) {
  return handled(async () => {
    assertSameOrigin(req);
    const user = await requireVerified(req, ["admin", "finance"]);
    const input = postSchema.parse(await jsonBody(req));
    const org = await db.organization.findFirst({
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (!org) throw new HttpError(503, "NOT_CONFIGURED", "Organization unavailable.");

    try {
      const result = await db.$transaction(
        async (tx) => {
          if (input.kind === "create_batch") {
            const start = new Date(input.periodStart);
            const end = new Date(input.periodEnd);
            if (end <= start) {
              throw new HttpError(422, "BAD_PERIOD", "periodEnd must be after periodStart.");
            }
            if (input.payoutId) {
              const payout = await tx.providerPayout.findFirst({
                where: { id: input.payoutId, organizationId: org.id },
                select: { id: true, currency: true },
              });
              if (!payout) {
                throw new HttpError(404, "PAYOUT_UNAVAILABLE", "Payout unavailable in this mosque.");
              }
              if (payout.currency !== "usd") {
                throw new HttpError(422, "UNSUPPORTED_CURRENCY", "Only USD payouts are supported.");
              }
            }
            const batch = await tx.settlementBatch.create({
              data: {
                organizationId: org.id,
                payoutId: input.payoutId ?? null,
                label: input.label,
                currency: "usd",
                periodStart: start,
                periodEnd: end,
                preparedById: user.id,
              },
            });
            await appendIntegrityAudit(tx, {
              request: req,
              organizationId: org.id,
              actorId: user.id,
              action: "finance.settlement.create",
              entity: "SettlementBatch",
              entityId: batch.id,
              evidence: { to: "open", scope: "organization" },
            });
            return { status: 201, data: { batch } };
          }

          if (input.kind === "ingest_lines") {
            const batch = await tx.settlementBatch.findFirst({
              where: { id: input.batchId, organizationId: org.id },
              select: { id: true, status: true },
            });
            if (!batch) throw new HttpError(404, "BATCH_NOT_FOUND", "Settlement batch unavailable.");
            if (batch.status === "proposed_reconciled" || batch.status === "reconciled") {
              throw new HttpError(409, "BATCH_LOCKED", "Cannot modify lines after proposal or reconciliation.");
            }
            let ingested = 0;
            let unmatched = 0;
            for (const line of input.lines) {
              const parsed = {
                ...line,
                occurredAt: new Date(line.occurredAt),
              };
              const problem = validateSettlementLine(parsed);
              if (problem) throw new HttpError(422, "BAD_SETTLEMENT_LINE", problem);
              const existing = await tx.settlementLineItem.findUnique({
                where: { providerTxnId: line.providerTxnId },
                select: { id: true },
              });
              if (existing) continue;
              const match = await matchSettlementLine(tx, org.id, line);
              if (!match.matched) unmatched++;
              await tx.settlementLineItem.create({
                data: {
                  batchId: batch.id,
                  providerTxnId: line.providerTxnId,
                  kind: line.kind,
                  grossMinor: line.grossMinor,
                  feeMinor: line.feeMinor,
                  netMinor: line.netMinor,
                  currency: line.currency,
                  sourceType: match.sourceType,
                  sourceId: match.sourceId,
                  paymentIntentId: line.paymentIntentId ?? null,
                  matched: match.matched,
                  mismatchReason: match.mismatchReason,
                  occurredAt: parsed.occurredAt,
                },
              });
              ingested++;
            }
            const updated = await recalculateBatch(tx, batch.id);
            await appendIntegrityAudit(tx, {
              request: req,
              organizationId: org.id,
              actorId: user.id,
              action: "finance.settlement.ingest",
              entity: "SettlementBatch",
              entityId: batch.id,
              evidence: { from: batch.status, to: updated.status, scope: "organization" },
            });
            return { status: 200, data: { batch: updated, ingested, unmatched } };
          }

          if (input.kind === "record_bank_deposit") {
            const batch = await tx.settlementBatch.findFirst({
              where: { id: input.batchId, organizationId: org.id },
              select: { id: true, status: true },
            });
            if (!batch) throw new HttpError(404, "BATCH_NOT_FOUND", "Settlement batch unavailable.");
            if (batch.status === "proposed_reconciled" || batch.status === "reconciled") {
              throw new HttpError(409, "BATCH_LOCKED", "Cannot alter bank deposit after proposal or reconciliation.");
            }
            await tx.settlementBatch.update({
              where: { id: batch.id },
              data: {
                bankStatementRef: input.bankStatementRef,
                bankDepositedMinor: input.bankDepositedMinor,
                bankDepositedAt: new Date(input.bankDepositedAt),
              },
            });
            const updated = await recalculateBatch(tx, batch.id);
            await appendIntegrityAudit(tx, {
              request: req,
              organizationId: org.id,
              actorId: user.id,
              action: "finance.settlement.bank_deposit",
              entity: "SettlementBatch",
              entityId: batch.id,
              evidence: { from: batch.status, to: updated.status, scope: "organization" },
            });
            return { status: 200, data: { batch: updated } };
          }

          if (input.kind === "propose_reconcile") {
            const batch = await tx.settlementBatch.findFirst({
              where: { id: input.batchId, organizationId: org.id },
              select: { id: true, status: true, varianceMinor: true, unmatchedCount: true, bankStatementRef: true, bankDepositedMinor: true },
            });
            if (!batch) throw new HttpError(404, "BATCH_NOT_FOUND", "Settlement batch unavailable.");
            if (batch.status !== "balanced" || batch.varianceMinor !== 0 || batch.unmatchedCount !== 0 || !batch.bankStatementRef || batch.bankDepositedMinor === null) {
              throw new HttpError(409, "BATCH_NOT_BALANCED", "Only a balanced batch with zero variance, zero unmatched lines, and recorded bank evidence may be proposed.");
            }
            const updated = await tx.settlementBatch.update({
              where: { id: batch.id },
              data: {
                status: "proposed_reconciled",
                proposedById: user.id,
                proposedAt: new Date(),
              },
            });
            await appendIntegrityAudit(tx, {
              request: req,
              organizationId: org.id,
              actorId: user.id,
              action: "finance.settlement.propose",
              entity: "SettlementBatch",
              entityId: batch.id,
              evidence: { from: "balanced", to: "proposed_reconciled", scope: "organization" },
            });
            return { status: 200, data: { batch: updated } };
          }

          if (input.kind === "approve_reconcile") {
            const batch = await tx.settlementBatch.findFirst({
              where: { id: input.batchId, organizationId: org.id },
              include: {
                payout: { select: { amountMinor: true } },
                items: {
                  select: {
                    kind: true,
                    grossMinor: true,
                    feeMinor: true,
                    netMinor: true,
                    matched: true,
                  },
                },
              },
            });
            if (!batch) throw new HttpError(404, "BATCH_NOT_FOUND", "Settlement batch unavailable.");
            if (batch.status !== "proposed_reconciled" || !batch.proposedById) {
              throw new HttpError(409, "NOT_PROPOSED", "Batch must be proposed before approval.");
            }
            if (batch.proposedById === user.id || batch.preparedById === user.id) {
              throw new HttpError(
                403,
                "SEPARATION_OF_DUTIES",
                "A different MFA-verified finance officer must approve reconciliation."
              );
            }
            if (batch.bankDepositedMinor === null || !batch.bankStatementRef) {
              throw new HttpError(409, "BANK_EVIDENCE_MISSING", "Bank statement evidence is missing.");
            }
            const totals = computeBatchTotals(
              batch.items,
              batch.bankDepositedMinor,
              batch.payout?.amountMinor ?? null
            );
            if (totals.derivedStatus !== "balanced") {
              throw new HttpError(409, "BATCH_NOT_BALANCED", "Recalculated batch is no longer balanced.");
            }
            const legs = buildSettlementJournalLegs({
              ...totals,
              bankDepositedMinor: batch.bankDepositedMinor,
            });
            const linesData: { accountId: string; debitMinor: number; creditMinor: number }[] = [];
            for (const leg of legs) {
              const account = await tx.ledgerAccount.upsert({
                where: {
                  organizationId_code_currency: {
                    organizationId: org.id,
                    code: leg.code,
                    currency: batch.currency,
                  },
                },
                update: {},
                create: {
                  organizationId: org.id,
                  code: leg.code,
                  name: leg.name,
                  currency: batch.currency,
                },
              });
              linesData.push({
                accountId: account.id,
                debitMinor: leg.debitMinor,
                creditMinor: leg.creditMinor,
              });
            }
            const journal = await tx.journalEntry.create({
              data: {
                organizationId: org.id,
                sourceType: "settlement_reconciled",
                sourceId: batch.id,
                lines: { create: linesData },
              },
            });
            const updated = await tx.settlementBatch.update({
              where: { id: batch.id },
              data: {
                status: "reconciled",
                approvedById: user.id,
                approvedAt: new Date(),
                journalEntryId: journal.id,
              },
            });
            await appendIntegrityAudit(tx, {
              request: req,
              organizationId: org.id,
              actorId: user.id,
              action: "finance.settlement.approve",
              entity: "SettlementBatch",
              entityId: batch.id,
              evidence: { from: "proposed_reconciled", to: "reconciled", scope: "organization" },
            });
            return { status: 200, data: { batch: updated, journalEntryId: journal.id } };
          }

          if (input.kind === "request_exception_resolution") {
            const note = await tx.payoutReviewNote.findFirst({
              where: { id: input.noteId, payout: { organizationId: org.id } },
              select: { id: true, payoutId: true },
            });
            if (!note) throw new HttpError(404, "NOTE_NOT_FOUND", "Payout exception note unavailable.");
            const existing = await tx.payoutExceptionResolution.findUnique({
              where: { noteId: note.id },
              select: { id: true },
            });
            if (existing) {
              throw new HttpError(409, "RESOLUTION_EXISTS", "A resolution request already exists for this note.");
            }
            const resolution = await tx.payoutExceptionResolution.create({
              data: {
                noteId: note.id,
                payoutId: note.payoutId,
                resolutionCode: input.resolutionCode,
                status: "requested",
                requestedById: user.id,
              },
            });
            await appendIntegrityAudit(tx, {
              request: req,
              organizationId: org.id,
              actorId: user.id,
              action: "finance.payout.exception.request",
              entity: "PayoutExceptionResolution",
              entityId: resolution.id,
              evidence: { to: "requested", scope: "organization" },
            });
            return { status: 201, data: { resolution } };
          }

          const resolution = await tx.payoutExceptionResolution.findFirst({
            where: { id: input.resolutionId, payout: { organizationId: org.id } },
          });
          if (!resolution) {
            throw new HttpError(404, "RESOLUTION_NOT_FOUND", "Exception resolution unavailable.");
          }
          if (resolution.status !== "requested") {
            throw new HttpError(409, "RESOLUTION_DECIDED", "This exception resolution has already been decided.");
          }
          if (resolution.requestedById === user.id) {
            throw new HttpError(
              403,
              "SEPARATION_OF_DUTIES",
              "A different MFA-verified finance officer must decide this exception resolution."
            );
          }
          const updated = await tx.payoutExceptionResolution.update({
            where: { id: resolution.id },
            data: {
              status: input.decision,
              decidedById: user.id,
              decidedAt: new Date(),
            },
          });
          await appendIntegrityAudit(tx, {
            request: req,
            organizationId: org.id,
            actorId: user.id,
            action: "finance.payout.exception." + input.decision,
            entity: "PayoutExceptionResolution",
            entityId: resolution.id,
            evidence: { from: "requested", to: input.decision, scope: "organization" },
          });
          return { status: 200, data: { resolution: updated } };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );
      return ok(result.data, result.status);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2002" || error.code === "P2034")
      ) {
        throw new HttpError(
          409,
          "RECONCILIATION_CONFLICT",
          "Reconciliation state changed concurrently. Refresh and retry."
        );
      }
      throw error;
    }
  });
}
