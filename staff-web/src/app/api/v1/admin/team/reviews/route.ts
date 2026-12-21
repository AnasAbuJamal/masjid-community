import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireVerified } from "@/lib/auth";
import { appendIntegrityAudit } from "@/lib/integrity-audit";
import { assertSameOrigin, handled, HttpError, jsonBody, ok } from "@/lib/http";

const reviewSchema = z
  .object({
    grantId: z.string().min(8).max(128),
    decision: z.enum(["approved", "revoked"]),
    reason: z.string().trim().min(10).max(300),
    nextReviewDays: z.number().int().min(1).max(90).optional(),
  })
  .strict();

// F-039: Independent recertification of active scoped RoleGrant records.
// Separation of duties prevents the original grantor or grant holder from
// self-recertifying authority.
export async function GET(req: NextRequest) {
  return handled(async () => {
    await requireVerified(req, ["admin"]);
    const org = await db.organization.findFirst({
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true },
    });
    if (!org) throw new HttpError(503, "NOT_CONFIGURED", "Organization unavailable.");
    const now = new Date();
    const grants = await db.roleGrant.findMany({
      where: {
        membership: { organizationId: org.id },
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: [{ grantedAt: "asc" }],
      take: 250,
      select: {
        id: true,
        capability: true,
        grantedById: true,
        grantedAt: true,
        expiresAt: true,
        membership: {
          select: {
            id: true,
            status: true,
            user: { select: { id: true, firstName: true, lastName: true, role: true, mfaEnabledAt: true } },
          },
        },
        reviews: {
          orderBy: [{ reviewedAt: "desc" }],
          take: 3,
          select: {
            id: true,
            decision: true,
            reason: true,
            nextReviewAt: true,
            reviewedAt: true,
            reviewer: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
    });
    return ok({
      organization: org,
      grants: grants.map((g) => {
        const latest = g.reviews[0] || null;
        const needsReview = !latest || (latest.nextReviewAt !== null && latest.nextReviewAt <= now);
        return { ...g, latestReview: latest, needsReview };
      }),
      policy: "An independent MFA-verified administrator must review scoped staff capabilities. Self-approval and grantor-approval are denied.",
    });
  });
}

export async function POST(req: NextRequest) {
  return handled(async () => {
    assertSameOrigin(req);
    const reviewer = await requireVerified(req, ["admin"]);
    const input = reviewSchema.parse(await jsonBody(req));
    const org = await db.organization.findFirst({
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (!org) throw new HttpError(503, "NOT_CONFIGURED", "Organization unavailable.");

    const result = await db.$transaction(
      async (tx) => {
        const grant = await tx.roleGrant.findFirst({
          where: { id: input.grantId, membership: { organizationId: org.id }, revokedAt: null },
          include: { membership: { select: { userId: true } } },
        });
        if (!grant) throw new HttpError(404, "GRANT_NOT_FOUND", "Active role grant unavailable.");
        if (grant.membership.userId === reviewer.id) {
          throw new HttpError(403, "SELF_REVIEW_DENIED", "You cannot review your own capability grant.");
        }
        if (grant.grantedById === reviewer.id) {
          throw new HttpError(
            403,
            "SEPARATION_OF_DUTIES",
            "A different administrator than the original grantor must review this capability."
          );
        }
        const now = new Date();
        const nextReviewAt =
          input.decision === "approved"
            ? new Date(now.getTime() + (input.nextReviewDays ?? 30) * 86400000)
            : null;
        const review = await tx.roleGrantReview.create({
          data: {
            grantId: grant.id,
            organizationId: org.id,
            reviewerId: reviewer.id,
            decision: input.decision,
            reason: input.reason,
            nextReviewAt,
          },
        });
        if (input.decision === "revoked") {
          await tx.roleGrant.update({
            where: { id: grant.id },
            data: { revokedAt: now },
          });
          await tx.authSession.updateMany({
            where: { userId: grant.membership.userId, revokedAt: null },
            data: { revokedAt: now },
          });
          await tx.refreshToken.updateMany({
            where: { userId: grant.membership.userId, revokedAt: null },
            data: { revokedAt: now, revokedReason: "grant_revoked_review" },
          });
        }
        await tx.auditEvent.create({
          data: {
            actorId: reviewer.id,
            action: "team.capability.review." + input.decision,
            entity: "RoleGrant",
            entityId: grant.id,
            detail: JSON.stringify({ organizationId: org.id, reviewId: review.id, capability: grant.capability }),
          },
        });
        await appendIntegrityAudit(tx, {
          request: req,
          organizationId: org.id,
          actorId: reviewer.id,
          action: "team.capability.review." + input.decision,
          entity: "RoleGrant",
          entityId: grant.id,
          evidence: {
            capability: grant.capability,
            to: input.decision,
            scope: "organization",
            sessionRevoked: input.decision === "revoked",
          },
        });
        return review;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
    );
    return ok({ review: result, sessionRevoked: input.decision === "revoked" }, 201);
  });
}
