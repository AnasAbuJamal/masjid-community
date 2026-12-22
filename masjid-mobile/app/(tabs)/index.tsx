import React from "react";
import {Image,Pressable,Text,View} from "react-native";
import {MaterialCommunityIcons} from "@expo/vector-icons";
import {router} from "expo-router";
import {Card,Feedback,PressRow,Shell} from "../../src/ui";
import {useResource} from "../../src/useResource";
import {useSession} from "../../src/session";
import {G,S,webGlass} from "../../src/theme";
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

type Icon=React.ComponentProps<typeof MaterialCommunityIcons>["name"];

function GlassTile({icon,label,onPress}:{icon:Icon;label:string;onPress:()=>void}){
 return <Pressable
  accessible
  accessibilityRole="button"
  accessibilityLabel={label}
  onPress={onPress}
  style={({pressed})=>({flex:1,alignItems:"center",gap:7,opacity:pressed?0.74:1})}>
  <View style={{
   width:62,height:62,borderRadius:20,
   backgroundColor:G.fillStrong,
   borderWidth:1,borderColor:G.borderBright,
   alignItems:"center",justifyContent:"center",
   shadowColor:"#1B1333",shadowOpacity:0.22,shadowOffset:{width:0,height:8},shadowRadius:16,
   ...(webGlass(24) as object),
  }}>
   <MaterialCommunityIcons name={icon} size={27} color="#FFFFFF"/>
  </View>
  <Text style={{color:G.textSoft,fontSize:11,fontWeight:"600",textAlign:"center"}} numberOfLines={1}>{label}</Text>
 </Pressable>;
}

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
 const ar=language==="ar";

 return <Shell>
  {/* Reference-inspired 2-column Bento Header */}
  <View style={{flexDirection:isRTL?"row-reverse":"row",gap:12}}>
   {/* Left Glass Orb Card */}
   <Pressable
    accessible
    accessibilityRole="button"
    accessibilityLabel={t("home.title")}
    onPress={()=>router.push("/salah")}
    style={({pressed})=>({
     flex:1,
     borderRadius:28,
     backgroundColor:G.fill,
     borderWidth:1,
     borderColor:G.borderBright,
     padding:14,
     justifyContent:"space-between",
     gap:10,
     opacity:pressed?0.86:1,
     ...(webGlass(28) as object),
    })}>
    <View style={{alignItems:"center",paddingTop:2}}>
     <View style={{width:96,height:96,borderRadius:24,overflow:"hidden",borderWidth:1,borderColor:"rgba(255,255,255,0.36)",shadowColor:"#2B204A",shadowOpacity:0.28,shadowOffset:{width:0,height:8},shadowRadius:16,elevation:4}}>
      <Image
       source={{uri:"/images/crescent-orb.png"}}
       accessibilityLabel="Sculptural glass crescent moon"
       style={{width:"100%",height:"100%"}}
      />
     </View>
    </View>
    <View style={{flexDirection:isRTL?"row-reverse":"row",alignItems:"flex-end",justifyContent:"space-between",gap:6}}>
     <View style={{flex:1}}>
      <Text style={{color:"#FFFFFF",fontSize:17,fontWeight:"700",letterSpacing:-0.3,textAlign:isRTL?"right":"left"}}>{t("home.title")}</Text>
      <Text style={{color:G.textMuted,fontSize:11,marginTop:2,textAlign:isRTL?"right":"left"}} numberOfLines={1}>{data?.organization?.name||t("home.eyebrow")}</Text>
     </View>
     <View style={{width:28,height:28,borderRadius:14,backgroundColor:G.fillStrong,borderWidth:1,borderColor:G.border,alignItems:"center",justifyContent:"center"}}>
      <MaterialCommunityIcons name={isRTL?"chevron-left":"chevron-right"} size={16} color="#FFFFFF"/>
     </View>
    </View>
   </Pressable>

   {/* Right Glass Mosque Preview Card */}
   <Pressable
    accessible
    accessibilityRole="button"
    accessibilityLabel={t("home.events")}
    onPress={()=>router.push("/details/events/all")}
    style={({pressed})=>({
     flex:1,
     borderRadius:28,
     overflow:"hidden",
     backgroundColor:G.fillDark,
     borderWidth:1,
     borderColor:G.borderBright,
     justifyContent:"space-between",
     opacity:pressed?0.86:1,
     ...(webGlass(28) as object),
    })}>
    <Image
     source={{uri:"/images/hero-mosque.png"}}
     accessibilityLabel="Twilight mosque courtyard and reflecting pool"
     style={{width:"100%",height:108}}
     resizeMode="cover"
    />
    <View style={{padding:12,gap:3}}>
     <Text style={{color:G.accent,fontSize:10,fontWeight:"700",letterSpacing:1.1,textAlign:isRTL?"right":"left"}}>
      {(data?.venue?.name||t("salah.mosque")).toUpperCase()}
     </Text>
     <Text style={{color:"#FFFFFF",fontSize:14,fontWeight:"700",textAlign:isRTL?"right":"left"}} numberOfLines={1}>
      {data?.events?.length?data.events.length+" "+(ar?"فعاليات قادمة":"upcoming"):t("home.events")}
     </Text>
     <Text style={{color:G.textMuted,fontSize:11,textAlign:isRTL?"right":"left"}} numberOfLines={1}>
      {timeZone||t("salah.local")}
     </Text>
    </View>
   </Pressable>
  </View>

  {data?.emergency?<VenueEmergencyAlert notice={data.emergency}
   venueName={data.venue?.name} onRefresh={()=>void refresh()}/>:null}

  {/* Always-in-face interactive frosted glass Prayer Clock Box */}
  <PrayerClockBox
   organizationName={data?.organization?.name}
   venueName={data?.venue?.name}
   timeZone={timeZone}
   prayer={data?.prayer}
   showFullScheduleAction
  />
  {data?.prayer?<Text style={[S.muted,{marginTop:-6,textAlign:isRTL?"right":"left",paddingHorizontal:4}]}>
   {(prayerDate??t("home.dateUnavailable"))+" · "+data.prayer.source}
  </Text>:null}

  <VenuePicker/>
  <Feedback loading={loading||!ready} error={error} empty={ready&&!data?.organization} refresh={refresh}/>

  {/* Reference-style 4x2 Frosted Squircle App Icon Grid */}
  <View style={{gap:14,paddingTop:4}}>
   <View style={{flexDirection:isRTL?"row-reverse":"row",gap:8}}>
    <GlassTile icon="clock-outline" label={ar?"الصلاة":"Salah"} onPress={()=>router.push("/salah")}/>
    <GlassTile icon="compass-outline" label={ar?"القبلة":"Qibla"} onPress={()=>router.push("/qibla")}/>
    <GlassTile icon="calendar-heart" label={ar?"الفعاليات":"Events"} onPress={()=>router.push("/details/events/all")}/>
    <GlassTile icon="heart-outline" label={ar?"التبرع":"Giving"} onPress={()=>router.push("/details/campaigns/all")}/>
   </View>
   <View style={{flexDirection:isRTL?"row-reverse":"row",gap:8}}>
    <GlassTile icon="school-outline" label={ar?"المدرسة":"School"} onPress={()=>router.push("/school")}/>
    <GlassTile icon="calendar-month-outline" label={ar?"التقويم":"Calendar"} onPress={()=>router.push("/calendar")}/>
    <GlassTile icon="account-group-outline" label={ar?"الحلقات":"Circles"} onPress={()=>router.push("/circles")}/>
    <GlassTile icon="hand-heart-outline" label={ar?"التطوع":"Volunteer"} onPress={()=>router.push("/details/volunteers/all")}/>
   </View>
  </View>

  {/* Reference-style Floating Pill Search Bar */}
  <View style={{alignItems:"center",paddingVertical:2}}>
   <Pressable
    accessible
    accessibilityRole="button"
    accessibilityLabel={t("discover.search")}
    onPress={()=>router.push("/search")}
    style={({pressed})=>({
     minHeight:42,paddingHorizontal:22,borderRadius:99,
     backgroundColor:G.fillStrong,borderWidth:1,borderColor:G.borderBright,
     flexDirection:isRTL?"row-reverse":"row",alignItems:"center",gap:8,
     opacity:pressed?0.8:1,
     ...(webGlass(24) as object),
    })}>
    <MaterialCommunityIcons name="magnify" size={18} color="#FFFFFF"/>
    <Text style={{color:"#FFFFFF",fontSize:13,fontWeight:"600"}}>{ar?"بحث":"Search"}</Text>
   </Pressable>
  </View>

  {/* Quick Action Glass Rows */}
  <View style={S.section}><Text style={[S.headline,{textAlign:isRTL?"right":"left",paddingHorizontal:4}]}>{t("home.quick")}</Text>
   <View style={{gap:9}}><PressRow icon="calendar-heart" title={t("home.events")} subtitle={t("home.eventsSubtitle")} onPress={()=>router.push("/details/events/all")}/>
   <PressRow icon="heart-outline" title={t("home.give")} subtitle={t("home.giveSubtitle")} onPress={()=>router.push("/details/campaigns/all")}/>
   <PressRow icon="hands-pray" title={t("home.qibla")} subtitle={t("home.qiblaSubtitle")} onPress={()=>router.push("/qibla")}/></View>
  </View>

  {data?.announcements?.length?<View style={S.section}>
   <Text style={[S.headline,{textAlign:isRTL?"right":"left",paddingHorizontal:4}]}>{t("home.announcements")}</Text>
   {data.announcements.map(a=><Card key={a.id}>
    <PressRow icon="bullhorn-outline" title={a.title} subtitle={a.body}
     onPress={()=>router.push({pathname:"/details/[kind]/[id]",
      params:{kind:"announcements",id:a.id}})}/>
   </Card>)}
  </View>:null}

  {data?.events?.length?<View style={S.section}>
   <Text style={[S.headline,{textAlign:isRTL?"right":"left",paddingHorizontal:4}]}>{t("home.upcoming")}</Text>
   <View style={{gap:9}}>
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
