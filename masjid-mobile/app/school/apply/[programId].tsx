import React,{useEffect,useState} from "react";
import {Switch,Text,View} from "react-native";
import {router,useLocalSearchParams} from "expo-router";
import {Action,Card,Feedback,Field,Head,Shell} from "../../../src/ui";
import {useSession} from "../../../src/session";
import {apiPost} from "../../../src/api";
import {useResource} from "../../../src/useResource";
import {S,T} from "../../../src/theme";
import {usePilotSurface} from "../../../src/usePilotSurface";
import {MemberScopeNotice} from "../../../src/MemberScopeNotice";
import {useLanguage} from "../../../src/i18n";

type Program={id:string;title:string;description:string};
type Application={id:string;studentFirstName:string;studentLastName:string;status:string;
 program:{title:string};decisionReason:string|null};
const appStatusKey=(status:string)=>
 status==="submitted"?"school.appStatus.submitted":
 status==="approved"?"school.appStatus.approved":
 status==="declined"?"school.appStatus.declined":
 status==="withdrawn"?"school.appStatus.withdrawn":"school.appStatus.unknown";

export default function Apply(){
 const {t,isRTL}=useLanguage();
 const align=isRTL?"right":"left";
 const textStyle={textAlign:align} as const;
 const {programId}=useLocalSearchParams<{programId:string}>();
 const {user}=useSession();
 const surface=usePilotSurface();
 const {allowed,contextVersion}=surface;
 const programs=useResource<{items:Program[]}>(allowed?"public/programs":null);
 const applications=useResource<{applications:Application[]}>(allowed&&user?.isVerified?"enrollment":null);
 const program=programs.data?.items.find(x=>x.id===programId);
 const [first,setFirst]=useState(""),[last,setLast]=useState(""),[notes,setNotes]=useState("");
 const [reviewAcknowledged,setReviewAcknowledged]=useState(false);
 const [reviewing,setReviewing]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");

 // A changed program or mosque must never reuse a previously reviewed child
 // application draft in another organization's context.
 useEffect(()=>{setReviewing(false);},[programId]);
 useEffect(()=>{
  setFirst("");setLast("");setNotes("");setReviewAcknowledged(false);
  setReviewing(false);setError("");setNotice("");
 },[contextVersion]);

 function review(){
  if(!allowed){setError(t("school.applyUnavailable"));return;}
  setError("");setNotice("");
  if(!user){router.push("/auth");return;}
  if(!user.isVerified){setError(t("school.applyVerify"));return;}
  if(!program){setError(t("school.applyProgramMissing"));return;}
  if(first.trim().length<2||last.trim().length<2){
   setError(t("school.applyNameRequired"));return;
  }
  if(!reviewAcknowledged){
   setError(t("school.applyAckRequired"));return;
  }
  setReviewing(true);
 }
 async function submit(){
  if(!allowed){setError(t("school.applyUnavailable"));return;}
  if(!reviewing||!program||!programId){setError(t("school.applyReviewFirst"));return;}
  if(!user){router.push("/auth");return;}
  if(!user.isVerified){setError(t("school.applyVerify"));return;}
  if(!reviewAcknowledged){setReviewing(false);setError(t("school.applyAckRequired"));return;}
  setBusy(true);setError("");setNotice("");
  try{
   const result=await apiPost<{message:string}>("enrollment",{
    programId,studentFirstName:first.trim(),studentLastName:last.trim(),notes:notes.trim(),
    reviewAcknowledged:true
   });
   setNotice(result.message);setFirst("");setLast("");setNotes("");setReviewAcknowledged(false);
   setReviewing(false);await applications.refresh();
  }catch(e){setError(e instanceof Error?e.message:t("school.applyFailed"));}
  finally{setBusy(false);}
 }

 return <Shell>
  <Action label={t("school.back")} secondary icon="arrow-left" onPress={()=>router.back()}/>
  <Head eyebrow={t("school.applyEyebrow")} title={program?.title||t("school.applyTitleFallback")}
   subtitle={t("school.applySubtitle")}/>
  {!allowed?<MemberScopeNotice {...surface}/>:null}
  {allowed?<><Feedback loading={programs.loading} error={programs.error} empty={!program&&!programs.loading} refresh={programs.refresh}/>
  {program?<Card style={{gap:15}}>
   <Text style={[S.headline,textStyle]}>{program.title}</Text>
   <Text style={[S.bodyText,textStyle]}>{program.description}</Text>
   {reviewing?<>
    <Text style={[S.headline,textStyle]}>{t("school.applyReviewHeading")}</Text>
    <Text style={[S.bodyText,textStyle]}>{t("school.applyProgramLabel")}: {program.title}</Text>
    <Text style={[S.bodyText,textStyle]}>{t("school.applyStudentLabel")}: {first.trim()} {last.trim()}</Text>
    {notes.trim()?<Text style={[S.bodyText,textStyle]}>{t("school.applyNotesLabel")}: {notes.trim()}</Text>:<Text style={[S.muted,textStyle]}>{t("school.applyNoNotes")}</Text>}
    <Text style={[S.muted,textStyle]}>{t("school.applyAckSummary")}</Text>
    <Action label={t("school.applyEdit")} secondary disabled={busy} onPress={()=>{setReviewing(false);setError("");}}/>
    <Action label={t("school.applySubmit")} loading={busy} onPress={()=>void submit()}/>
   </>:<>
    <Field label={t("school.applyFirstName")} value={first} onChange={setFirst}/>
    <Field label={t("school.applyLastName")} value={last} onChange={setLast}/>
    <Field label={t("school.applyNotesField")} value={notes} onChange={setNotes} multiline/>
    <Text style={[S.muted,textStyle]}>{t("school.applyNotesHelp")}</Text>
    <View style={{flexDirection:isRTL?"row-reverse":"row",alignItems:"center",gap:12,minHeight:56}}>
     <Switch accessibilityLabel={t("school.applyAckLabel")}
      value={reviewAcknowledged} onValueChange={setReviewAcknowledged}/>
     <Text style={[S.bodyText,{flex:1},textStyle]}>
      {t("school.applyAckBody")}
     </Text>
    </View>
    <Action label={user?t("school.applyReviewBtn"):t("school.applySignIn")}
     disabled={busy||!!user&&(!first.trim()||!last.trim()||!reviewAcknowledged)}
     onPress={review}/>
   </>}
   {error?<Text accessibilityRole="alert" style={{color:T.danger,...textStyle}}>{error}</Text>:null}
   {notice?<Text accessibilityLiveRegion="polite" style={{color:T.success,...textStyle}}>{notice}</Text>:null}
  </Card>:null}
  {user?.isVerified?<View style={S.section}>
   <Text style={[S.headline,textStyle]}>{t("school.applyYourApps")}</Text>
   {applications.data?.applications.map(a=><Card key={a.id} style={{gap:8}}>
    <Text style={[S.label,textStyle]}>{a.studentFirstName} {a.studentLastName}</Text>
    <Text style={[S.muted,textStyle]}>{a.program.title} · {t(appStatusKey(a.status))}</Text>
    {a.decisionReason?<Text style={[S.bodyText,textStyle]}>{a.decisionReason}</Text>:null}
   </Card>)}
  </View>:null}</>:null}
 </Shell>;
}
