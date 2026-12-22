import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireVerified } from "@/lib/auth";
import { assertSameOrigin, handled, HttpError, jsonBody, ok } from "@/lib/http";
import { createPaymentMethodPortalSession } from "@/lib/recurring-provider";

// F-027: Hosted payment-method recovery only for an authenticated donor's own
// active/past-due mandate in the selected operational mosque.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handled(async () => {
    assertSameOrigin(req);
    const user = await requireVerified(req);
    z.object({ confirm: z.literal(true) }).strict().parse(await jsonBody(req));
    const { id } = await params;
    const org = await db.organization.findFirstOrThrow({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true },
    });
    const gift = await db.recurringGift.findFirst({
      where: { id, donorId: user.id, campaign: { organizationId: org.id } },
      select: {
        id: true,
        status: true,
        stripeCustomerId: true,
        stripeSubscriptionId: true,
      },
    });
    if (!gift) throw new HttpError(404, "NOT_FOUND", "Monthly gift unavailable.");
    if (!["active", "past_due", "incomplete", "paused"].includes(gift.status)) {
      throw new HttpError(
        409,
        "RECURRING_NOT_RECOVERABLE",
        "Only active, paused, or past-due monthly gifts can update payment method."
      );
    }
    if (!gift.stripeCustomerId || !gift.stripeSubscriptionId) {
      throw new HttpError(
        409,
        "RECURRING_NOT_LINKED",
        "Provider mandate is not yet linked."
      );
    }
    const origin = process.env.NEXT_PUBLIC_APP_URL;
    if (
      !origin ||
      (process.env.NODE_ENV === "production" &&
        !origin.startsWith("https://") &&
        process.env.GITHUB_ACTIONS !== "true")
    ) {
      throw new HttpError(503, "ORIGIN", "Secure billing portal origin is not configured.");
    }
    const session = await createPaymentMethodPortalSession(
      gift.stripeCustomerId,
      gift.stripeSubscriptionId,
      origin + "/payment-result?result=payment-method-updated"
    );
    if (!session.url || new URL(session.url).origin !== "https://billing.stripe.com") {
      throw new HttpError(503, "PORTAL_UNAVAILABLE", "Payment method portal unavailable.");
    }
    await db.auditEvent.create({
      data: {
        actorId: user.id,
        action: "giving.recurring.payment_method_portal",
        entity: "RecurringGift",
        entityId: gift.id,
        detail: JSON.stringify({ organizationId: org.id }),
      },
    });
    return ok({ giftId: gift.id, portalUrl: session.url });
  });
}
