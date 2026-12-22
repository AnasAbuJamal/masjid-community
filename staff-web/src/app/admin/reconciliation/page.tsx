"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Batch = {
  id: string;
  label: string;
  currency: string;
  status: string;
  periodStart: string;
  periodEnd: string;
  bankStatementRef: string | null;
  bankDepositedMinor: number | null;
  grossChargeMinor: number;
  refundMinor: number;
  feeMinor: number;
  adjustmentMinor: number;
  disputeMinor: number;
  netCalculatedMinor: number;
  varianceMinor: number | null;
  unmatchedCount: number;
  journalEntryId: string | null;
  payout: { id: string; providerPayoutId: string; amountMinor: number; state: string } | null;
  preparedBy: { id: string; firstName: string; lastName: string };
  proposedBy: { id: string; firstName: string; lastName: string } | null;
  approvedBy: { id: string; firstName: string; lastName: string } | null;
  _count: { items: number };
};
type Resolution = {
  id: string;
  resolutionCode: string;
  status: string;
  payout: { providerPayoutId: string };
  note: { body: string };
  requestedBy: { firstName: string; lastName: string };
  decidedBy: { firstName: string; lastName: string } | null;
};
type Payload = {
  organization: { id: string; name: string };
  batches: Batch[];
  resolutions: Resolution[];
  unbatchedPayouts: { id: string; providerPayoutId: string; amountMinor: number; currency: string; state: string }[];
  policy: string;
};

const money = (v: number | null, currency = "usd") =>
  v === null
    ? "—"
    : new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(v / 100);

export default function SettlementReconciliationPage() {
  const epoch = useRef(0);
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState("");
  const [payoutId, setPayoutId] = useState("");
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [bankRefs, setBankRefs] = useState<Record<string, string>>({});
  const [bankAmounts, setBankAmounts] = useState<Record<string, string>>({});

  const reload = useCallback(async () => {
    const token = ++epoch.current;
    setData(null);
    setError("");
    try {
      const r = await fetch("/api/v1/admin/reconciliation", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error?.message || "Authorized finance access required.");
      if (token === epoch.current) setData(j.data);
    } catch (e) {
      if (token === epoch.current) {
        setError(e instanceof Error ? e.message : "Settlement reconciliation unavailable.");
      }
    }
  }, []);

  useEffect(() => {
    void reload();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        epoch.current++;
        setData(null);
      } else if (document.visibilityState === "visible") {
        void reload();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      epoch.current++;
    };
  }, [reload]);

  async function submit(body: Record<string, unknown>, successMessage: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch("/api/v1/admin/reconciliation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error?.message || "Reconciliation action failed.");
      setNotice(successMessage);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reconciliation action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="masthead">
        <span className="brand">Settlement reconciliation</span>
        <div className="actions">
          <a href="/admin/payouts" className="secondary">Provider payouts</a>
          <a href="/admin/finance" className="secondary">Verified contributions</a>
          <a href="/admin/refunds" className="secondary">Refund controls</a>
        </div>
      </header>
      <main className="container">
        <div className="hero">
          <p className="eyebrow">TREASURY · MAKER / CHECKER</p>
          <h1>Match provider lines to real bank deposits.</h1>
          <p>
            A batch can only post its balanced settlement journal after line items match verified
            donations/tuition, bank deposit variance equals $0.00, and a different MFA-verified
            finance officer approves.
          </p>
        </div>
        {error ? <p className="error" role="alert">{error}</p> : null}
        {notice ? <p className="notice" role="status">{notice}</p> : null}
        {data ? (
          <>
            <section className="panel">
              <h2>Create reconciliation batch</h2>
              <p className="small">{data.policy}</p>
              <div className="form">
                <div className="field">
                  <label htmlFor="batch-label">Batch reference</label>
                  <input id="batch-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="2026-12-payout-01" />
                </div>
                <div className="field">
                  <label htmlFor="batch-payout">Provider payout (optional)</label>
                  <select id="batch-payout" value={payoutId} onChange={(e) => setPayoutId(e.target.value)}>
                    <option value="">Standalone period batch</option>
                    {data.unbatchedPayouts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.providerPayoutId} · {money(p.amountMinor, p.currency)} ({p.state})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="batch-start">Period start (ISO UTC)</label>
                  <input id="batch-start" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} placeholder="2026-12-01T00:00:00Z" />
                </div>
                <div className="field">
                  <label htmlFor="batch-end">Period end (ISO UTC)</label>
                  <input id="batch-end" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} placeholder="2026-12-07T23:59:59Z" />
                </div>
                <button
                  className="primary"
                  disabled={busy || label.trim().length < 3 || !periodStart || !periodEnd}
                  onClick={() =>
                    void submit(
                      {
                        kind: "create_batch",
                        label: label.trim(),
                        ...(payoutId ? { payoutId } : {}),
                        periodStart,
                        periodEnd,
                      },
                      "Settlement batch created."
                    )
                  }
                >
                  Create batch
                </button>
              </div>
            </section>
            <section className="panel">
              <h2>Settlement batches</h2>
              {data.batches.map((b) => (
                <div key={b.id} className="section">
                  <h3>
                    {b.label} · <strong>{b.status}</strong>
                  </h3>
                  <p className="small">
                    Gross {money(b.grossChargeMinor, b.currency)} · Refunds {money(b.refundMinor, b.currency)} · Fees{" "}
                    {money(b.feeMinor, b.currency)} · Disputes {money(b.disputeMinor, b.currency)} · Adjustments{" "}
                    {money(b.adjustmentMinor, b.currency)}
                  </p>
                  <p>
                    Calculated net: <strong>{money(b.netCalculatedMinor, b.currency)}</strong> · Bank deposit:{" "}
                    <strong>{money(b.bankDepositedMinor, b.currency)}</strong> · Variance:{" "}
                    <strong>{money(b.varianceMinor, b.currency)}</strong> · Unmatched lines: <strong>{b.unmatchedCount}</strong>
                  </p>
                  {b.status !== "proposed_reconciled" && b.status !== "reconciled" ? (
                    <div className="form">
                      <div className="field">
                        <label htmlFor={"ref-" + b.id}>Bank statement reference</label>
                        <input
                          id={"ref-" + b.id}
                          value={bankRefs[b.id] || ""}
                          onChange={(e) => setBankRefs((old) => ({ ...old, [b.id]: e.target.value }))}
                          placeholder="STMT-2026-12-01"
                        />
                      </div>
                      <div className="field">
                        <label htmlFor={"amt-" + b.id}>Bank deposited amount (cents)</label>
                        <input
                          id={"amt-" + b.id}
                          inputMode="numeric"
                          value={bankAmounts[b.id] || ""}
                          onChange={(e) =>
                            setBankAmounts((old) => ({ ...old, [b.id]: e.target.value.replace(/[^0-9-]/g, "") }))
                          }
                        />
                      </div>
                      <button
                        className="secondary"
                        disabled={busy || !bankRefs[b.id] || !bankAmounts[b.id]}
                        onClick={() =>
                          void submit(
                            {
                              kind: "record_bank_deposit",
                              batchId: b.id,
                              bankStatementRef: bankRefs[b.id],
                              bankDepositedMinor: Number(bankAmounts[b.id]),
                              bankDepositedAt: new Date().toISOString(),
                            },
                            "Bank deposit recorded."
                          )
                        }
                      >
                        Record bank deposit
                      </button>
                    </div>
                  ) : null}
                  {b.status === "balanced" ? (
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => void submit({ kind: "propose_reconcile", batchId: b.id }, "Proposed for checker approval.")}
                    >
                      Propose reconciliation
                    </button>
                  ) : null}
                  {b.status === "proposed_reconciled" ? (
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() =>
                        void submit(
                          { kind: "approve_reconcile", batchId: b.id },
                          "Reconciliation approved and balanced journal posted."
                        )
                      }
                    >
                      Approve &amp; post settlement journal
                    </button>
                  ) : null}
                </div>
              ))}
              {!data.batches.length ? <p>No settlement batches created yet.</p> : null}
            </section>
            <section className="panel">
              <h2>Payout exception resolutions</h2>
              {data.resolutions.map((res) => (
                <div key={res.id} className="tile">
                  <p>
                    <strong>{res.payout.providerPayoutId}</strong> · {res.resolutionCode} · <strong>{res.status}</strong>
                  </p>
                  <p className="small">{res.note.body}</p>
                  {res.status === "requested" ? (
                    <div className="actions">
                      <button
                        className="secondary"
                        disabled={busy}
                        onClick={() =>
                          void submit(
                            { kind: "decide_exception_resolution", resolutionId: res.id, decision: "resolved" },
                            "Exception resolution approved."
                          )
                        }
                      >
                        Approve resolution
                      </button>
                      <button
                        className="secondary"
                        disabled={busy}
                        onClick={() =>
                          void submit(
                            { kind: "decide_exception_resolution", resolutionId: res.id, decision: "rejected" },
                            "Exception resolution rejected."
                          )
                        }
                      >
                        Reject resolution
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
              {!data.resolutions.length ? <p>No exception resolutions submitted yet.</p> : null}
            </section>
          </>
        ) : (
          <section className="panel">
            <p>Loading settlement reconciliation workspace…</p>
          </section>
        )}
      </main>
    </>
  );
}
