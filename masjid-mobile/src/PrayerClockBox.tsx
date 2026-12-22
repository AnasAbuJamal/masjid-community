import React,{useEffect,useMemo,useState} from "react";
import {Pressable,Text,View} from "react-native";
import {MaterialCommunityIcons} from "@expo/vector-icons";
import {router} from "expo-router";
import {T,minimumTouchTarget} from "./theme";
import {useLanguage} from "./i18n";
import {nextPublishedPrayer,type PrayerName} from "./nextPrayer";
import {publishedPrayerDayLabel} from "./prayer-civil-day";

export type ClockPrayerDay={
 localDate:string;
 fajr:string;sunrise:string;dhuhr:string;asr:string;maghrib:string;isha:string;
 fajrIqamah?:string|null;dhuhrIqamah?:string|null;asrIqamah?:string|null;
 maghribIqamah?:string|null;ishaIqamah?:string|null;source:string;
};

export type InteractiveSalahKey=PrayerName|"sunrise";

const SALAH_KEYS:readonly PrayerName[]=["fajr","dhuhr","asr","maghrib","isha"];

function formatLiveClock(now:Date,timeZone:string|null|undefined,locale:string):string{
 try{
  return new Intl.DateTimeFormat(locale==="ar"?"ar-EG":"en-US",{
   ...(timeZone?{timeZone}:{}),
   hour:"numeric",minute:"2-digit",second:"2-digit",hour12:true,
  }).format(now);
 }catch{
  return new Intl.DateTimeFormat(locale==="ar"?"ar-EG":"en-US",{
   hour:"numeric",minute:"2-digit",second:"2-digit",hour12:true,
  }).format(now);
 }
}

function countdownToPrayer(targetClock:string,timeZone:string|null|undefined,now:Date):string|null{
 if(!timeZone||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(targetClock))return null;
 try{
  const parts=new Intl.DateTimeFormat("en-US",{
   timeZone,hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",
  }).formatToParts(now);
  const get=(k:Intl.DateTimeFormatPartTypes)=>Number(parts.find(p=>p.type===k)?.value);
  const h=get("hour"),m=get("minute"),s=get("second");
  if(!Number.isFinite(h)||!Number.isFinite(m)||!Number.isFinite(s))return null;
  const [th,tm]=targetClock.split(":").map(Number);
  const diff=(th*3600+tm*60)-(h*3600+m*60+s);
  if(diff<=0)return null;
  const hrs=Math.floor(diff/3600);
  const mins=Math.floor((diff%3600)/60);
  if(hrs>0)return `${hrs}h ${String(mins).padStart(2,"0")}m`;
  const secs=diff%60;
  return `${mins}m ${String(secs).padStart(2,"0")}s`;
 }catch{
  return null;
 }
}

export function PrayerClockBox({
 organizationName,
 venueName,
 timeZone,
 prayer,
 selectedPrayer:controlledPrayer,
 onSelectPrayer,
 showFullScheduleAction=false,
}:{
 organizationName?:string|null;
 venueName?:string|null;
 timeZone?:string|null;
 prayer:ClockPrayerDay|null|undefined;
 selectedPrayer?:InteractiveSalahKey;
 onSelectPrayer?:(key:InteractiveSalahKey)=>void;
 showFullScheduleAction?:boolean;
}){
 const {t,language,isRTL}=useLanguage();
 const [now,setNow]=useState(()=>new Date());
 useEffect(()=>{
  const id=setInterval(()=>setNow(new Date()),1000);
  return ()=>clearInterval(id);
 },[]);

 const upcoming=useMemo(()=>nextPublishedPrayer(prayer,timeZone,now),[prayer,timeZone,now]);
 const [internalSelected,setInternalSelected]=useState<InteractiveSalahKey>("fajr");
 const [userPicked,setUserPicked]=useState(false);

 const activeKey:InteractiveSalahKey=controlledPrayer||(userPicked?internalSelected:(upcoming?.name||"fajr"));
 const select=(key:InteractiveSalahKey)=>{
  setUserPicked(true);
  setInternalSelected(key);
  onSelectPrayer?.(key);
 };

 const names:Record<InteractiveSalahKey,string>={
  fajr:t("prayer.fajr"),
  sunrise:t("salah.sunrise"),
  dhuhr:t("prayer.dhuhr"),
  asr:t("prayer.asr"),
  maghrib:t("prayer.maghrib"),
  isha:t("prayer.isha"),
 };

 const adhanTime=prayer?prayer[activeKey]:null;
 const iqamahMap:Record<InteractiveSalahKey,string|null|undefined>={
  fajr:prayer?.fajrIqamah,
  sunrise:null,
  dhuhr:prayer?.dhuhrIqamah,
  asr:prayer?.asrIqamah,
  maghrib:prayer?.maghribIqamah,
  isha:prayer?.ishaIqamah,
 };
 const iqamahTime=iqamahMap[activeKey];
 const liveClock=formatLiveClock(now,timeZone,language);
 const countdown=upcoming&&upcoming.name===activeKey?countdownToPrayer(upcoming.time,timeZone,now):null;
 const dateLabel=prayer?publishedPrayerDayLabel(prayer.localDate,language):null;
 const isNext=upcoming?.name===activeKey;

 return <View style={{
  backgroundColor:T.clockBg,
  borderRadius:24,
  borderWidth:1,
  borderColor:T.clockBorder,
  padding:18,
  gap:16,
  shadowColor:"#071625",
  shadowOpacity:0.18,
  shadowOffset:{width:0,height:10},
  shadowRadius:22,
  elevation:5,
 }}>
  {/* Top header: Mosque + live venue clock */}
  <View style={{flexDirection:isRTL?"row-reverse":"row",alignItems:"center",justifyContent:"space-between",gap:10}}>
   <View style={{flex:1,gap:2}}>
    <Text style={{color:T.clockAccent,fontSize:11,fontWeight:"800",letterSpacing:1.6,textAlign:isRTL?"right":"left"}}>
     {(venueName||organizationName||t("salah.mosque")).toUpperCase()}
    </Text>
    <Text style={{color:"#A9C6DF",fontSize:12,textAlign:isRTL?"right":"left"}}>
     {dateLabel||timeZone||t("salah.local")}
    </Text>
   </View>
   <View style={{backgroundColor:T.clockSurface,borderWidth:1,borderColor:T.clockBorder,borderRadius:12,paddingHorizontal:11,paddingVertical:7,alignItems:"flex-end"}}>
    <Text style={{color:"#9EC2E0",fontSize:10,fontWeight:"700",letterSpacing:0.6}}>{t("clock.liveTime")}</Text>
    <Text style={{color:"#FFFFFF",fontSize:15,fontWeight:"800",fontVariant:["tabular-nums"],writingDirection:"ltr"}}>{liveClock}</Text>
   </View>
  </View>

  {/* Featured interactive clock display box */}
  <View style={{backgroundColor:T.clockSurface,borderRadius:18,borderWidth:1,borderColor:T.clockBorder,padding:16,gap:14}}>
   <View style={{flexDirection:isRTL?"row-reverse":"row",alignItems:"center",justifyContent:"space-between",gap:10}}>
    <View style={{gap:3}}>
     <Text style={{color:"#9EC2E0",fontSize:11,fontWeight:"700",letterSpacing:1.1,textAlign:isRTL?"right":"left"}}>
      {isNext?t("clock.nextPrayer").toUpperCase():t("clock.selectedSalah").toUpperCase()}
     </Text>
     <Text style={{color:"#FFFFFF",fontSize:26,fontWeight:"800",letterSpacing:-0.5,textAlign:isRTL?"right":"left"}}>
      {names[activeKey]}
     </Text>
    </View>
    {countdown?<View style={{backgroundColor:"rgba(229,185,107,0.16)",borderWidth:1,borderColor:T.clockAccent,borderRadius:99,paddingHorizontal:12,paddingVertical:6}}>
     <Text style={{color:T.clockAccent,fontSize:12,fontWeight:"800",fontVariant:["tabular-nums"]}}>
      {t("clock.countdownPrefix")} {countdown}
     </Text>
    </View>:!prayer?<View style={{backgroundColor:"rgba(255,255,255,0.08)",borderRadius:99,paddingHorizontal:11,paddingVertical:5}}>
     <Text style={{color:"#CFE3F5",fontSize:11,fontWeight:"700"}}>{t("clock.awaitingSchedule")}</Text>
    </View>:null}
   </View>

   {/* Adhan & Iqamah contrasted side-by-side boxes */}
   <View style={{flexDirection:isRTL?"row-reverse":"row",gap:10}}>
    <View style={{flex:1,backgroundColor:T.clockBg,borderRadius:14,borderWidth:1,borderColor:T.clockBorder,padding:12,gap:3}}>
     <Text style={{color:"#9EC2E0",fontSize:11,fontWeight:"700",textAlign:isRTL?"right":"left"}}>{t("clock.adhan")}</Text>
     <Text style={{color:"#FFFFFF",fontSize:24,fontWeight:"800",fontVariant:["tabular-nums"],writingDirection:"ltr",textAlign:isRTL?"right":"left"}}>
      {adhanTime||"—"}
     </Text>
    </View>
    {activeKey!=="sunrise"?<View style={{flex:1,backgroundColor:T.clockBg,borderRadius:14,borderWidth:1,borderColor:T.clockBorder,padding:12,gap:3}}>
     <Text style={{color:"#9EC2E0",fontSize:11,fontWeight:"700",textAlign:isRTL?"right":"left"}}>{t("clock.iqamah")}</Text>
     <Text style={{color:iqamahTime?T.clockAccent:"#FFFFFF",fontSize:24,fontWeight:"800",fontVariant:["tabular-nums"],writingDirection:"ltr",textAlign:isRTL?"right":"left"}}>
      {iqamahTime||"—"}
     </Text>
    </View>:null}
   </View>
  </View>

  {/* Interactive 5-Salah switcher pills */}
  <View style={{gap:8}}>
   <Text style={{color:"#9EC2E0",fontSize:11,fontWeight:"600",textAlign:isRTL?"right":"left"}}>{t("clock.tapToInspect")}</Text>
   <View style={{flexDirection:isRTL?"row-reverse":"row",gap:6}}>
    {SALAH_KEYS.map(key=>{
     const selected=activeKey===key;
     const nextMark=upcoming?.name===key;
     const timeVal=prayer?.[key]||"—";
     return <Pressable
      key={key}
      accessible
      accessibilityRole="button"
      accessibilityState={{selected}}
      accessibilityLabel={`${names[key]} ${timeVal}`}
      onPress={()=>select(key)}
      style={({pressed})=>({
       flex:1,
       minHeight:minimumTouchTarget,
       paddingVertical:9,
       paddingHorizontal:4,
       borderRadius:14,
       alignItems:"center",
       justifyContent:"center",
       gap:3,
       backgroundColor:selected?"#FFFFFF":T.clockSurface,
       borderWidth:1.5,
       borderColor:selected?"#FFFFFF":nextMark?T.clockAccent:T.clockBorder,
       opacity:pressed?0.8:1,
      })}>
      <Text style={{fontSize:11,fontWeight:"800",color:selected?T.clockBg:nextMark?T.clockAccent:"#DCEBFA"}} numberOfLines={1}>
       {names[key]}
      </Text>
      <Text style={{fontSize:12,fontWeight:"700",color:selected?T.deep:"#FFFFFF",fontVariant:["tabular-nums"],writingDirection:"ltr"}} numberOfLines={1}>
       {timeVal}
      </Text>
     </Pressable>;
    })}
   </View>
  </View>

  {/* Quick action footer inside Clock Box */}
  {showFullScheduleAction?<View style={{flexDirection:isRTL?"row-reverse":"row",gap:8}}>
   <Pressable
    accessible
    accessibilityRole="button"
    accessibilityLabel={t("clock.fullSchedule")}
    onPress={()=>router.push("/salah")}
    style={({pressed})=>({
     flex:1,minHeight:44,borderRadius:12,backgroundColor:"#FFFFFF",
     flexDirection:isRTL?"row-reverse":"row",alignItems:"center",justifyContent:"center",gap:8,paddingHorizontal:12,
     opacity:pressed?0.85:1,
    })}>
    <MaterialCommunityIcons name="clock-outline" size={18} color={T.clockBg}/>
    <Text style={{color:T.clockBg,fontSize:13,fontWeight:"800"}}>{t("clock.fullSchedule")}</Text>
   </Pressable>
   <Pressable
    accessible
    accessibilityRole="button"
    accessibilityLabel={t("salah.qibla")}
    onPress={()=>router.push("/qibla")}
    style={({pressed})=>({
     minHeight:44,borderRadius:12,backgroundColor:T.clockSurface,borderWidth:1,borderColor:T.clockBorder,
     flexDirection:isRTL?"row-reverse":"row",alignItems:"center",justifyContent:"center",gap:6,paddingHorizontal:14,
     opacity:pressed?0.8:1,
    })}>
    <MaterialCommunityIcons name="compass-outline" size={18} color={T.clockAccent}/>
    <Text style={{color:"#FFFFFF",fontSize:13,fontWeight:"700"}}>{t("salah.qibla").split(" ").pop()}</Text>
   </Pressable>
  </View>:null}
 </View>;
}
