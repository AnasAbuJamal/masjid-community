import React,{useState} from "react";
import {Linking,Text} from "react-native";
import {router} from "expo-router";
import {Action,Card,Feedback,Head,Shell} from "../../src/ui";
import {useResource} from "../../src/useResource";
import {apiPost} from "../../src/api";
import {S,T} from "../../src/theme";
import {useLanguage} from "../../src/i18n";
type Invoice={id:string;description:string;amountMinor:number;currency:string;status:string;dueAt:string;student:{firstName:string;lastName:string};receipt:{id:string;receiptNumber:string}|null};
const statusKey=(status:string)=>
 status==="pending"?"school.invStatus.pending":
 status==="paid"?"school.invStatus.paid":
 status==="refunded"?"school.invStatus.refunded":
 status==="void"?"school.invStatus.void":"school.invStatus.unknown";
export default function FamilyInvoices(){
 const {t,isRTL,language}=useLanguage();
 const align=isRTL?"right":"left";
 const textStyle={textAlign:align} as const;
 const locale=language==="ar"?"ar-EG-u-ca-gregory":"en-US";
 const data=useResource<{invoices:Invoice[]}>("invoices");
 const [busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
 async function pay(invoiceId:string){
  setBusy(invoiceId);setError("");setNotice("");
  try{
   const result=await apiPost<{checkoutUrl:string|null;status:string}>("invoices/checkout",{invoiceId});
   if(!result.checkoutUrl||!result.checkoutUrl.startsWith("https://checkout.stripe.com/"))throw new Error(t("school.invUnavailable"));
   setNotice(t("school.invOpened"));
   await Linking.openURL(result.checkoutUrl);
  }catch(e){setError(e instanceof Error?e.message:t("school.invFailed"));}
  finally{setBusy("");}
 }
 return <Shell><Action label={t("school.back")} secondary icon="arrow-left" onPress={()=>router.back()}/>
 <Head eyebrow={t("school.invEyebrow")} title={t("school.invTitle")} subtitle={t("school.invSubtitle")}/>
 <Feedback loading={data.loading} error={data.error} empty={!data.data?.invoices.length} refresh={data.refresh}/>
 {data.data?.invoices.map(row=>{
  const dueDate=new Date(row.dueAt);
  const dueLabel=Number.isNaN(dueDate.getTime())?"—":new Intl.DateTimeFormat(locale,{dateStyle:"medium"}).format(dueDate);
  const amountLabel=new Intl.NumberFormat(language==="ar"?"ar-EG":"en-US",{style:"currency",currency:row.currency.toUpperCase()}).format(row.amountMinor/100);
  return <Card key={row.id} style={{gap:10}}>
  <Text style={[S.headline,textStyle]}>{row.description}</Text>
  <Text style={[S.muted,textStyle]}>{row.student.firstName} {row.student.lastName} · {t("school.invDue")} {dueLabel}</Text>
  <Text style={[S.value,textStyle]}>{amountLabel}</Text>
  <Text style={[{color:row.status==="paid"?T.success:T.muted,fontWeight:"800"},textStyle]}>{t(statusKey(row.status))}</Text>
  {row.status==="pending"?<Action label={t("school.invPay")} loading={busy===row.id} onPress={()=>void pay(row.id)}/>:null}
  {row.receipt?<Action label={t("school.invReceipt")+" "+row.receipt.receiptNumber} secondary onPress={()=>router.push({pathname:"/receipt/[id]",params:{id:row.receipt!.id}})}/>:null}
 </Card>;})}
 {error?<Text accessibilityRole="alert" style={{color:T.danger,...textStyle}}>{error}</Text>:null}
 {notice?<Text accessibilityLiveRegion="polite" style={{color:T.success,...textStyle}}>{notice}</Text>:null}
 </Shell>;
}
