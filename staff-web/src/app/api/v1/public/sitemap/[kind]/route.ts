import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { publicIndexOrigin, publicIndexPath } from "@/lib/public-indexing";

const PAGE_SIZE = 400;
const kinds = new Set(["index", "gatherings", "updates", "learning", "faith"]);

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

// F-034: Segmented, paginated XML sitemap beyond the 400-record single-file cap.
// Fail closed unless indexing is explicitly enabled with a valid public origin.
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ kind: string }> }
) {
  const origin = publicIndexOrigin(
    process.env.SILA_PUBLIC_INDEXING_ENABLED,
    process.env.SILA_PUBLIC_SITE_URL
  );
  if (!origin) {
    return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const { kind } = await params;
  if (!kinds.has(kind)) {
    return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const org = await db.organization.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!org) {
    return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const now = new Date();
  const organizationId = org.id;

  if (kind === "index") {
    const [gatherings, updates, learning, faith] = await Promise.all([
      db.event.count({ where: { organizationId, status: "published", endAt: { gte: now } } }),
      db.announcement.count({ where: { organizationId, status: "published", publishedAt: { lte: now } } }),
      db.schoolProgram.count({ where: { organizationId, published: true } }),
      db.faithNotice.count({ where: { organizationId, status: "published", approvedById: { not: null }, publishedAt: { lte: now } } }),
    ]);
    const refs: string[] = [];
    for (const [segment, total] of [
      ["gatherings", gatherings],
      ["updates", updates],
      ["learning", learning],
      ["faith", faith],
    ] as const) {
      const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      for (let page = 1; page <= pages; page++) {
        refs.push(`<sitemap><loc>${escapeXml(`${origin}/api/v1/public/sitemap/${segment}?page=${page}`)}</loc></sitemap>`);
      }
    }
    const xml = `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${refs.join("")}</sitemapindex>`;
    return new NextResponse(xml, {
      status: 200,
      headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const pageParam = req.nextUrl.searchParams.get("page") || "1";
  if (!/^[1-9]\d{0,3}$/.test(pageParam)) {
    return new NextResponse("Invalid page", { status: 422, headers: { "Cache-Control": "no-store" } });
  }
  const page = Number(pageParam);
  const skip = (page - 1) * PAGE_SIZE;

  let rows: { id: string }[] = [];
  if (kind === "gatherings") {
    rows = await db.event.findMany({
      where: { organizationId, status: "published", endAt: { gte: now } },
      orderBy: [{ startAt: "asc" }, { id: "asc" }],
      skip,
      take: PAGE_SIZE,
      select: { id: true },
    });
  } else if (kind === "updates") {
    rows = await db.announcement.findMany({
      where: { organizationId, status: "published", publishedAt: { lte: now } },
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
      skip,
      take: PAGE_SIZE,
      select: { id: true },
    });
  } else if (kind === "learning") {
    rows = await db.schoolProgram.findMany({
      where: { organizationId, published: true },
      orderBy: { id: "asc" },
      skip,
      take: PAGE_SIZE,
      select: { id: true },
    });
  } else if (kind === "faith") {
    rows = await db.faithNotice.findMany({
      where: { organizationId, status: "published", approvedById: { not: null }, publishedAt: { lte: now } },
      orderBy: [{ localDate: "desc" }, { id: "asc" }],
      skip,
      take: PAGE_SIZE,
      select: { id: true },
    });
  }

  const urls = rows
    .map((item) => publicIndexPath(kind as "gatherings" | "updates" | "learning" | "faith", item.id))
    .filter((p): p is string => !!p)
    .map((p) => `<url><loc>${escapeXml(origin + p)}</loc><changefreq>weekly</changefreq><priority>0.6</priority></url>`)
    .join("");
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
  return new NextResponse(xml, {
    status: 200,
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-store" },
  });
}
