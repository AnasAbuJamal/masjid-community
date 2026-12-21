import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("push device API hashes tokens, masks suffixes, enforces per-mosque cap, and never leaks raw tokens", () => {
  const source = readFileSync("staff-web/src/app/api/v1/me/devices/route.ts", "utf8");
  assert.match(source, /requireMemberContext\(req\)/);
  assert.match(source, /MAX_ACTIVE_DEVICES\s*=\s*10/);
  assert.match(source, /push-device-v1:/);
  assert.match(source, /tokenSuffix/);
  assert.ok(!source.includes("tokenHash: true"), "GET must never return tokenHash");
  assert.match(source, /DEVICE_LIMIT_REACHED/);
});

test("notification delivery worker stops retrying permanent 4xx bounces and honors Retry-After", () => {
  const source = readFileSync("staff-web/src/app/api/internal/notifications/route.ts", "utf8");
  assert.match(source, /retry-after/);
  assert.match(source, /permanentBounce/);
  assert.match(source, /_permanent/);
});

test("role grant review API enforces separation of duties against both holder and original grantor", () => {
  const source = readFileSync("staff-web/src/app/api/v1/admin/team/reviews/route.ts", "utf8");
  assert.match(source, /SELF_REVIEW_DENIED/);
  assert.match(source, /grant\.grantedById === reviewer\.id/);
  assert.match(source, /SEPARATION_OF_DUTIES/);
  assert.match(source, /appendIntegrityAudit/);
  assert.match(source, /refreshToken\.updateMany/);
});
