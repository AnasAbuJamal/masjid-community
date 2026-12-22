// F-031 integration test: settlement line matching, variance detection,
// maker/checker separation-of-duties, balanced journal posting, and payout
// exception resolutions. Disposable masjid_ci PostgreSQL only.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

if (
  process.env.NODE_ENV === "production" ||
  process.env.VERCEL ||
  !process.env.DATABASE_URL?.includes("/masjid_ci")
) {
  throw Error("Settlement reconciliation tests require disposable masjid_ci PostgreSQL.");
}

const { adminEmail, memberEmail, password } = JSON.parse(
  readFileSync("/tmp/masjid-ci-accounts.json", "utf8")
);
const db = new PrismaClient();
const base = "http://127.0.0.1:3000/api/v1/";

async function req(path, method = "GET", body, token) {
  const r = await fetch(base + path, {
    method,
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
}

let adminSession = null;
let checkerUser = null;
let checkerSession = null;
let campaignId = null;
let donationId = null;
let payoutId = null;
let batchId = null;
let noteId = null;
let resolutionId = null;
let journalId = null;
let memberToken = "";

try {
  const org = await db.organization.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
  const admin = await db.user.findUniqueOrThrow({ where: { email: adminEmail } });
  const memberLogin = await req("auth/login", "POST", { email: memberEmail, password });
  assert.equal(memberLogin.status, 200);
  memberToken = memberLogin.data.token;

  const adminToken = randomBytes(32).toString("base64url");
  adminSession = await db.authSession.create({
    data: {
      userId: admin.id,
      tokenHash: createHash("sha256").update(adminToken).digest("hex"),
      expiresAt: new Date(Date.now() + 3600000),
      mfaVerifiedAt: new Date(),
    },
  });

  checkerUser = await db.user.create({
    data: {
      email: "checker-ci-" + randomUUID() + "@local.test",
      firstName: "Finance",
      lastName: "Checker",
      passwordHash: admin.passwordHash,
      role: "finance",
      verifiedAt: new Date(),
      mfaEnabledAt: new Date(),
      memberships: { create: { organizationId: org.id, status: "active" } },
    },
  });
  const checkerToken = randomBytes(32).toString("base64url");
  checkerSession = await db.authSession.create({
    data: {
      userId: checkerUser.id,
      tokenHash: createHash("sha256").update(checkerToken).digest("hex"),
      expiresAt: new Date(Date.now() + 3600000),
      mfaVerifiedAt: new Date(),
    },
  });

  assert.equal((await req("admin/reconciliation")).status, 401);
  assert.equal((await req("admin/reconciliation", "GET", undefined, memberToken)).status, 403);

  const suffix = randomUUID().replaceAll("-", "");
  const piId = "pi_ci_rec_" + suffix;
  const campaign = await db.donationCampaign.create({
    data: {
      organizationId: org.id,
      title: "CI Settlement Test " + suffix.slice(0, 6),
      purpose: "Synthetic test",
      currency: "usd",
      published: true,
    },
  });
  campaignId = campaign.id;
  const donation = await db.donation.create({
    data: {
      campaignId: campaign.id,
      donorId: admin.id,
      amountMinor: 5000,
      currency: "usd",
      status: "paid",
      paymentIntentId: piId,
    },
  });
  donationId = donation.id;

  const payout = await db.providerPayout.create({
    data: {
      organizationId: org.id,
      providerPayoutId: "po_ci_rec_" + suffix,
      amountMinor: 4825,
      currency: "usd",
      state: "paid",
      lastProviderEventId: "evt_ci_rec_" + suffix,
      lastProviderEventCreated: Math.floor(Date.now() / 1000),
    },
  });
  payoutId = payout.id;

  const created = await req(
    "admin/reconciliation",
    "POST",
    {
      kind: "create_batch",
      label: "CI-BATCH-" + suffix.slice(0, 8),
      payoutId,
      periodStart: "2026-12-01T00:00:00Z",
      periodEnd: "2026-12-07T23:59:59Z",
    },
    adminToken
  );
  assert.equal(created.status, 201, JSON.stringify(created));
  batchId = created.data.batch.id;

  // Reject bad math line
  const badLine = await req(
    "admin/reconciliation",
    "POST",
    {
      kind: "ingest_lines",
      batchId,
      lines: [
        {
          providerTxnId: "txn_bad_" + suffix,
          kind: "charge",
          grossMinor: 5000,
          feeMinor: 175,
          netMinor: 5000,
          currency: "usd",
          paymentIntentId: piId,
          occurredAt: "2026-12-02T10:00:00Z",
        },
      ],
    },
    adminToken
  );
  assert.equal(badLine.status, 422);

  // Ingest matching charge + payout transfer line
  const ingest = await req(
    "admin/reconciliation",
    "POST",
    {
      kind: "ingest_lines",
      batchId,
      lines: [
        {
          providerTxnId: "txn_chg_" + suffix,
          kind: "charge",
          grossMinor: 5000,
          feeMinor: 175,
          netMinor: 4825,
          currency: "usd",
          paymentIntentId: piId,
          occurredAt: "2026-12-02T10:00:00Z",
        },
        {
          providerTxnId: "txn_po_" + suffix,
          kind: "payout",
          grossMinor: -4825,
          feeMinor: 0,
          netMinor: -4825,
          currency: "usd",
          occurredAt: "2026-12-03T10:00:00Z",
        },
      ],
    },
    adminToken
  );
  assert.equal(ingest.status, 200, JSON.stringify(ingest));
  assert.equal(ingest.data.ingested, 2);
  assert.equal(ingest.data.unmatched, 0);

  // Discrepant bank deposit must NOT allow proposal
  const badBank = await req(
    "admin/reconciliation",
    "POST",
    {
      kind: "record_bank_deposit",
      batchId,
      bankStatementRef: "STMT-CI-001",
      bankDepositedMinor: 4800,
      bankDepositedAt: "2026-12-04T12:00:00Z",
    },
    adminToken
  );
  assert.equal(badBank.status, 200);
  assert.equal(badBank.data.batch.status, "discrepancy");
  assert.equal(
    (await req("admin/reconciliation", "POST", { kind: "propose_reconcile", batchId }, adminToken))
      .status,
    409
  );

  // Correct bank deposit balances the batch
  const goodBank = await req(
    "admin/reconciliation",
    "POST",
    {
      kind: "record_bank_deposit",
      batchId,
      bankStatementRef: "STMT-CI-001",
      bankDepositedMinor: 4825,
      bankDepositedAt: "2026-12-04T12:00:00Z",
    },
    adminToken
  );
  assert.equal(goodBank.status, 200);
  assert.equal(goodBank.data.batch.status, "balanced");
  assert.equal(goodBank.data.batch.varianceMinor, 0);

  // Propose by maker
  const proposed = await req(
    "admin/reconciliation",
    "POST",
    { kind: "propose_reconcile", batchId },
    adminToken
  );
  assert.equal(proposed.status, 200);
  assert.equal(proposed.data.batch.status, "proposed_reconciled");

  // Same maker cannot self-approve
  const selfApprove = await req(
    "admin/reconciliation",
    "POST",
    { kind: "approve_reconcile", batchId },
    adminToken
  );
  assert.equal(selfApprove.status, 403);
  assert.equal(selfApprove.error.code, "SEPARATION_OF_DUTIES");

  // Different MFA-verified finance checker approves & posts balanced journal
  const approved = await req(
    "admin/reconciliation",
    "POST",
    { kind: "approve_reconcile", batchId },
    checkerToken
  );
  assert.equal(approved.status, 200, JSON.stringify(approved));
  assert.equal(approved.data.batch.status, "reconciled");
  journalId = approved.data.journalEntryId;
  const journal = await db.journalEntry.findUniqueOrThrow({
    where: { id: journalId },
    include: { lines: true },
  });
  const totalDebit = journal.lines.reduce((s, l) => s + l.debitMinor, 0);
  const totalCredit = journal.lines.reduce((s, l) => s + l.creditMinor, 0);
  assert.equal(totalDebit, 5000);
  assert.equal(totalCredit, 5000);

  // Maker/checker payout exception resolution
  const note = await db.payoutReviewNote.create({
    data: { payoutId, authorId: admin.id, body: "Synthetic reconciliation exception note." },
  });
  noteId = note.id;
  const reqRes = await req(
    "admin/reconciliation",
    "POST",
    { kind: "request_exception_resolution", noteId, resolutionCode: "bank_statement_matched" },
    adminToken
  );
  assert.equal(reqRes.status, 201);
  resolutionId = reqRes.data.resolution.id;
  assert.equal(
    (
      await req(
        "admin/reconciliation",
        "POST",
        { kind: "decide_exception_resolution", resolutionId, decision: "resolved" },
        adminToken
      )
    ).status,
    403
  );
  const decided = await req(
    "admin/reconciliation",
    "POST",
    { kind: "decide_exception_resolution", resolutionId, decision: "resolved" },
    checkerToken
  );
  assert.equal(decided.status, 200);
  assert.equal(decided.data.resolution.status, "resolved");

  console.log("Verified F-031 settlement matching, variance gate, maker/checker separation, and balanced journal.");
} finally {
  if (resolutionId) await db.payoutExceptionResolution.deleteMany({ where: { id: resolutionId } });
  if (noteId) await db.payoutReviewNote.deleteMany({ where: { id: noteId } });
  if (batchId) {
    await db.settlementLineItem.deleteMany({ where: { batchId } });
    await db.settlementBatch.deleteMany({ where: { id: batchId } });
  }
  if (journalId) {
    await db.journalLine.deleteMany({ where: { entryId: journalId } });
    await db.journalEntry.deleteMany({ where: { id: journalId } });
  }
  if (payoutId) await db.providerPayout.deleteMany({ where: { id: payoutId } });
  if (donationId) await db.donation.deleteMany({ where: { id: donationId } });
  if (campaignId) await db.donationCampaign.deleteMany({ where: { id: campaignId } });
  if (adminSession) await db.authSession.deleteMany({ where: { id: adminSession.id } });
  if (checkerSession) await db.authSession.deleteMany({ where: { id: checkerSession.id } });
  if (checkerUser) {
    await db.organizationMembership.deleteMany({ where: { userId: checkerUser.id } });
    await db.user.deleteMany({ where: { id: checkerUser.id } });
  }
  await db.$disconnect();
}
