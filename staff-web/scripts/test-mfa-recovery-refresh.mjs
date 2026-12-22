// F-038 integration test: rotating refresh-token families, reuse revocation,
// MFA recovery code generation, one-time redemption, rotation, and lost-device reset.
// Disposable masjid_ci PostgreSQL only.
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

if (
  process.env.NODE_ENV === "production" ||
  process.env.VERCEL ||
  !process.env.DATABASE_URL?.includes("/masjid_ci")
) {
  throw Error("MFA recovery/refresh tests require disposable masjid_ci PostgreSQL.");
}

const { password } = JSON.parse(readFileSync("/tmp/masjid-ci-accounts.json", "utf8"));
const db = new PrismaClient();
const base = "http://127.0.0.1:3000/api/v1/";
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function decodeBase32(value) {
  let carry = 0, bits = 0;
  const result = [];
  for (const ch of value.toUpperCase().replace(/=+$/, "")) {
    const digit = alphabet.indexOf(ch);
    carry = (carry << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      result.push((carry >>> bits) & 255);
    }
  }
  return Buffer.from(result);
}
function totp(secret, offsetSteps = 0) {
  const step = Math.floor(Date.now() / 30000) + offsetSteps;
  const count = Buffer.alloc(8);
  count.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", decodeBase32(secret)).update(count).digest();
  const off = digest[digest.length - 1] & 0x0f;
  return String((digest.readUInt32BE(off) & 0x7fffffff) % 1000000).padStart(6, "0");
}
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

let testUserId = null;
try {
  const org = await db.organization.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
  const adminRef = await db.user.findFirstOrThrow({ where: { role: "admin" } });
  const email = "mfa-ci-" + randomUUID() + "@local.test";
  const user = await db.user.create({
    data: {
      email,
      firstName: "Mfa",
      lastName: "Tester",
      passwordHash: adminRef.passwordHash,
      role: "member",
      verifiedAt: new Date(),
      memberships: { create: { organizationId: org.id, status: "active" } },
    },
  });
  testUserId = user.id;

  // 1. Login returns session token + rotating refresh token
  const login = await req("auth/login", "POST", { email, password });
  assert.equal(login.status, 200, JSON.stringify(login));
  assert.ok(login.data.token);
  assert.ok(login.data.refreshToken);

  // 2. Rotate refresh token -> old access & refresh invalid, new ones valid
  const rotated1 = await req("auth/refresh", "POST", { refreshToken: login.data.refreshToken });
  assert.equal(rotated1.status, 200, JSON.stringify(rotated1));
  assert.notEqual(rotated1.data.refreshToken, login.data.refreshToken);
  assert.equal((await req("auth/me", "GET", undefined, rotated1.data.token)).data.id, testUserId);

  // 3. Replaying consumed refresh token MUST revoke the entire family
  const reuse = await req("auth/refresh", "POST", { refreshToken: login.data.refreshToken });
  assert.equal(reuse.status, 401);
  assert.equal(reuse.error.code, "REFRESH_REUSE_DETECTED");
  const afterReuse = await req("auth/refresh", "POST", { refreshToken: rotated1.data.refreshToken });
  assert.equal(afterReuse.status, 401);
  assert.equal((await req("auth/me", "GET", undefined, rotated1.data.token)).data, null);

  // 4. Sign in again and enroll MFA -> receives 10 one-time recovery codes
  const login2 = await req("auth/login", "POST", { email, password });
  assert.equal(login2.status, 200);
  const setup = await req("auth/mfa-setup", "POST", { password }, login2.data.token);
  assert.equal(setup.status, 200, JSON.stringify(setup));
  const secret = setup.data.secret;
  const enable = await req("auth/mfa-enable", "POST", { code: totp(secret, -1) }, login2.data.token);
  assert.equal(enable.status, 200, JSON.stringify(enable));
  assert.equal(enable.data.recoveryCodes.length, 10);
  const [code1, code2] = enable.data.recoveryCodes;

  // 5. Redeem recovery code once -> succeeds & returns MFA-verified session; replay fails
  const recover1 = await req("auth/mfa-recover", "POST", {
    email,
    password,
    recoveryCode: code1,
  });
  assert.equal(recover1.status, 200, JSON.stringify(recover1));
  assert.equal(recover1.data.mfaVerified, true);
  assert.equal(recover1.data.remainingRecoveryCodes, 9);
  const replayCode = await req("auth/mfa-recover", "POST", {
    email,
    password,
    recoveryCode: code1,
  });
  assert.equal(replayCode.status, 401);

  // 6. Lost-authenticator reset revokes prior sessions and requires fresh MFA enrollment
  const reset = await req("auth/mfa-recover", "POST", {
    email,
    password,
    recoveryCode: code2,
    resetAuthenticator: true,
  });
  assert.equal(reset.status, 200, JSON.stringify(reset));
  assert.equal(reset.data.mfaReset, true);
  assert.equal(reset.data.remainingRecoveryCodes, 0);
  assert.equal((await req("auth/me", "GET", undefined, recover1.data.token)).data, null);
  const updated = await db.user.findUniqueOrThrow({ where: { id: testUserId } });
  assert.equal(updated.mfaEnabledAt, null);
  assert.equal(updated.mfaSecretEncrypted, null);

  console.log("Verified F-038 rotating refresh families, reuse revocation, MFA recovery codes, and reset.");
} finally {
  if (testUserId) {
    await db.auditEvent.deleteMany({ where: { actorId: testUserId } });
    await db.mfaRecoveryCode.deleteMany({ where: { userId: testUserId } });
    await db.refreshToken.deleteMany({ where: { userId: testUserId } });
    await db.authSession.deleteMany({ where: { userId: testUserId } });
    await db.organizationMembership.deleteMany({ where: { userId: testUserId } });
    await db.user.deleteMany({ where: { id: testUserId } });
  }
  await db.$disconnect();
}
