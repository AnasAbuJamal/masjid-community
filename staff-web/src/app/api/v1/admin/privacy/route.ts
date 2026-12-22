import {NextRequest} from "next/server";
import {z} from "zod";
import {db} from "@/lib/db";
import {requireVerified} from "@/lib/auth";
import {appendIntegrityAudit} from "@/lib/integrity-audit";
import {assertSameOrigin,handled,HttpError,jsonBody,ok} from "@/lib/http";
const retentionCategories=["none","financial_statutory","school_safeguarding","audit_integrity","legal_dispute"] as const;
export async function GET(req:NextRequest){
 return handled(async()=>{
  await requireVerified(req,["admin"]);
  const org=await db.organization.findFirst({orderBy:{createdAt:"asc"},select:{id:true}});
  if(!org)throw new HttpError(503,"NOT_CONFIGURED","Organization unavailable.");
  const requests=await db.deletionRequest.findMany({where:{organizationId:org.id},take:100,orderBy:{createdAt:"desc"},
   select:{id:true,status:true,reason:true,legalHoldActive:true,retentionCategory:true,reviewDecisionNote:true,createdAt:true,reviewedAt:true,user:{select:{firstName:true,lastName:true,email:true}}}});
  return ok({requests,disclaimer:"Marking a request under review does not delete data. Data removal must follow legal, school and financial retention review."});
 });
}
export async function PATCH(req:NextRequest){
 return handled(async()=>{
  assertSameOrigin(req);
  const admin=await requireVerified(req,["admin"]);
  const input=z.object({
   id:z.string().min(8),
   status:z.enum(["in_review","rejected"]),
   legalHoldActive:z.boolean().optional(),
   retentionCategory:z.enum(retentionCategories).optional(),
   reviewDecisionNote:z.string().trim().max(300).optional()
  }).parse(await jsonBody(req));
  const org=await db.organization.findFirst({orderBy:{createdAt:"asc"},select:{id:true}});
  if(!org)throw new HttpError(503,"NOT_CONFIGURED","Organization unavailable.");
  const changed=await db.$transaction(async tx=>{
   const updated=await tx.deletionRequest.updateMany({where:{
    id:input.id,organizationId:org.id,status:"pending"
   },data:{
    status:input.status,
    ...(input.legalHoldActive!==undefined?{legalHoldActive:input.legalHoldActive}:{}),
    ...(input.retentionCategory!==undefined?{retentionCategory:input.retentionCategory}:{}),
    ...(input.reviewDecisionNote!==undefined?{reviewDecisionNote:input.reviewDecisionNote}:{}),
    reviewedById:admin.id,reviewedAt:new Date()
   }});
   if(!updated.count)throw new HttpError(409,"NOT_PENDING","Request not pending in this organization.");
   await tx.auditEvent.create({data:{
    actorId:admin.id,action:"privacy.deletion."+input.status,entity:"DeletionRequest",
    entityId:input.id,detail:JSON.stringify({organizationId:org.id,legalHoldActive:input.legalHoldActive??false,retentionCategory:input.retentionCategory??null})
   }});
   await appendIntegrityAudit(tx,{request:req,organizationId:org.id,actorId:admin.id,
    action:"privacy.deletion."+input.status,entity:"DeletionRequest",entityId:input.id,
    evidence:{from:"pending",to:input.status,scope:"organization"}});
   return true;
  });
  if(!changed)throw new HttpError(409,"NOT_PENDING","Request not pending.");
  return ok({id:input.id,status:input.status,legalHoldActive:input.legalHoldActive??false,retentionCategory:input.retentionCategory??null});
 });
}

