import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { UserRole, RoleCapability } from "@prisma/client";
import { db } from "./db";
import { HttpError } from "./http";

const SESSION = "masjid_session";
const DAYS = 7;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");

export type Actor = { id: string; role: UserRole; email: string; verifiedAt: Date | null; firstName: string; lastName: string; mfaEnabled: boolean; mfaVerified: boolean };
export async function actor(req: NextRequest): Promise<Actor | null> {
  const bearer = req.headers.get("authorization");
  const token = bearer?.startsWith("Bearer ") ? bearer.slice(7) : req.cookies.get(SESSION)?.value;
  if (!token || token.length < 30 || token.length > 200) return null;
  const session = await db.authSession.findUnique({
    where: { tokenHash: hash(token) },
    include: { user: { select: { id: true, role: true, email: true, verifiedAt: true, firstName: true, lastName: true, status: true, mfaEnabledAt: true } } },
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== "active") return null;
  const { status: _status, mfaEnabledAt, ...identity } = session.user;
  return {...identity,mfaEnabled:!!mfaEnabledAt,mfaVerified:!!mfaEnabledAt&&!!session.mfaVerifiedAt};
}
export async function requireActor(req: NextRequest, roles?: UserRole[]): Promise<Actor> {
  const user = await actor(req);
  if (!user) throw new HttpError(401, "UNAUTHENTICATED", "Please sign in.");
  if (roles && !roles.includes(user.role)) throw new HttpError(403, "FORBIDDEN", "You cannot perform this action.");
  return user;
}
// The legacy API surface is still the original single-mosque pilot. It MUST
// reject sessions that explicitly selected another mosque, rather than use
// global roles or accidentally read/write the first organization.
export async function requireVerified(req: NextRequest, roles?: UserRole[], context:"pilot"|"selected"="pilot") {
  const user = await requireActor(req, roles);
  if (!user.verifiedAt) throw new HttpError(403, "EMAIL_NOT_VERIFIED", "Verify your email first.");
  // Once a staff identity has enrolled MFA (including invitation acceptance),
  // every new staff session must complete MFA before any delegated API read/write.
  // Existing legacy staff without enrollment remain supported until governance
  // review; all newly invited staff are required to enroll before elevation.
  if ((["admin","finance"].includes(user.role)||(user.role==="staff"&&user.mfaEnabled)) && !user.mfaVerified)
    throw new HttpError(403, "MFA_REQUIRED", "Complete multi-factor authentication before continuing.");
  const home=await db.organization.findFirst({orderBy:[{createdAt:"asc"},{id:"asc"}],
   select:{id:true}});
  if(!home)throw new HttpError(503,"NOT_CONFIGURED","Community organization is unavailable.");
  const session=await db.authSession.findUnique({where:{tokenHash:hash(sessionFrom(req))},
   select:{userId:true,selectedOrganizationId:true,revokedAt:true,expiresAt:true}});
  if(!session||session.userId!==user.id||session.revokedAt||session.expiresAt<=new Date())
   throw new HttpError(401,"UNAUTHENTICATED","Please sign in.");
  const orgId=session.selectedOrganizationId||home.id;
  if(context==="pilot"&&orgId!==home.id)
   throw new HttpError(409,"TENANT_CONTEXT_UNSUPPORTED",
    "This feature is not yet available for your selected mosque. Switch back to the primary mosque or use the supported private inbox and preferences.");
  // Account-global privileged roles must NEVER authorize a second mosque.
  // Later per-membership role policy will replace this temporary safeguard.
  if(orgId!==home.id&&user.role!=="member")
   throw new HttpError(403,"TENANT_ROLE_ISOLATION",
    "Privileged roles cannot switch mosque context until per-mosque roles are implemented.");
  const member=await db.organizationMembership.findUnique({where:{
   organizationId_userId:{organizationId:orgId,userId:user.id}
  },select:{status:true}});
  if(!member||member.status!=="active")throw new HttpError(403,"MEMBERSHIP_REQUIRED",
   "Your selected mosque membership is not active.");
  return user;
}

/** Verified private context for the few migrated member-only endpoints.
 * The selected ID is stored in the authenticated server-side session, NOT
 * obtained from a header, query, body, or a stale client-side role claim. */
export async function requireMemberContext(req:NextRequest){
 const user=await requireVerified(req,undefined,"selected");
 const home=await db.organization.findFirst({orderBy:[{createdAt:"asc"},{id:"asc"}],
  select:{id:true}});
 if(!home)throw new HttpError(503,"NOT_CONFIGURED","Community organization is unavailable.");
 const session=await db.authSession.findUnique({where:{tokenHash:hash(sessionFrom(req))},
  select:{userId:true,selectedOrganizationId:true,revokedAt:true,expiresAt:true}});
 if(!session||session.userId!==user.id||session.revokedAt||session.expiresAt<=new Date())
  throw new HttpError(401,"UNAUTHENTICATED","Please sign in.");
 const orgId=session.selectedOrganizationId||home.id;
 if(orgId!==home.id&&user.role!=="member")throw new HttpError(403,
  "TENANT_ROLE_ISOLATION","This role cannot access another mosque.");
 const membership=await db.organizationMembership.findUnique({where:{
  organizationId_userId:{organizationId:orgId,userId:user.id}
 },select:{status:true}});
 if(membership?.status!=="active")throw new HttpError(403,"MEMBERSHIP_REQUIRED",
  "Selected mosque membership is no longer active.");
 const org=await db.organization.findUnique({where:{id:orgId},
  select:{id:true,name:true,timeZone:true,slug:true}});
 if(!org)throw new HttpError(403,"MEMBERSHIP_REQUIRED","Selected mosque unavailable.");
 return {user,org,homeId:home.id};
}

export async function startSession(userId: string, options?: { mfaVerifiedAt?: Date | null; selectedOrganizationId?: string | null }): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.authSession.create({
    data: {
      userId,
      tokenHash: hash(token),
      expiresAt: new Date(Date.now() + DAYS * 86400000),
      ...(options?.mfaVerifiedAt ? { mfaVerifiedAt: options.mfaVerifiedAt } : {}),
      ...(options?.selectedOrganizationId ? { selectedOrganizationId: options.selectedOrganizationId } : {}),
    },
  });
  return token;
}
const REFRESH_DAYS = 30;
export async function startSessionWithRefresh(
  userId: string,
  options?: { mfaVerifiedAt?: Date | null; selectedOrganizationId?: string | null }
): Promise<{ token: string; refreshToken: string; refreshExpiresAt: Date; sessionId: string }> {
  const token = randomBytes(32).toString("base64url");
  const refreshToken = randomBytes(36).toString("base64url");
  const refreshExpiresAt = new Date(Date.now() + REFRESH_DAYS * 86400000);
  const familyId = randomBytes(16).toString("base64url");
  const session = await db.$transaction(async (tx) => {
    const created = await tx.authSession.create({
      data: {
        userId,
        tokenHash: hash(token),
        expiresAt: new Date(Date.now() + DAYS * 86400000),
        ...(options?.mfaVerifiedAt ? { mfaVerifiedAt: options.mfaVerifiedAt } : {}),
        ...(options?.selectedOrganizationId ? { selectedOrganizationId: options.selectedOrganizationId } : {}),
      },
      select: { id: true },
    });
    await tx.refreshToken.create({
      data: {
        userId,
        sessionId: created.id,
        familyId,
        tokenHash: hash(refreshToken),
        expiresAt: refreshExpiresAt,
      },
    });
    return created;
  });
  return { token, refreshToken, refreshExpiresAt, sessionId: session.id };
}
export async function rotateRefreshToken(rawToken: string) {
  const now = new Date();
  const outcome = await db.$transaction(async (tx) => {
    const existing = await tx.refreshToken.findUnique({
      where: { tokenHash: hash(rawToken) },
      include: {
        session: { select: { id: true, mfaVerifiedAt: true, selectedOrganizationId: true, revokedAt: true } },
        user: { select: { id: true, email: true, firstName: true, lastName: true, role: true, status: true, verifiedAt: true, mfaEnabledAt: true } },
      },
    });
    if (!existing || existing.user.status !== "active") {
      return { ok: false as const, code: "REFRESH_INVALID" as const, message: "Refresh token is invalid." };
    }
    if (existing.consumedAt || existing.revokedAt) {
      // Reuse of a consumed or revoked refresh token revokes the entire token family.
      await tx.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: now, revokedReason: "reuse_detected" },
      });
      await tx.authSession.updateMany({
        where: {
          id: {
            in: (
              await tx.refreshToken.findMany({
                where: { familyId: existing.familyId },
                select: { sessionId: true },
              })
            ).map((r) => r.sessionId),
          },
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
      await tx.auditEvent.create({
        data: {
          actorId: existing.userId,
          action: "auth.refresh.reuse_detected",
          entity: "RefreshToken",
          entityId: existing.familyId,
        },
      });
      return { ok: false as const, code: "REFRESH_REUSE_DETECTED" as const, message: "Session revoked due to token reuse. Please sign in again." };
    }
    if (existing.expiresAt <= now || existing.session.revokedAt) {
      return { ok: false as const, code: "REFRESH_EXPIRED" as const, message: "Refresh token has expired. Please sign in again." };
    }
    const nextToken = randomBytes(32).toString("base64url");
    const nextRefresh = randomBytes(36).toString("base64url");
    const refreshExpiresAt = new Date(now.getTime() + REFRESH_DAYS * 86400000);
    const consumed = await tx.refreshToken.updateMany({
      where: { id: existing.id, consumedAt: null, revokedAt: null },
      data: { consumedAt: now },
    });
    if (!consumed.count) {
      return { ok: false as const, code: "REFRESH_REUSE_DETECTED" as const, message: "Session revoked due to concurrent token reuse." };
    }
    await tx.authSession.updateMany({
      where: { id: existing.sessionId, revokedAt: null },
      data: { revokedAt: now },
    });
    const newSession = await tx.authSession.create({
      data: {
        userId: existing.userId,
        tokenHash: hash(nextToken),
        expiresAt: new Date(now.getTime() + DAYS * 86400000),
        mfaVerifiedAt: existing.session.mfaVerifiedAt,
        selectedOrganizationId: existing.session.selectedOrganizationId,
      },
      select: { id: true },
    });
    const nextRow = await tx.refreshToken.create({
      data: {
        userId: existing.userId,
        sessionId: newSession.id,
        familyId: existing.familyId,
        parentId: existing.id,
        tokenHash: hash(nextRefresh),
        expiresAt: refreshExpiresAt,
      },
      select: { id: true },
    });
    await tx.refreshToken.update({
      where: { id: existing.id },
      data: { replacedById: nextRow.id },
    });
    return {
      ok: true as const,
      token: nextToken,
      refreshToken: nextRefresh,
      refreshExpiresAt,
      user: existing.user,
      mfaVerified: !!existing.user.mfaEnabledAt && !!existing.session.mfaVerifiedAt,
    };
  }, { isolationLevel: "Serializable" });
  if (!outcome.ok) {
    throw new HttpError(401, outcome.code, outcome.message);
  }
  return outcome;
}
export function setSessionCookie(response: NextResponse, token: string) {
  response.cookies.set(SESSION, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: DAYS * 86400,
  });
}
export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(SESSION, "", { httpOnly:true, secure:process.env.NODE_ENV === "production", sameSite:"strict",path:"/",maxAge:0 });
}
export async function revokeSession(token: string) {
  const now = new Date();
  const hashed = hash(token);
  const existing = await db.authSession.findUnique({ where: { tokenHash: hashed }, select: { id: true } });
  await db.authSession.updateMany({ where:{tokenHash:hashed},data:{revokedAt:now} });
  if (existing) {
    await db.refreshToken.updateMany({ where: { sessionId: existing.id, revokedAt: null }, data: { revokedAt: now, revokedReason: "logout" } });
  }
}
export async function checkPassword(email: string, password: string) {
  const user = await db.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user || user.status !== "active" || !(await bcrypt.compare(password, user.passwordHash)))
    throw new HttpError(401, "INVALID_CREDENTIALS", "Incorrect email or password.");
  return user;
}
export function sessionFrom(req: NextRequest) {
  const bearer = req.headers.get("authorization");
  return bearer?.startsWith("Bearer ") ? bearer.slice(7) : req.cookies.get(SESSION)?.value || "";
}
export async function audit(actorId: string, action: string, entity: string, entityId: string) {
  await db.auditEvent.create({ data: {actorId,action,entity,entityId} });
}
export const tokenHash = hash;

export async function checkLoginThrottle(email: string) {
  const keyHash=hash("login:"+email.toLowerCase());
  const row=await db.authThrottle.findUnique({where:{keyHash}});
  if(row?.blockedUntil&&row.blockedUntil>new Date())
    throw new HttpError(429,"LOGIN_THROTTLED","Too many sign-in attempts. Please try again later.");
}
export async function recordFailedLogin(email: string) {
  const keyHash=hash("login:"+email.toLowerCase());
  const row=await db.authThrottle.findUnique({where:{keyHash}});
  const recent=!!row && row.updatedAt>new Date(Date.now()-15*60_000);
  const failures=recent?(row?.failures||0)+1:1;
  await db.authThrottle.upsert({where:{keyHash},
    create:{keyHash,failures,blockedUntil:failures>=6?new Date(Date.now()+15*60_000):null},
    update:{failures,blockedUntil:failures>=6?new Date(Date.now()+15*60_000):null}});
}
export async function clearLoginThrottle(email:string){
  await db.authThrottle.deleteMany({where:{keyHash:hash("login:"+email.toLowerCase())}});
}

export async function requireCapability(req:NextRequest,capability:RoleCapability):Promise<Actor>{
 const user=await requireVerified(req);
 if(user.role==="admin")return user;
 // Delegation is limited to verified staff within their own active organization membership.
 if(user.role!=="staff")throw new HttpError(403,"FORBIDDEN","This operation requires a scoped staff permission.");
 const org=await db.organization.findFirst();
 if(!org)throw new HttpError(503,"NOT_CONFIGURED","Organization unavailable.");
 const granted=await db.roleGrant.findFirst({where:{
  membership:{organizationId:org.id,userId:user.id,status:"active"},
  capability,revokedAt:null,OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}]
 }});
 if(!granted)throw new HttpError(403,"FORBIDDEN","This staff capability has not been granted or has expired.");
 return user;
}

export async function checkMfaThrottle(userId:string){
 const keyHash=hash("mfa:"+userId);
 const row=await db.authThrottle.findUnique({where:{keyHash}});
 if(row?.blockedUntil&&row.blockedUntil>new Date())
  throw new HttpError(429,"MFA_THROTTLED","Authenticator requests are temporarily limited. Try again later.");
}
export async function recordMfaFailure(userId:string){
 const keyHash=hash("mfa:"+userId);
 const now=new Date(),recent=new Date(now.getTime()-15*60_000);
 const row=await db.authThrottle.findUnique({where:{keyHash}});
 const failures=await db.authThrottle.upsert({where:{keyHash},
  create:{keyHash,failures:1},update:{failures:row&&row.updatedAt>recent?{increment:1}:1}});
 if(failures.failures>=6)await db.authThrottle.update({where:{keyHash},data:{blockedUntil:new Date(now.getTime()+15*60_000)}});
}
export async function clearMfaThrottle(userId:string){
 await db.authThrottle.deleteMany({where:{keyHash:hash("mfa:"+userId)}});
}
