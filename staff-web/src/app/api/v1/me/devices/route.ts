import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireMemberContext } from "@/lib/auth";
import { assertSameOrigin, handled, HttpError, jsonBody, ok } from "@/lib/http";

const MAX_ACTIVE_DEVICES = 10;
const registerSchema = z
  .object({
    platform: z.enum(["ios", "android", "web"]),
    token: z.string().trim().min(16).max(512).regex(/^[A-Za-z0-9:_.\-\[\]]+$/),
  })
  .strict();

const revokeSchema = z
  .object({
    deviceId: z.string().min(8).max(128),
  })
  .strict();

const hashToken = (token: string) =>
  createHash("sha256").update("push-device-v1:" + token, "utf8").digest("hex");

// F-042: Organization-scoped push notification device lifecycle.
// Never returns raw push tokens or hashes in list responses.
export async function GET(req: NextRequest) {
  return handled(async () => {
    const { user, org } = await requireMemberContext(req);
    const devices = await db.pushDevice.findMany({
      where: { userId: user.id, organizationId: org.id, revokedAt: null },
      orderBy: [{ lastRegisteredAt: "desc" }],
      take: MAX_ACTIVE_DEVICES,
      select: {
        id: true,
        platform: true,
        tokenSuffix: true,
        enabled: true,
        failureCount: true,
        lastErrorCode: true,
        lastRegisteredAt: true,
      },
    });
    return ok({
      organizationId: org.id,
      maxActiveDevices: MAX_ACTIVE_DEVICES,
      devices,
      note: "Push delivery requires configured provider credentials and approved templates.",
    });
  });
}

export async function POST(req: NextRequest) {
  return handled(async () => {
    assertSameOrigin(req);
    const { user, org } = await requireMemberContext(req);
    const input = registerSchema.parse(await jsonBody(req));
    const tokenHash = hashToken(input.token);
    const tokenSuffix = input.token.slice(-6);
    const now = new Date();
    const device = await db.$transaction(async (tx) => {
      const existing = await tx.pushDevice.findUnique({
        where: {
          organizationId_userId_tokenHash: {
            organizationId: org.id,
            userId: user.id,
            tokenHash,
          },
        },
        select: { id: true, revokedAt: true },
      });
      if (!existing || existing.revokedAt) {
        const activeCount = await tx.pushDevice.count({
          where: { userId: user.id, organizationId: org.id, revokedAt: null },
        });
        if (activeCount >= MAX_ACTIVE_DEVICES) {
          throw new HttpError(
            409,
            "DEVICE_LIMIT_REACHED",
            `Maximum ${MAX_ACTIVE_DEVICES} active devices allowed per mosque.`
          );
        }
      }
      const saved = await tx.pushDevice.upsert({
        where: {
          organizationId_userId_tokenHash: {
            organizationId: org.id,
            userId: user.id,
            tokenHash,
          },
        },
        update: {
          platform: input.platform,
          tokenSuffix,
          enabled: true,
          revokedAt: null,
          failureCount: 0,
          lastErrorCode: null,
          lastRegisteredAt: now,
        },
        create: {
          organizationId: org.id,
          userId: user.id,
          platform: input.platform,
          tokenHash,
          tokenSuffix,
          enabled: true,
          lastRegisteredAt: now,
        },
        select: {
          id: true,
          platform: true,
          tokenSuffix: true,
          enabled: true,
          lastRegisteredAt: true,
        },
      });
      await tx.auditEvent.create({
        data: {
          actorId: user.id,
          action: "device.push.register",
          entity: "PushDevice",
          entityId: saved.id,
          detail: JSON.stringify({ organizationId: org.id, platform: input.platform }),
        },
      });
      return saved;
    });
    return ok({ device }, 201);
  });
}

export async function DELETE(req: NextRequest) {
  return handled(async () => {
    assertSameOrigin(req);
    const { user, org } = await requireMemberContext(req);
    const { deviceId } = revokeSchema.parse(await jsonBody(req));
    const now = new Date();
    const updated = await db.$transaction(async (tx) => {
      const changed = await tx.pushDevice.updateMany({
        where: {
          id: deviceId,
          userId: user.id,
          organizationId: org.id,
          revokedAt: null,
        },
        data: { enabled: false, revokedAt: now },
      });
      if (!changed.count) {
        throw new HttpError(404, "DEVICE_NOT_FOUND", "Push device unavailable.");
      }
      await tx.auditEvent.create({
        data: {
          actorId: user.id,
          action: "device.push.revoke",
          entity: "PushDevice",
          entityId: deviceId,
          detail: JSON.stringify({ organizationId: org.id }),
        },
      });
      return true;
    });
    return ok({ revoked: updated, deviceId });
  });
}
