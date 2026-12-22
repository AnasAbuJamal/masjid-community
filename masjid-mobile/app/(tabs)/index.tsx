import React from "react";
import {Text,View} from "react-native";
import {router} from "expo-router";
import {Card,Feedback,PressRow,Shell} from "../../src/ui";
import {useResource} from "../../src/useResource";
import {useSession} from "../../src/session";
import {S,T} from "../../src/theme";
import {useLanguage} from "../../src/i18n";
import {useVenue} from "../../src/venue";
import {VenuePicker} from "../../src/VenuePicker";
import {VenueEmergencyAlert} from "../../src/VenueEmergencyAlert";
import {useVenueSafetyRefresh} from "../../src/useVenueSafetyRefresh";
import {PrayerClockBox} from "../../src/PrayerClockBox";
import {publishedPrayerDayLabel} from "../../src/prayer-civil-day";
import {gatheringLocalTime} from "../../src/gathering-local-time";
type Prayer={fajr:string;sunrise:string;dhuhr:string;asr:string;maghrib:string;isha:string;fajrIqamah?:string|null;dhuhrIqamah?:string|null;asrIqamah?:string|null;maghribIqamah?:string|null;ishaIqamah?:string|null;localDate:string;source:string};
type VenueEmergency={id:string;kind:string;title:string;body:string;
 instructions:string;revision:number;expiresAt:string;publishedAt:string};
type Home={organization:{id:string;name:string;timeZone:string}|null;
 venue:{id:string;name:string;timeZone:string}|null;prayer:Prayer|null;
 emergency:VenueEmergency|null;announcements:{id:string;title:string;body:string}[];events:{id:string;title:string;startAt:string;location:string;venue:{id:string;name:string;timeZone:string}|null}[]};
export default function HomeScreen(){
 const {t,language,isRTL}=useLanguage();
 const {user}=useSession();
 const {venue,ready}=useVenue();
 const base=user?.isVerified?"organizations/view?resource=home":"public/home";
 const path=ready?(venue?base+(base.includes("?")?"&":"?")+"venueId="+encodeURIComponent(venue.id):base):null;
 const {data,loading,error,refresh}=useResource<Home>(path);
 // An already-open Today tab must not leave an old emergency notice onscreen
 // indefinitely; the endpoint rechecks publication and expiration each time.
 useVenueSafetyRefresh(!!path,refresh);
 const prayerDate=data?.prayer?publishedPrayerDayLabel(data.prayer.localDate,language):null;
 const timeZone=data?.venue?.timeZone||data?.organization?.timeZone;
 return <Shell>
  {/* Compact calm greeting bar */}
  <View style={{flexDirection:isRTL?"row-reverse":"row",alignItems:"center",justifyContent:"space-between",gap:12}}>
   <View style={{flex:1,gap:2}}>
    <Text style={[S.overline,{textAlign:isRTL?"right":"left"}]}>{data?.organization?.name?.toUpperCase()||t("home.eyebrow")}</Text>
    <Text accessibilityRole="header" style={[S.title,{fontSize:26,lineHeight:31,textAlign:isRTL?"right":"left"}]}>{t("home.title")}</Text>
   </View>
  </View>

  {data?.emergency?<VenueEmergencyAlert notice={data.emergency}
   venueName={data.venue?.name} onRefresh={()=>void refresh()}/>:null}

  {/* Always-in-face interactive Prayer Clock Box */}
  <PrayerClockBox
   organizationName={data?.organization?.name}
   venueName={data?.venue?.name}
   timeZone={timeZone}
   prayer={data?.prayer}
   showFullScheduleAction
  />
  {data?.prayer?<Text style={[S.muted,{marginTop:-8,textAlign:isRTL?"right":"left"}]}>
   {(prayerDate??t("home.dateUnavailable"))+" · "+data.prayer.source}
  </Text>:null}

  <VenuePicker/>
  <Feedback loading={loading||!ready} error={error} empty={ready&&!data?.organization} refresh={refresh}/>

  {/* Visually separated Quick Actions card tray */}
  <View style={[S.section,{paddingTop:4,borderTopWidth:1,borderTopColor:T.line}]}>
   <Text style={[S.headline,{textAlign:isRTL?"right":"left"}]}>{t("home.quick")}</Text>
   <View style={{gap:10}}>
    <PressRow icon="calendar-heart" title={t("home.events")} subtitle={t("home.eventsSubtitle")} onPress={()=>router.push("/details/events/all")}/>
    <PressRow icon="heart-outline" title={t("home.give")} subtitle={t("home.giveSubtitle")} onPress={()=>router.push("/details/campaigns/all")}/>
    <PressRow icon="hands-pray" title={t("home.qibla")} subtitle={t("home.qiblaSubtitle")} onPress={()=>router.push("/qibla")}/>
   </View>
  </View>

  {data?.announcements?.length?<View style={[S.section,{paddingTop:6,borderTopWidth:1,borderTopColor:T.line}]}>
   <Text style={[S.headline,{textAlign:isRTL?"right":"left"}]}>{t("home.announcements")}</Text>
   {data.announcements.map(a=><Card key={a.id}>
    <PressRow icon="bullhorn-outline" title={a.title} subtitle={a.body}
     onPress={()=>router.push({pathname:"/details/[kind]/[id]",
      params:{kind:"announcements",id:a.id}})}/>
   </Card>)}
  </View>:null}

  {data?.events?.length?<View style={[S.section,{paddingTop:6,borderTopWidth:1,borderTopColor:T.line}]}>
   <Text style={[S.headline,{textAlign:isRTL?"right":"left"}]}>{t("home.upcoming")}</Text>
   <View style={{gap:10}}>
    {data.events.map(e=>{
     const when=gatheringLocalTime(e.startAt,e.venue?.timeZone,
      data.organization?.timeZone,language);
     const timeLabel=when?
      when.text+" ("+t(when.source==="venue"?"home.verifiedVenueTime":"home.organizationTime")+
      ", "+when.timeZone+")":
      t("home.gatheringTimeUnavailable");
     return <PressRow key={e.id} title={e.title}
      subtitle={timeLabel+" · "+e.location}
      icon="calendar-check-outline"
      onPress={()=>router.push({pathname:"/details/[kind]/[id]",params:{kind:"events",id:e.id}})}/>;
    })}
   </View>
  </View>:null}
 </Shell>;
}
