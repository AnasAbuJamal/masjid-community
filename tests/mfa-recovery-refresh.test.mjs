import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import crypto from "node:crypto";
import vm from "node:vm";

const require = createRequire(new URL("../staff-web/package.json", import.meta.url));
const ts = require("typescript");

function loadMfa() {
  class HttpError extends Error {
    constructor(status, code, message) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  const code = ts.transpileModule(readFileSync("staff-web/src/lib/mfa.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(code, {
    exports: mod.exports,
    module: mod,
    Buffer,
    process,
    require: (id) => {
      if (id === "node:crypto") return crypto;
      if (id === "./http") return { HttpError };
      throw new Error("Unexpected import: " + id);
    },
  });
  return mod.exports;
}

const {
  decryptMfaSecretWithMeta,
  encryptMfaSecret,
  generateMfaSecret,
  generateRecoveryCodes,
  hashRecoveryCode,
  normalizeRecoveryCode,
} = loadMfa();

test("recovery codes are unambiguous, normalized, and domain-hash isolated per user", () => {
  const codes = generateRecoveryCodes(10);
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  for (const code of codes) {
    assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
  }
  const norm = normalizeRecoveryCode("  " + codes[0].toLowerCase().replaceAll("-", " ") + "  ");
  assert.ok(norm);
  assert.equal(norm.length, 12);
  assert.notEqual(hashRecoveryCode("user_a", norm), hashRecoveryCode("user_b", norm));
  assert.equal(normalizeRecoveryCode("invalid!"), null);
  assert.equal(normalizeRecoveryCode("AAAA-BBBB-OOO0"), null);
});

test("MFA secret encryption supports key version rotation via MFA_ENCRYPTION_KEY_PREVIOUS", () => {
  const oldKey = randomBytes(32).toString("hex");
  const newKey = randomBytes(32).toString("hex");
  const prevEnv = {
    MFA_ENCRYPTION_KEY: process.env.MFA_ENCRYPTION_KEY,
    MFA_ENCRYPTION_KEY_PREVIOUS: process.env.MFA_ENCRYPTION_KEY_PREVIOUS,
    MFA_KEY_VERSION: process.env.MFA_KEY_VERSION,
  };
  try {
    process.env.MFA_ENCRYPTION_KEY = oldKey;
    process.env.MFA_KEY_VERSION = "1";
    delete process.env.MFA_ENCRYPTION_KEY_PREVIOUS;
    const secret = generateMfaSecret();
    const cipherV1 = encryptMfaSecret(secret);
    assert.ok(cipherV1.startsWith("v2:1:"));

    process.env.MFA_ENCRYPTION_KEY = newKey;
    process.env.MFA_ENCRYPTION_KEY_PREVIOUS = oldKey;
    process.env.MFA_KEY_VERSION = "2";
    const meta = decryptMfaSecretWithMeta(cipherV1);
    assert.equal(meta.secret, secret);
    assert.equal(meta.keyVersion, 1);
    assert.equal(meta.needsRotation, true);

    const cipherV2 = encryptMfaSecret(meta.secret);
    assert.ok(cipherV2.startsWith("v2:2:"));
    const meta2 = decryptMfaSecretWithMeta(cipherV2);
    assert.equal(meta2.secret, secret);
    assert.equal(meta2.keyVersion, 2);
    assert.equal(meta2.needsRotation, false);
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
