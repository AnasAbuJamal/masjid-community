import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import {
  currentMfaKeyVersion,
  decryptMfaSecret,
  decryptMfaSecretWithMeta,
  encryptMfaSecret,
  generateMfaSecret,
  generateRecoveryCodes,
  hashRecoveryCode,
  normalizeRecoveryCode,
  verifyMfaCode,
} from "@/lib/mfa";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  actor,
  checkPassword,
  checkLoginThrottle,
  recordFailedLogin,
  clearLoginThrottle,
  checkMfaThrottle,
  recordMfaFailure,
  clearMfaThrottle,
  clearSessionCookie,
  requireActor,
  revokeSession,
  rotateRefreshToken,
  sessionFrom,
  setSessionCookie,
  startSessionWithRefresh,
  tokenHash,
} from "@/lib/auth";
import { requestVerification, sendPasswordReset } from "@/lib/email";
import { assertSameOrigin, handled, HttpError, jsonBody, ok } from "@/lib/http";

const register = z.object({email:z.email().max(254),password:z.string().min(12).max(128),firstName:z.string().trim().min(1).max(100),lastName:z.string().trim().min(1).max(100)});
const login = z.object({email:z.email(),password:z.string().min(1)});
type Context={params:Promise<{action:string}>};
export async function GET(req: NextRequest,{params}:Context) {
  return handled(async()=>{
    const { action }=await params;
    if(action!=="me")throw new HttpError(404,"NOT_FOUND","Unknown action.");
    const user=await actor(req);
    return ok(user ? {id:user.id,firstName:user.firstName,lastName:user.lastName,email:user.email,role:user.role,isVerified:!!user.verifiedAt,mfaRequired:((["admin","finance"].includes(user.role)||user.role==="staff"&&user.mfaEnabled)&&!user.mfaVerified),
 mfaSetupRequired:(["admin","finance"].includes(user.role)||user.role==="staff")&&!user.mfaEnabled,
 mfaEnabled:user.mfaEnabled,mfaVerified:user.mfaVerified}:null);
  });
}
export async function POST(req:NextRequest,{params}:Context) {
 return handled(async()=>{
  assertSameOrigin(req);
  const {action}=await params;
  if(action==="register"){
    const values=register.parse(await jsonBody(req));
    const email=values.email.trim().toLowerCase();
    if(await db.user.findUnique({where:{email}})) throw new HttpError(409,"ALREADY_REGISTERED","This email is already registered.");
    const organization=await db.organization.findFirst();
    if(!organization)throw new HttpError(503,"NOT_CONFIGURED","Community registration is not configured.");
    const user=await db.user.create({data:{email,firstName:values.firstName,lastName:values.lastName,
      passwordHash:await bcrypt.hash(values.password,12),role:"member",
      memberships:{create:{organizationId:organization.id}}}});
    const verificationSent=await requestVerification(user).catch(()=>false);
    return ok({registered:true,verificationSent,message:verificationSent?"Check your email to verify your account.":"Account created; email delivery is not yet configured. Contact the organization."},201);
  }
  if(action==="login"){
    const values=login.parse(await jsonBody(req));
    const normalized=values.email.trim().toLowerCase();
    await checkLoginThrottle(normalized);
    let user;
    try { user=await checkPassword(normalized,values.password); }
    catch(error) { await recordFailedLogin(normalized); throw error; }
    await clearLoginThrottle(normalized);
    const issued=await startSessionWithRefresh(user.id);
    const response=NextResponse.json({data:{token:issued.token,refreshToken:issued.refreshToken,refreshExpiresAt:issued.refreshExpiresAt.toISOString(),user:{id:user.id,email:user.email,firstName:user.firstName,lastName:user.lastName,role:user.role,isVerified:!!user.verifiedAt,mfaRequired:["admin","finance"].includes(user.role)||user.role==="staff"&&!!user.mfaEnabledAt,
 mfaSetupRequired:(["admin","finance"].includes(user.role)||user.role==="staff")&&!user.mfaEnabledAt}}},{headers:{"Cache-Control":"no-store"}});
    setSessionCookie(response,issued.token);
    return response;
  }
  if(action==="refresh"){
    const {refreshToken}=z.object({refreshToken:z.string().min(30).max(200)}).strict().parse(await jsonBody(req));
    const rotated=await rotateRefreshToken(refreshToken);
    const response=NextResponse.json({data:{token:rotated.token,refreshToken:rotated.refreshToken,refreshExpiresAt:rotated.refreshExpiresAt.toISOString(),user:{id:rotated.user.id,email:rotated.user.email,firstName:rotated.user.firstName,lastName:rotated.user.lastName,role:rotated.user.role,isVerified:!!rotated.user.verifiedAt,mfaRequired:(["admin","finance"].includes(rotated.user.role)||rotated.user.role==="staff"&&!!rotated.user.mfaEnabledAt)&&!rotated.mfaVerified,mfaSetupRequired:(["admin","finance"].includes(rotated.user.role)||rotated.user.role==="staff")&&!rotated.user.mfaEnabledAt,mfaEnabled:!!rotated.user.mfaEnabledAt,mfaVerified:rotated.mfaVerified}}},{headers:{"Cache-Control":"no-store"}});
    setSessionCookie(response,rotated.token);
    return response;
  }
  if(action==="mfa-setup"){
    const current=await requireActor(req);
    if(!current.verifiedAt)throw new HttpError(403,"VERIFY_EMAIL","Verify your email first.");
    if(current.mfaEnabled)throw new HttpError(409,"MFA_ALREADY_ENABLED","MFA is already enabled.");
    const {password}=z.object({password:z.string().min(1)}).parse(await jsonBody(req));
    await checkLoginThrottle(current.email);
    try { await checkPassword(current.email,password); }
    catch(e){await recordFailedLogin(current.email);throw e;}
    await clearLoginThrottle(current.email);
    const secret=generateMfaSecret();
    await db.user.update({where:{id:current.id},data:{mfaPendingSecretEncrypted:encryptMfaSecret(secret),mfaKeyVersion:currentMfaKeyVersion()}});
    const label=encodeURIComponent("Masjid Community:"+current.email);
    const uri="otpauth://totp/"+label+"?secret="+secret+"&issuer="+encodeURIComponent("Masjid Community")+"&algorithm=SHA1&digits=6&period=30";
    return ok({secret,otpauthUri:uri,message:"Store this secret in your authenticator app, then confirm a code. The secret will not be shown again."});
  }
  if(action==="mfa-enable"){
    const current=await requireActor(req);
    if(!current.verifiedAt)throw new HttpError(403,"VERIFY_EMAIL","Verify your email first.");
    const {code}=z.object({code:z.string().regex(/^\d{6}$/)}).parse(await jsonBody(req));
    await checkMfaThrottle(current.id);
    const account=await db.user.findUniqueOrThrow({where:{id:current.id}});
    if(account.mfaEnabledAt||!account.mfaPendingSecretEncrypted)throw new HttpError(409,"NO_SETUP","Start MFA enrollment before confirming.");
    const decrypted=decryptMfaSecret(account.mfaPendingSecretEncrypted);
    const step=verifyMfaCode(decrypted,code);
    if(step===null){await recordMfaFailure(current.id);throw new HttpError(422,"INCORRECT_CODE","Authenticator code is incorrect or expired.");}
    const token=sessionFrom(req);
    const recoveryCodes=generateRecoveryCodes(10);
    const batchId=randomUUID();
    const now=new Date();
    await db.$transaction(async tx=>{
      const updated=await tx.user.updateMany({where:{id:current.id,mfaEnabledAt:null,mfaPendingSecretEncrypted:account.mfaPendingSecretEncrypted},
        data:{mfaSecretEncrypted:encryptMfaSecret(decrypted),mfaPendingSecretEncrypted:null,mfaEnabledAt:now,mfaLastCounter:step,mfaKeyVersion:currentMfaKeyVersion()}});
      if(!updated.count)throw new HttpError(409,"SETUP_CHANGED","MFA enrollment has changed. Start again.");
      await tx.mfaRecoveryCode.updateMany({where:{userId:current.id,revokedAt:null,consumedAt:null},data:{revokedAt:now}});
      await tx.mfaRecoveryCode.createMany({data:recoveryCodes.map(raw=>({
        userId:current.id,batchId,codeHash:hashRecoveryCode(current.id,normalizeRecoveryCode(raw)!)
      }))});
      await tx.authSession.updateMany({where:{userId:current.id,tokenHash:tokenHash(token),revokedAt:null},data:{mfaVerifiedAt:now}});
      await tx.auditEvent.create({data:{actorId:current.id,action:"auth.mfa.enable",entity:"User",entityId:current.id}});
    });
    await clearMfaThrottle(current.id);
    return ok({mfaVerified:true,recoveryCodes,message:"MFA is enabled. Save these one-time recovery codes offline; they will not be shown again."});
  }
  if(action==="mfa-verify"){
    const current=await requireActor(req);
    if(!current.verifiedAt)throw new HttpError(403,"VERIFY_EMAIL","Verify your email first.");
    const {code}=z.object({code:z.string().regex(/^\d{6}$/)}).parse(await jsonBody(req));
    await checkMfaThrottle(current.id);
    const account=await db.user.findUniqueOrThrow({where:{id:current.id}});
    if(!account.mfaEnabledAt||!account.mfaSecretEncrypted)throw new HttpError(409,"MFA_NOT_ENABLED","Configure your authenticator first.");
    const meta=decryptMfaSecretWithMeta(account.mfaSecretEncrypted);
    const step=verifyMfaCode(meta.secret,code);
    if(step===null){await recordMfaFailure(current.id);throw new HttpError(401,"INVALID_CODE","Authenticator code is incorrect or expired.");}
    const changed=await db.user.updateMany({where:{id:current.id,mfaLastCounter:{lt:step}},data:{
      mfaLastCounter:step,
      ...(meta.needsRotation?{mfaSecretEncrypted:encryptMfaSecret(meta.secret),mfaKeyVersion:currentMfaKeyVersion()}:{})
    }});
    if(!changed.count)throw new HttpError(409,"CODE_REUSED","Use the next authenticator code.");
    const token=sessionFrom(req);
    const session=await db.authSession.updateMany({where:{userId:current.id,tokenHash:tokenHash(token),revokedAt:null,expiresAt:{gt:new Date()}},data:{mfaVerifiedAt:new Date()}});
    if(!session.count)throw new HttpError(401,"SESSION_EXPIRED","Sign in again.");
    await db.auditEvent.create({data:{actorId:current.id,action:"auth.mfa.verify",entity:"AuthSession",entityId:current.id}});
    await clearMfaThrottle(current.id);
    return ok({mfaVerified:true,keyRotated:meta.needsRotation});
  }
  if(action==="mfa-recovery-codes"){
    const current=await requireActor(req);
    if(!current.verifiedAt)throw new HttpError(403,"VERIFY_EMAIL","Verify your email first.");
    const {password,code}=z.object({password:z.string().min(1),code:z.string().regex(/^\d{6}$/)}).strict().parse(await jsonBody(req));
    await checkLoginThrottle(current.email);
    await checkMfaThrottle(current.id);
    try { await checkPassword(current.email,password); }
    catch(e){await recordFailedLogin(current.email);throw e;}
    const account=await db.user.findUniqueOrThrow({where:{id:current.id}});
    if(!account.mfaEnabledAt||!account.mfaSecretEncrypted)throw new HttpError(409,"MFA_NOT_ENABLED","Configure your authenticator first.");
    const step=verifyMfaCode(decryptMfaSecret(account.mfaSecretEncrypted),code);
    if(step===null){await recordMfaFailure(current.id);throw new HttpError(401,"INVALID_CODE","Authenticator code is incorrect or expired.");}
    const recoveryCodes=generateRecoveryCodes(10);
    const batchId=randomUUID();
    const now=new Date();
    await db.$transaction(async tx=>{
      const changed=await tx.user.updateMany({where:{id:current.id,mfaLastCounter:{lt:step}},data:{mfaLastCounter:step}});
      if(!changed.count)throw new HttpError(409,"CODE_REUSED","Use the next authenticator code.");
      await tx.mfaRecoveryCode.updateMany({where:{userId:current.id,consumedAt:null,revokedAt:null},data:{revokedAt:now}});
      await tx.mfaRecoveryCode.createMany({data:recoveryCodes.map(raw=>({
        userId:current.id,batchId,codeHash:hashRecoveryCode(current.id,normalizeRecoveryCode(raw)!)
      }))});
      await tx.auditEvent.create({data:{actorId:current.id,action:"auth.mfa.recovery_codes.rotated",entity:"User",entityId:current.id}});
    });
    await clearLoginThrottle(current.email);
    await clearMfaThrottle(current.id);
    return ok({recoveryCodes,message:"New one-time recovery codes generated. Previous unused codes are now revoked."});
  }
  if(action==="mfa-recover"){
    const parsed=z.object({
      email:z.email().max(254),
      password:z.string().min(1),
      recoveryCode:z.string().min(8).max(40),
      resetAuthenticator:z.boolean().optional(),
    }).strict().parse(await jsonBody(req));
    const normalizedEmail=parsed.email.trim().toLowerCase();
    await checkLoginThrottle(normalizedEmail);
    let user;
    try { user=await checkPassword(normalizedEmail,parsed.password); }
    catch(e){await recordFailedLogin(normalizedEmail);throw e;}
    await checkMfaThrottle(user.id);
    if(!user.mfaEnabledAt)throw new HttpError(409,"MFA_NOT_ENABLED","Authenticator is not enabled for this account.");
    const normalizedCode=normalizeRecoveryCode(parsed.recoveryCode);
    if(!normalizedCode){await recordMfaFailure(user.id);throw new HttpError(401,"INVALID_RECOVERY_CODE","Recovery code is invalid.");}
    const now=new Date();
    const codeHash=hashRecoveryCode(user.id,normalizedCode);
    const resetAuth=parsed.resetAuthenticator===true;
    const outcome=await db.$transaction(async tx=>{
      const consumed=await tx.mfaRecoveryCode.updateMany({
        where:{userId:user.id,codeHash,consumedAt:null,revokedAt:null},
        data:{consumedAt:now}
      });
      if(!consumed.count)return null;
      if(resetAuth){
        await tx.user.update({where:{id:user.id},data:{
          mfaSecretEncrypted:null,mfaPendingSecretEncrypted:null,mfaEnabledAt:null,mfaLastCounter:0
        }});
        await tx.mfaRecoveryCode.updateMany({where:{userId:user.id,consumedAt:null,revokedAt:null},data:{revokedAt:now}});
        await tx.authSession.updateMany({where:{userId:user.id,revokedAt:null},data:{revokedAt:now}});
        await tx.refreshToken.updateMany({where:{userId:user.id,revokedAt:null},data:{revokedAt:now,revokedReason:"mfa_reset"}});
      }
      const remaining=await tx.mfaRecoveryCode.count({where:{userId:user.id,consumedAt:null,revokedAt:null}});
      await tx.auditEvent.create({data:{actorId:user.id,action:resetAuth?"auth.mfa.recover_reset":"auth.mfa.recover",entity:"User",entityId:user.id}});
      return {remaining};
    });
    if(!outcome){await recordMfaFailure(user.id);throw new HttpError(401,"INVALID_RECOVERY_CODE","Recovery code is invalid or already used.");}
    await clearLoginThrottle(normalizedEmail);
    await clearMfaThrottle(user.id);
    const issued=await startSessionWithRefresh(user.id,{mfaVerifiedAt:resetAuth?null:now});
    const response=NextResponse.json({data:{
      token:issued.token,
      refreshToken:issued.refreshToken,
      refreshExpiresAt:issued.refreshExpiresAt.toISOString(),
      mfaVerified:!resetAuth,
      mfaReset:resetAuth,
      remainingRecoveryCodes:outcome.remaining,
      user:{id:user.id,email:user.email,firstName:user.firstName,lastName:user.lastName,role:user.role,isVerified:!!user.verifiedAt,
        mfaRequired:resetAuth?(["admin","finance","staff"].includes(user.role)):false,
        mfaSetupRequired:resetAuth&&["admin","finance","staff"].includes(user.role),
        mfaEnabled:!resetAuth,mfaVerified:!resetAuth}
    }},{headers:{"Cache-Control":"no-store"}});
    setSessionCookie(response,issued.token);
    return response;
  }
  if(action==="logout"){
    const token=sessionFrom(req);
    if(token)await revokeSession(token);
    const response=NextResponse.json({data:{signedOut:true}});
    clearSessionCookie(response);return response;
  }
  if(action==="verify"){
    const {token}=z.object({token:z.string().regex(/^[a-f0-9]{64}$/i)}).parse(await jsonBody(req));
    const saved=await db.emailToken.findUnique({where:{tokenHash:tokenHash(token)}});
    if(!saved||saved.consumedAt||saved.expiresAt<=new Date())throw new HttpError(400,"EXPIRED","Link is invalid or expired.");
    await db.$transaction([
      db.user.update({where:{id:saved.userId},data:{verifiedAt:new Date()}}),
      db.emailToken.updateMany({where:{userId:saved.userId,consumedAt:null},data:{consumedAt:new Date()}})
    ]);
    return ok({verified:true});
  }
  if(action==="resend-verification"){
    const user=await requireActor(req);
    if(user.verifiedAt)return ok({verificationSent:false,alreadyVerified:true});
    const last=await db.emailToken.findFirst({where:{userId:user.id,expiresAt:{gt:new Date()}},orderBy:{id:"desc"}});
    if(last)throw new HttpError(429,"PLEASE_WAIT","Use your recent email or try again later.");
    const verificationSent=await requestVerification(user).catch(()=>false);
    return ok({verificationSent});
  }
  if(action==="request-password-reset"){
    const {email}=z.object({email:z.email().max(254)}).parse(await jsonBody(req));
    const target=await db.user.findUnique({where:{email:email.trim().toLowerCase()}});
    if(target&&target.status==="active"){
      const recent=await db.passwordResetToken.findFirst({where:{userId:target.id,createdAt:{gt:new Date(Date.now()-5*60_000)}}});
      if(!recent)await sendPasswordReset(target);
    }
    return ok({message:"If an account exists, a reset link will be sent if email delivery is available."});
  }
  if(action==="reset-password"){
    const {token,password}=z.object({token:z.string().regex(/^[a-f0-9]{64}$/i),password:z.string().min(12).max(128)}).parse(await jsonBody(req));
    const challenge=await db.passwordResetToken.findUnique({where:{tokenHash:tokenHash(token)}});
    if(!challenge||challenge.consumedAt||challenge.expiresAt<=new Date())
      throw new HttpError(400,"RESET_INVALID","This reset link is invalid or expired.");
    const now=new Date();
    const updated=await db.passwordResetToken.updateMany({where:{id:challenge.id,consumedAt:null,expiresAt:{gt:now}},data:{consumedAt:now}});
    if(!updated.count)throw new HttpError(409,"RESET_USED","This reset link has already been used.");
    await db.$transaction([
      db.user.update({where:{id:challenge.userId},data:{passwordHash:await bcrypt.hash(password,12)}}),
      db.authSession.updateMany({where:{userId:challenge.userId,revokedAt:null},data:{revokedAt:now}}),
      db.refreshToken.updateMany({where:{userId:challenge.userId,revokedAt:null},data:{revokedAt:now,revokedReason:"password_reset"}}),
      db.passwordResetToken.updateMany({where:{userId:challenge.userId,consumedAt:null},data:{consumedAt:now}})
    ]);
    return ok({passwordChanged:true,message:"Password updated. Please sign in again."});
  }
  if(action==="logout-all"){
    const user=await requireActor(req);
    const now=new Date();
    await db.$transaction([
      db.authSession.updateMany({where:{userId:user.id,revokedAt:null},data:{revokedAt:now}}),
      db.refreshToken.updateMany({where:{userId:user.id,revokedAt:null},data:{revokedAt:now,revokedReason:"logout_all"}})
    ]);
    const response=NextResponse.json({data:{revoked:true}});
    clearSessionCookie(response);
    return response;
  }
  throw new HttpError(404,"NOT_FOUND","Unknown action.");
 });
}

