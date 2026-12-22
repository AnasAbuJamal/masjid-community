// F-031: Pure validation, totals and balanced double-entry journal builders for
// payment settlement reconciliation. Zero external network calls or side effects.

export type SettlementKind =
  | "charge"
  | "refund"
  | "fee"
  | "adjustment"
  | "dispute"
  | "dispute_reversal"
  | "payout";

export interface SettlementLineInput {
  providerTxnId: string;
  kind: SettlementKind;
  grossMinor: number;
  feeMinor: number;
  netMinor: number;
  currency: string;
  paymentIntentId?: string | null;
  occurredAt: Date;
}

export interface ComputedBatchTotals {
  grossChargeMinor: number;
  refundMinor: number;
  feeMinor: number;
  adjustmentMinor: number;
  disputeMinor: number;
  netCalculatedMinor: number;
  varianceMinor: number | null;
  unmatchedCount: number;
  derivedStatus: "open" | "balanced" | "discrepancy";
}

export interface SettlementJournalLeg {
  code: "1000" | "1100" | "5100" | "5200" | "5210";
  name: string;
  debitMinor: number;
  creditMinor: number;
}

export function validateSettlementLine(line: SettlementLineInput): string | null {
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(line.providerTxnId)) {
    return "Invalid provider transaction identifier.";
  }
  if (line.currency !== "usd") {
    return "Only USD settlement batches are supported in this version.";
  }
  if (
    !Number.isSafeInteger(line.grossMinor) ||
    !Number.isSafeInteger(line.feeMinor) ||
    !Number.isSafeInteger(line.netMinor)
  ) {
    return "Amounts must be exact integer minor units.";
  }
  if (line.feeMinor < 0) {
    return "Fee amount must be zero or positive.";
  }
  if (line.netMinor !== line.grossMinor - line.feeMinor) {
    return "Line netMinor must equal grossMinor minus feeMinor.";
  }
  switch (line.kind) {
    case "charge":
    case "dispute_reversal":
      if (line.grossMinor <= 0) return `${line.kind} grossMinor must be positive.`;
      break;
    case "refund":
    case "dispute":
    case "payout":
      if (line.grossMinor >= 0) return `${line.kind} grossMinor must be negative.`;
      break;
    case "fee":
      if (line.grossMinor !== 0 || line.feeMinor <= 0) {
        return "fee lines must have grossMinor = 0 and positive feeMinor.";
      }
      break;
    case "adjustment":
      if (line.grossMinor === 0 && line.feeMinor === 0) {
        return "adjustment lines must have a non-zero gross or fee amount.";
      }
      break;
  }
  return null;
}

export function computeBatchTotals(
  items: ReadonlyArray<{
    kind: SettlementKind;
    grossMinor: number;
    feeMinor: number;
    netMinor: number;
    matched: boolean;
  }>,
  bankDepositedMinor: number | null,
  payoutAmountMinor: number | null
): ComputedBatchTotals {
  let grossChargeMinor = 0;
  let refundMinor = 0;
  let feeMinor = 0;
  let adjustmentMinor = 0;
  let disputeMinor = 0;
  let netCalculatedMinor = 0;
  let unmatchedCount = 0;

  for (const item of items) {
    if (!item.matched) unmatchedCount++;
    // Payout transfer lines record the bank transfer itself; they must not
    // double-count against the underlying charges/refunds/fees/adjustments.
    if (item.kind === "payout") continue;
    feeMinor += item.feeMinor;
    netCalculatedMinor += item.netMinor;
    switch (item.kind) {
      case "charge":
        grossChargeMinor += item.grossMinor;
        break;
      case "refund":
        refundMinor += item.grossMinor;
        break;
      case "adjustment":
        adjustmentMinor += item.grossMinor;
        break;
      case "dispute":
      case "dispute_reversal":
        disputeMinor += item.grossMinor;
        break;
      case "fee":
        break;
    }
  }

  const hasTarget = bankDepositedMinor !== null;
  const varianceMinor = hasTarget ? bankDepositedMinor - netCalculatedMinor : null;
  const payoutMatches = payoutAmountMinor === null || netCalculatedMinor === payoutAmountMinor;

  let derivedStatus: "open" | "balanced" | "discrepancy" = "open";
  if (items.length === 0 || bankDepositedMinor === null) {
    derivedStatus = "open";
  } else if (unmatchedCount === 0 && varianceMinor === 0 && payoutMatches) {
    derivedStatus = "balanced";
  } else {
    derivedStatus = "discrepancy";
  }

  return {
    grossChargeMinor,
    refundMinor,
    feeMinor,
    adjustmentMinor,
    disputeMinor,
    netCalculatedMinor,
    varianceMinor,
    unmatchedCount,
    derivedStatus,
  };
}

export function buildSettlementJournalLegs(totals: {
  grossChargeMinor: number;
  refundMinor: number;
  feeMinor: number;
  adjustmentMinor: number;
  disputeMinor: number;
  bankDepositedMinor: number;
}): SettlementJournalLeg[] {
  const legs: SettlementJournalLeg[] = [];
  const pushSigned = (
    code: SettlementJournalLeg["code"],
    name: string,
    debitSigned: number
  ) => {
    if (debitSigned > 0) legs.push({ code, name, debitMinor: debitSigned, creditMinor: 0 });
    else if (debitSigned < 0) legs.push({ code, name, debitMinor: 0, creditMinor: -debitSigned });
  };

  pushSigned("1000", "Operating bank account", totals.bankDepositedMinor);
  pushSigned("5100", "Payment processing fees", totals.feeMinor);
  pushSigned("5200", "Disputes and chargebacks", -totals.disputeMinor);
  pushSigned("5210", "Provider adjustments", -totals.adjustmentMinor);
  pushSigned(
    "1100",
    "Payment provider clearing",
    -(totals.grossChargeMinor + totals.refundMinor)
  );

  const debits = legs.reduce((sum, l) => sum + l.debitMinor, 0);
  const credits = legs.reduce((sum, l) => sum + l.creditMinor, 0);
  if (debits !== credits) {
    throw new Error(`Settlement journal is unbalanced: debits=${debits}, credits=${credits}`);
  }
  return legs;
}
