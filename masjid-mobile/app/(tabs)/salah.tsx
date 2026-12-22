import React,{useState} from "react";
import {Image,Pressable,Text,View} from "react-native";
import {router} from "expo-router";
import {Action,Card,Feedback,Head,PressRow,Shell} from "../../src/ui";
import {G,S,minimumTouchTarget,webGlass} from "../../src/theme";
import {useLanguage} from "../../src/i18n";
import {useResource} from "../../src/useResource";
import {useSession} from "../../src/session";
import {useVenue} from "../../src/venue";
import {VenuePicker} from "../../src/VenuePicker";
import {VenueEmergencyAlert} from "../../src/VenueEmergencyAlert";
import {useVenueSafetyRefresh} from "../../src/useVenueSafetyRefresh";
import {PrayerClockBox,type InteractiveSalahKey} from "../../src/PrayerClockBox";
import {scheduleRevisionTime} from "../../src/schedule-revision-time";
import {publishedPrayerDayLabel} from "../../src/prayer-civil-day";

type Day={
 id:string;localDate:string;fajr:string;sunrise:string;dhuhr:string;
 asr:string;maghrib:string;isha:string;fajrIqamah?:string;
 dhuhrIqamah?:string;asrIqamah?:string;maghribIqamah?:string;
 ishaIqamah?:string;source:string;updatedAt:string;
};
type VenueEmergency={id:string;kind:string;title:string;body:string;
 instructions:string;revision:number;expiresAt:string;publishedAt:string};
type Schedule={venue:{id:string;name:string;timeZone:string}|null;
 emergency:VenueEmergency|null;days:Day[];
 jummah:{id:string;ordinal:number;khutbahAt?:string;iqamahAt:string}[]};
const rows:[string,InteractiveSalahKey,keyof Day|undefined][]=[
 ["Fajr","fajr","fajrIqamah"],["Sunrise","sunrise",undefined],
 ["Dhuhr","dhuhr","dhuhrIqamah"],["Asr","asr","asrIqamah"],
 ["Maghrib","maghrib","maghribIqamah"],["Isha","isha","ishaIqamah"]
];

export default function Salah(){
 const {t,isRTL,language}=useLanguage();
 const {user}=useSession();
 const {venue,ready}=useVenue();
 const [selectedSalah,setSelectedSalah]=useState<InteractiveSalahKey>("fajr");
 const base=user?.isVerified?"organizations/view?resource=prayers":"public/prayers";
 const path=ready?(venue?base+(base.includes("?")?"&":"?")+
  "venueId="+encodeURIComponent(venue.id):base):null;
 const {data,loading,error,refresh}=useResource<Schedule>(path);
 useVenueSafetyRefresh(!!path,refresh);
 const day=data?.days[0];
 const revision=day?scheduleRevisionTime(day.updatedAt,data?.venue?.timeZone,language):null;

 return <Shell>
  <Head eyebrow={t("salah.eyebrow")} title={t("salah.title")} subtitle={t("salah.subtitle")}/>
  <View style={{borderRadius:26,overflow:"hidden",borderWidth:1,borderColor:G.borderBright,...(webGlass(20) as object)}}>
   <Image source={{uri:"/images/prayer-hall.png"}} accessibilityLabel="Twilight mosque prayer hall" style={{width:"100%",height:142}} resizeMode="cover"/>
  </View>
  {data?.emergency?<VenueEmergencyAlert notice={data.emergency}
   venueName={data.venue?.name} onRefresh={()=>void refresh()}/>:null}

  {/* Live interactive frosted glass Prayer Clock Box */}
  <PrayerClockBox
   venueName={data?.venue?.name}
   timeZone={data?.venue?.timeZone}
   prayer={day}
   selectedPrayer={selectedSalah}
   onSelectPrayer={setSelectedSalah}
  />

  <VenuePicker/>
  <Feedback loading={loading||!ready} error={error} empty={ready&&!day} refresh={refresh}/>

  {day?<Card style={{gap:10}}>
   <View style={[S.row,{marginBottom:4,paddingBottom:10,borderBottomWidth:1,borderBottomColor:G.border,flexDirection:isRTL?"row-reverse":"row"}]}>
    <Text style={S.label}>{publishedPrayerDayLabel(day.localDate,language)??t("salah.dateUnavailable")}</Text>
    <Text style={S.muted}>{t("salah.adhan")}</Text>
   </View>
   <View style={{gap:8}}>
    {rows.map(([label,key,iq])=>{
     const name=t(label==="Sunrise"?"salah.sunrise":
      label==="Fajr"?"prayer.fajr":label==="Dhuhr"?"prayer.dhuhr":
      label==="Asr"?"prayer.asr":label==="Maghrib"?"prayer.maghrib":"prayer.isha");
     const adhan=day[key]||"—";
     const iqamah=iq?day[iq]:null;
     const active=selectedSalah===key;
     return <Pressable key={label} accessible
      accessibilityRole="button"
      accessibilityState={{selected:active}}
      accessibilityLabel={name+": "+adhan+(iqamah?" · "+t("salah.iqamah")+": "+iqamah:"")}
      onPress={()=>setSelectedSalah(key)}
      style={({pressed})=>({
       minHeight:minimumTouchTarget,
       paddingVertical:12,
       paddingHorizontal:14,
       borderRadius:18,
       backgroundColor:active?"rgba(255,255,255,0.92)":G.fillSoft,
       borderWidth:1,
       borderColor:active?"#FFFFFF":G.border,
       opacity:pressed?0.82:1,
      })}>
      <View style={[S.row,{flexDirection:isRTL?"row-reverse":"row"}]}>
       <Text style={[S.label,{fontSize:16,color:active?G.inkOnPearl:"#FFFFFF",textAlign:isRTL?"right":"left"}]}>{name}</Text>
       <View style={{alignItems:isRTL?"flex-start":"flex-end"}}>
        <Text style={[S.value,{fontSize:20,color:active?G.inkOnPearl:"#FFFFFF",writingDirection:"ltr"}]}>{adhan}</Text>
        {iqamah?<Text style={[S.muted,{fontWeight:"700",color:active?"#4B3E78":G.accent}]}>{t("salah.iqamah")} {iqamah}</Text>:null}
       </View>
      </View>
     </Pressable>;
    })}
   </View>
   <Text style={[S.muted,{marginTop:6,textAlign:isRTL?"right":"left"}]}>
    {t("salah.source")}: {day.source} · {t("salah.updated")}: {revision||t("salah.updateUnavailable")}
   </Text>
  </Card>:null}

  {data?.jummah?.length?<Card style={{gap:8}}>
   <Text style={[S.headline,{textAlign:isRTL?"right":"left"}]}>{t("salah.jummah")}</Text>
   <View style={{gap:8}}>
    {data.jummah.map(j=><View key={j.id} style={{padding:12,borderRadius:14,backgroundColor:G.fillSoft,borderWidth:1,borderColor:G.border}}>
     <Text style={[S.bodyText,{color:"#FFFFFF",fontWeight:"600",textAlign:isRTL?"right":"left"}]}>
      {t("salah.session")} {j.ordinal} · {t("salah.iqamah")} {j.iqamahAt}
      {j.khutbahAt?" · "+t("salah.khutbah")+" "+j.khutbahAt:""}
     </Text>
    </View>)}
   </View>
  </Card>:null}

  <View style={S.section}>
   <PressRow icon="compass-outline" title={t("salah.qibla")}
    subtitle={t("salah.qiblaSubtitle")} onPress={()=>router.push("/qibla")}/>
   <PressRow icon="moon-waning-crescent" title={t("salah.faith")}
    subtitle={t("salah.faithSubtitle")} onPress={()=>router.push("/faith")}/>
   <PressRow icon="calendar-month-outline" title={t("salah.calendar")}
    subtitle={t("salah.calendarSubtitle")} onPress={()=>router.push("/calendar")}/>
   <Action label={t("salah.refresh")} secondary icon="refresh" onPress={()=>void refresh()}/>
  </View>
 </Shell>;
}
