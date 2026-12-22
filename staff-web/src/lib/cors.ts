/**
 * Strict CORS origin allowlist helper shared by proxy.ts and http.ts.
 * Wildcards, credentials-in-URL, paths, queries, and trailing slashes are rejected.
 * Production deployments only accept https:// origins.
 */
export function parseAllowedOrigins(
  raw: string | undefined = process.env.ALLOWED_ORIGINS,
  nodeEnv: string | undefined = process.env.NODE_ENV
): Set<string> {
  const allowed = new Set<string>();
  if (!raw) return allowed;
  const allowLocalHttp = nodeEnv !== "production";
  for (const entry of raw.split(",")) {
    const trimmed = entry.trim();
    if (!trimmed || trimmed === "*" || trimmed.includes("*")) continue;
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      continue;
    }
    if (parsed.username || parsed.password) continue;
    if (parsed.search || parsed.hash) continue;
    if (parsed.pathname !== "/") continue;
    if (trimmed !== parsed.origin) continue;
    const isHttps = parsed.protocol === "https:";
    const isLocalDevHttp =
      allowLocalHttp &&
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    if (isHttps || isLocalDevHttp) {
      allowed.add(parsed.origin);
    }
  }
  return allowed;
}

export function isAllowedCrossOrigin(
  origin: string | null,
  raw: string | undefined = process.env.ALLOWED_ORIGINS,
  nodeEnv: string | undefined = process.env.NODE_ENV
): boolean {
  if (!origin) return false;
  return parseAllowedOrigins(raw, nodeEnv).has(origin);
}
