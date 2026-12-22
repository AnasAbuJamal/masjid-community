import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseAllowedOrigins, isAllowedCrossOrigin } from "../staff-web/src/lib/cors.ts";

test("parseAllowedOrigins rejects wildcards, credentials, paths, trailing slashes, and HTTP in production", () => {
  const allowed = parseAllowedOrigins(
    [
      "https://sila-masjid-mobile.vercel.app",
      "*",
      "https://*.vercel.app",
      "http://insecure.example.com",
      "http://localhost:8081",
      "https://user:pass@evil.example.com",
      "https://evil.example.com/path",
      "https://evil.example.com/",
      "https://evil.example.com?a=1",
      "not-a-url",
    ].join(","),
    "production"
  );
  assert.deepEqual([...allowed], ["https://sila-masjid-mobile.vercel.app"]);
  assert.equal(isAllowedCrossOrigin("https://sila-masjid-mobile.vercel.app", "https://sila-masjid-mobile.vercel.app", "production"), true);
  assert.equal(isAllowedCrossOrigin("https://sila-masjid-mobile.vercel.app.evil.com", "https://sila-masjid-mobile.vercel.app", "production"), false);
  assert.equal(isAllowedCrossOrigin("http://localhost:8081", "http://localhost:8081", "production"), false);
  assert.equal(isAllowedCrossOrigin("http://localhost:8081", "http://localhost:8081", "development"), true);
  assert.equal(isAllowedCrossOrigin(null, "https://sila-masjid-mobile.vercel.app", "production"), false);
});

test("CORS proxy and assertSameOrigin never allow credentials cross-origin and preserve cookie CSRF guard", () => {
  const proxy = readFileSync("staff-web/src/proxy.ts", "utf8");
  const proxyCode = proxy.replace(/\/\/.*$/gm, "");
  const http = readFileSync("staff-web/src/lib/http.ts", "utf8");
  const mobileApi = readFileSync("masjid-mobile/src/api.ts", "utf8");

  assert.doesNotMatch(proxyCode, /Access-Control-Allow-Credentials/i, "CORS must stay Bearer-only without credentials");
  assert.match(proxy, /isAllowedCrossOrigin\(origin\)/);
  assert.match(proxy, /Vary:\s*"Origin"|append\("Vary",\s*"Origin"\)/);
  assert.match(http, /const cookieAuth = req\.cookies\.has\("masjid_session"\) && !bearer/);
  assert.match(http, /if \(!sameOrigin && \(cookieAuth \|\| !isAllowedCrossOrigin\(origin\)\)\)/);
  assert.match(mobileApi, /credentials:"omit"/);
});
