import {NextRequest} from "next/server";
import {z} from "zod";
import {db} from "@/lib/db";
import {requireVerified} from "@/lib/auth";
import {assertSameOrigin,handled,HttpError,jsonBody,ok} from "@/lib/http";
import {cancelRecurringSubscription,expireRecurringCheckoutSession} from "@/lib/recurring-provider";
export async function POST(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 return handled(async()=>{
  assertSameOrigin(req);const user=await requireVerified(req);
  const input=z.object({confirm:z.literal(true),expirePendingCheckout:z.boolean().optional()}).strict().parse(await jsonBody(req));
  const {id}=await params;
  const org=await db.organization.findFirstOrThrow({orderBy:[{createdAt:"asc"},{id:"asc"}],select:{id:true}});
  const gift=await db.recurringGift.findFirst({where:{id,donorId:user.id,campaign:{organizationId:org.id}}});
  if(!gift)throw new HttpError(404,"NOT_FOUND","Monthly gift unavailable.");
  if(gift.status==="cancelled")return ok({giftId:gift.id,status:"cancelled",cancelled:true,pending:false});
  if(!gift.stripeSubscriptionId){
   if(input.expirePendingCheckout===true&&gift.status==="pending"&&gift.stripeSessionId){
    try{
     const session=await expireRecurringCheckoutSession(gift.stripeSessionId);
     if(session.subscription||session.status!=="expired")
      throw new HttpError(409,"RECURRING_CHECKOUT_ACTIVE","Checkout may already be completing. Refresh before retrying.");
     await db.$transaction(async tx=>{
      const updated=await tx.recurringGift.updateMany({
       where:{id:gift.id,status:"pending",stripeSubscriptionId:null},
       data:{status:"cancelled",cancelRequestedAt:gift.cancelRequestedAt||new Date(),checkoutUrl:null}
      });
      if(!updated.count)throw new HttpError(409,"RECURRING_STATE_CHANGED","Monthly gift changed concurrently. Refresh and review.");
      await tx.auditEvent.create({data:{actorId:user.id,action:"giving.recurring.pending_checkout_expired",entity:"RecurringGift",entityId:gift.id,
       detail:JSON.stringify({organizationId:org.id})}});
     });
     return ok({giftId:gift.id,status:"cancelled",cancelled:true,pending:false});
    }catch(error){
     if(error instanceof HttpError)throw error;
     return ok({giftId:gift.id,status:gift.status,cancelled:false,pending:true},202);
    }
   }
   throw new HttpError(409,"RECURRING_NOT_LINKED","Provider mandate is not yet linked. Review again after checkout verification.");
  }
  await db.$transaction(async tx=>{
   await tx.recurringGift.update({where:{id:gift.id},data:{cancelRequestedAt:gift.cancelRequestedAt||new Date()}});
   await tx.auditEvent.create({data:{actorId:user.id,action:"giving.recurring.cancel_request",entity:"RecurringGift",entityId:gift.id,
    detail:JSON.stringify({organizationId:org.id})}});
  });
  try{
   const response=await cancelRecurringSubscription(gift.stripeSubscriptionId);
   if(response.id!==gift.stripeSubscriptionId||response.status!=="canceled")throw Error("Cancellation unverified");
   await db.$transaction(async tx=>{
    await tx.recurringGift.update({where:{id:gift.id},data:{status:"cancelled"}});
    await tx.auditEvent.create({data:{actorId:user.id,action:"giving.recurring.cancel_confirmed",entity:"RecurringGift",entityId:gift.id,
     detail:JSON.stringify({organizationId:org.id,source:"provider_response"})}});
   });
   return ok({giftId:gift.id,status:"cancelled",cancelled:true,pending:false});
  }catch{return ok({giftId:gift.id,status:gift.status,cancelled:false,pending:true},202);}
 });
}

