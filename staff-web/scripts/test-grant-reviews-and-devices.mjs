// F-039 & F-042 integration test: independent role grant recertification
// (separation of duties + revocation) and bounded push device token lifecycle.
// Disposable masjid_ci PostgreSQL only.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

if (
  process.env.NODE_ENV === "production" ||
  process.env.VERCEL ||
  !process.env.DATABASE_URL?.includes("/masjid_ci")
) {
  throw Error("Grant review and device tests require disposable masjid_ci PostgreSQL.");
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
let secondAdmin = null;
let secondAdminSession = null;
let staffUser = null;
let grantId = null;

try {
  const org = await db.organization.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
  const admin = await db.user.findUniqueOrThrow({ where: { email: adminEmail } });
  const adminToken = randomBytes(32).toString("base64url");
  adminSession = await db.authSession.create({
    data: {
      userId: admin.id,
      tokenHash: createHash("sha256").update(adminToken).digest("hex"),
      expiresAt: new Date(Date.now() + 3600000),
      mfaVerifiedAt: new Date(),
    },
  });

  secondAdmin = await db.user.create({
    data: {
      email: "reviewer-admin-" + randomUUID() + "@local.test",
      firstName: "Second",
      lastName: "Admin",
      passwordHash: admin.passwordHash,
      role: "admin",
      verifiedAt: new Date(),
      mfaEnabledAt: new Date(),
      memberships: { create: { organizationId: org.id, status: "active" } },
    },
  });
  const secondToken = randomBytes(32).toString("base64url");
  secondAdminSession = await db.authSession.create({
    data: {
      userId: secondAdmin.id,
      tokenHash: createHash("sha256").update(secondToken).digest("hex"),
      expiresAt: new Date(Date.now() + 3600000),
      mfaVerifiedAt: new Date(),
    },
  });

  staffUser = await db.user.create({
    data: {
      email: "staff-grant-" + randomUUID() + "@local.test",
      firstName: "Staff",
      lastName: "Member",
      passwordHash: admin.passwordHash,
      role: "staff",
      verifiedAt: new Date(),
      mfaEnabledAt: new Date(),
      memberships: { create: { organizationId: org.id, status: "active" } },
    },
    include: { memberships: true },
  });
  const grant = await db.roleGrant.create({
    data: {
      membershipId: staffUser.memberships[0].id,
      capability: "worship_publish",
      grantedById: admin.id,
    },
  });
  grantId = grant.id;
  const staffSession = await db.authSession.create({
    data: {
      userId: staffUser.id,
      tokenHash: createHash("sha256").update(randomBytes(32).toString("base64url")).digest("hex"),
      expiresAt: new Date(Date.now() + 3600000),
      mfaVerifiedAt: new Date(),
    },
  });

  // Grantor cannot self-recertify
  const grantorAttempt = await req(
    "admin/team/reviews",
    "POST",
    { grantId, decision: "approved", reason: "Attempted grantor self review." },
    adminToken
  );
  assert.equal(grantorAttempt.status, 403);
  assert.equal(grantorAttempt.error.code, "SEPARATION_OF_DUTIES");

  // Independent second admin approves recertification
  const approve = await req(
    "admin/team/reviews",
    "POST",
    { grantId, decision: "approved", reason: "Quarterly independent access review passed.", nextReviewDays: 30 },
    secondToken
  );
  assert.equal(approve.status, 201, JSON.stringify(approve));
  assert.equal(approve.data.review.decision, "approved");

  // Independent revocation immediately revokes grant and staff sessions
  const revoke = await req(
    "admin/team/reviews",
    "POST",
    { grantId, decision: "revoked", reason: "Role rotation completed; revoking capability." },
    secondToken
  );
  assert.equal(revoke.status, 201, JSON.stringify(revoke));
  assert.equal(revoke.data.sessionRevoked, true);
  assert.ok((await db.roleGrant.findUniqueOrThrow({ where: { id: grantId } })).revokedAt);
  assert.ok((await db.authSession.findUniqueOrThrow({ where: { id: staffSession.id } })).revokedAt);

  // Push device token lifecycle (F-042)
  const memberLogin = await req("auth/login", "POST", { email: memberEmail, password });
  assert.equal(memberLogin.status, 200);
  const memberToken = memberLogin.data.token;
  assert.equal((await req("me/devices")).status, 401);

  const syntheticToken = "ExponentPushToken[ci_synthetic_" + randomUUID().replaceAll("-", "") + "]";
  const reg = await req("me/devices", "POST", { platform: "ios", token: syntheticToken }, memberToken);
  assert.equal(reg.status, 201, JSON.stringify(reg));
  assert.equal(reg.data.device.tokenSuffix, syntheticToken.slice(-6));
  const list = await req("me/devices", "GET", undefined, memberToken);
  assert.equal(list.status, 200);
  assert.ok(!JSON.stringify(list.data).includes(syntheticToken), "raw push token must never be exposed");
  const del = await req("me/devices", "DELETE", { deviceId: reg.data.device.id }, memberToken);
  assert.equal(del.status, 200);
  assert.equal(del.data.revoked, true);

  console.log("Verified F-039 independent role grant reviews/revocation and F-042 push device lifecycle.");
} finally {
  const member = await db.user.findUnique({ where: { email: memberEmail } });
  if (member) await db.pushDevice.deleteMany({ where: { userId: member.id } });
  if (grantId) {
    await db.roleGrantReview.deleteMany({ where: { grantId } });
    await db.roleGrant.deleteMany({ where: { id: grantId } });
  }
  if (staffUser) {
    await db.authSession.deleteMany({ where: { userId: staffUser.id } });
    await db.organizationMembership.deleteMany({ where: { userId: staffUser.id } });
    await db.user.deleteMany({ where: { id: staffUser.id } });
  }
  if (secondAdminSession) await db.authSession.deleteMany({ where: { id: secondAdminSession.id } });
  if (secondAdmin) {
    await db.auditEvent.deleteMany({ where: { actorId: secondAdmin.id } });
    await db.organizationMembership.deleteMany({ where: { userId: secondAdmin.id } });
    await db.user.deleteMany({ where: { id: secondAdmin.id } });
  }
  if (adminSession) await db.authSession.deleteMany({ where: { id: adminSession.id } });
  await db.$disconnect();
}
