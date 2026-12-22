import type { Metadata } from "next";
import { timingSafeEqual } from "node:crypto";
import { notFound } from "next/navigation";
import { StaffLoginForm } from "../StaffLoginForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Authorized Access | SILA",
  robots: { index: false, follow: false, nocache: true },
};

function matchesPortalKey(provided: string, expected: string | undefined): boolean {
  if (!expected || expected.length < 16) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export default async function PrivatePortalPage({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  if (!matchesPortalKey(key, process.env.SILA_STAFF_PORTAL_KEY?.trim())) {
    notFound();
  }
  return <StaffLoginForm privatePortal />;
}
