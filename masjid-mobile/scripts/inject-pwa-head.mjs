import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const targetDir = process.argv[2] ? resolve(process.argv[2]) : resolve("dist");
const indexPath = resolve(targetDir, "index.html");
let html = readFileSync(indexPath, "utf8");

if (!html.includes("</head>")) {
  throw new Error(`Cannot inject PWA head tags: missing </head> in ${indexPath}`);
}

const pwaHead = [
  '    <meta name="description" content="Published prayer times, official notices, gatherings, and member services from your mosque." />',
  '    <meta name="theme-color" content="#1C5490" />',
  '    <meta name="apple-mobile-web-app-capable" content="yes" />',
  '    <meta name="mobile-web-app-capable" content="yes" />',
  '    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />',
  '    <meta name="apple-mobile-web-app-title" content="SILA" />',
  '    <link rel="manifest" href="/manifest.json" />',
  '    <link rel="stylesheet" href="/dusk-theme.css" />',
  '    <link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png" />',
  '    <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />',
  '    <script src="/register-sw.js" defer></script>',
].join("\n");

html = html.replace("<title>Masjid Community</title>", "<title>SILA · Masjid Community</title>");
if (!html.includes('rel="manifest"')) {
  html = html.replace("</head>", `${pwaHead}\n  </head>`);
}
if (html.includes('name="viewport"') && !html.includes("viewport-fit=cover")) {
  html = html.replace(
    /content="([^"]*)"(?=\s*\/>)/,
    (match, val) => (val.includes("width=device-width") ? `content="${val}, viewport-fit=cover"` : match)
  );
}

writeFileSync(indexPath, html, "utf8");
console.log(`Injected PWA head tags into ${indexPath}`);
