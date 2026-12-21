import { NextRequest, NextResponse } from "next/server";
import { isAllowedCrossOrigin } from "./lib/cors";

const ALLOWED_METHODS = "GET, POST, PUT, PATCH, DELETE, OPTIONS";
const ALLOWED_HEADERS = "Content-Type, Authorization, X-Request-Id, Accept";
const EXPOSED_HEADERS = "X-Request-Id, Retry-After";

function isSameAuthority(req: NextRequest, origin: string | null): boolean {
  if (!origin) return false;
  const host = req.headers.get("host");
  return !!host && origin === `${req.nextUrl.protocol}//${host}`;
}

export function proxy(req: NextRequest) {
  const origin = req.headers.get("origin");
  const allowedCross = isAllowedCrossOrigin(origin);
  const sameOrigin = isSameAuthority(req, origin);

  if (req.method === "OPTIONS") {
    if (allowedCross && origin) {
      return new NextResponse(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": ALLOWED_METHODS,
          "Access-Control-Allow-Headers": ALLOWED_HEADERS,
          "Access-Control-Expose-Headers": EXPOSED_HEADERS,
          "Access-Control-Max-Age": "600",
          "Cross-Origin-Resource-Policy": "cross-origin",
          Vary: "Origin",
        },
      });
    }
    if (sameOrigin) {
      return new NextResponse(null, { status: 204, headers: { Vary: "Origin" } });
    }
    return new NextResponse(null, { status: 403, headers: { Vary: "Origin" } });
  }

  const res = NextResponse.next();
  res.headers.append("Vary", "Origin");
  res.headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  // Never emit Access-Control-Allow-Credentials: cross-origin mobile web uses
  // Authorization: Bearer tokens only, keeping cookie-authenticated staff writes
  // strictly same-origin.
  if (allowedCross && origin) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Access-Control-Expose-Headers", EXPOSED_HEADERS);
  }
  return res;
}

export const config = {
  matcher: ["/api/v1/:path*", "/api/health", "/api/ready"],
};
