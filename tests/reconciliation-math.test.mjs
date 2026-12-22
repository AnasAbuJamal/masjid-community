import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSettlementJournalLegs,
  computeBatchTotals,
  validateSettlementLine,
} from "../staff-web/src/lib/reconciliation.ts";

test("validateSettlementLine enforces exact net = gross - fee and kind sign invariants", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  assert.equal(
    validateSettlementLine({
      providerTxnId: "txn_charge_01",
      kind: "charge",
      grossMinor: 10000,
      feeMinor: 320,
      netMinor: 9680,
      currency: "usd",
      occurredAt: now,
    }),
    null
  );
  assert.match(
    validateSettlementLine({
      providerTxnId: "txn_bad_net",
      kind: "charge",
      grossMinor: 10000,
      feeMinor: 320,
      netMinor: 9999,
      currency: "usd",
      occurredAt: now,
    }),
    /netMinor/
  );
  assert.match(
    validateSettlementLine({
      providerTxnId: "txn_bad_sign",
      kind: "refund",
      grossMinor: 5000,
      feeMinor: 0,
      netMinor: 5000,
      currency: "usd",
      occurredAt: now,
    }),
    /negative/
  );
  assert.match(
    validateSettlementLine({
      providerTxnId: "txn_bad_cur",
      kind: "charge",
      grossMinor: 1000,
      feeMinor: 0,
      netMinor: 1000,
      currency: "eur",
      occurredAt: now,
    }),
    /USD/
  );
});

test("computeBatchTotals handles charges, refunds, fees, disputes, adjustments and excludes payout line", () => {
  const items = [
    { kind: "charge", grossMinor: 10000, feeMinor: 320, netMinor: 9680, matched: true },
    { kind: "refund", grossMinor: -2000, feeMinor: 0, netMinor: -2000, matched: true },
    { kind: "dispute", grossMinor: -1500, feeMinor: 1500, netMinor: -3000, matched: true },
    { kind: "dispute_reversal", grossMinor: 1500, feeMinor: 0, netMinor: 1500, matched: true },
    { kind: "adjustment", grossMinor: 500, feeMinor: 0, netMinor: 500, matched: true },
    { kind: "fee", grossMinor: 0, feeMinor: 100, netMinor: -100, matched: true },
    { kind: "payout", grossMinor: -6580, feeMinor: 0, netMinor: -6580, matched: true },
  ];
  // Net = 9680 - 2000 - 3000 + 1500 + 500 - 100 = 6580
  const balanced = computeBatchTotals(items, 6580, 6580);
  assert.equal(balanced.netCalculatedMinor, 6580);
  assert.equal(balanced.varianceMinor, 0);
  assert.equal(balanced.unmatchedCount, 0);
  assert.equal(balanced.derivedStatus, "balanced");

  const discrepancy = computeBatchTotals(items, 6500, 6580);
  assert.equal(discrepancy.varianceMinor, -80);
  assert.equal(discrepancy.derivedStatus, "discrepancy");

  const unmatched = computeBatchTotals(
    items.map((x, i) => (i === 0 ? { ...x, matched: false } : x)),
    6580,
    6580
  );
  assert.equal(unmatched.unmatchedCount, 1);
  assert.equal(unmatched.derivedStatus, "discrepancy");
});

test("buildSettlementJournalLegs always balances debits and credits to zero", () => {
  const scenarios = [
    { grossChargeMinor: 10000, refundMinor: -2000, feeMinor: 320, adjustmentMinor: 500, disputeMinor: -1500, bankDepositedMinor: 6680 },
    { grossChargeMinor: 5000, refundMinor: -5000, feeMinor: 175, adjustmentMinor: 0, disputeMinor: 0, bankDepositedMinor: -175 },
    { grossChargeMinor: 2500, refundMinor: 0, feeMinor: 103, adjustmentMinor: -50, disputeMinor: 0, bankDepositedMinor: 2347 },
  ];
  for (const s of scenarios) {
    const legs = buildSettlementJournalLegs(s);
    const debits = legs.reduce((a, l) => a + l.debitMinor, 0);
    const credits = legs.reduce((a, l) => a + l.creditMinor, 0);
    assert.equal(debits, credits);
    assert.ok(legs.every((l) => l.debitMinor >= 0 && l.creditMinor >= 0));
  }
});
