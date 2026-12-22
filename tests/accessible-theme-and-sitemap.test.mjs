import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(new URL("../masjid-mobile/package.json", import.meta.url));
const ts = require("typescript");

function loadTheme() {
  const native = { Platform: { OS: "ios" }, StyleSheet: { create: (v) => v } };
  const code = ts.transpileModule(readFileSync("masjid-mobile/src/theme.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(code, { exports: mod.exports, module: mod, require: () => native });
  return mod.exports;
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const l1 = luminance(a), l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test("accessible palettes meet WCAG AA 4.5:1 contrast for primary and muted ink in light/dark/high-contrast modes", () => {
  const { getAccessiblePalette } = loadTheme();
  for (const scheme of ["light", "dark"]) {
    for (const highContrast of [false, true]) {
      const p = getAccessiblePalette({ scheme, highContrast });
      assert.ok(contrast(p.ink, p.card) >= 4.5, `${scheme} hc=${highContrast} ink/card`);
      assert.ok(contrast(p.muted, p.card) >= 4.5, `${scheme} hc=${highContrast} muted/card`);
      assert.ok(contrast(p.deep, p.card) >= 4.5, `${scheme} hc=${highContrast} deep/card`);
    }
  }
});

test("segmented sitemap route is fail-closed and paginated at 400 items per segment", () => {
  const src = readFileSync("staff-web/src/app/api/v1/public/sitemap/[kind]/route.ts", "utf8");
  assert.match(src, /PAGE_SIZE\s*=\s*400/);
  assert.match(src, /publicIndexOrigin/);
  assert.match(src, /sitemapindex/);
  assert.match(src, /approvedById:\s*\{\s*not:\s*null\s*\}/);
  assert.match(src, /Cache-Control":\s*"no-store"/);
});
