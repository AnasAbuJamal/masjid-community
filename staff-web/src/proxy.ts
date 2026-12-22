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

function isProtectedPortalPath(pathname: string): boolean {
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/staff" ||
    pathname.startsWith("/staff/") ||
    pathname === "/mfa" ||
    pathname.startsWith("/mfa/") ||
    pathname.startsWith("/host/")
  );
}

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (isProtectedPortalPath(pathname)) {
    const privatePortalEnabled = !!process.env.SILA_STAFF_PORTAL_KEY?.trim();
    const hasSessionCookie = !!req.cookies.get("masjid_session")?.value;
    if (privatePortalEnabled && !hasSessionCookie) {
      return new NextResponse("Not Found", {
        status: 404,
        headers: {
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex, nofollow",
          "Content-Type": "text/plain; charset=utf-8",
        },
      });
    }
    const res = NextResponse.next();
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }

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
  matcher: [
    "/api/v1/:path*",
    "/api/health",
    "/api/ready",
    "/admin",
    "/admin/:path*",
    "/staff",
    "/staff/:path*",
    "/mfa",
    "/mfa/:path*",
    "/host/:path*",
  ],
};
