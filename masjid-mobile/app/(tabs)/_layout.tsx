import React from "react";
import {Platform,View} from "react-native";
import {Tabs} from "expo-router";
import {MaterialCommunityIcons} from "@expo/vector-icons";
import {G,webGlass} from "../../src/theme";
import {useLanguage} from "../../src/i18n";
type Icon=React.ComponentProps<typeof MaterialCommunityIcons>["name"];
const tabs:{name:string;title:string;icon:Icon;active:Icon}[]=[
 {name:"index",title:"Today",icon:"home-outline",active:"home"},
 {name:"salah",title:"Salah",icon:"clock-outline",active:"clock"},
 {name:"discover",title:"Gather",icon:"account-group-outline",active:"account-group"},
 {name:"school",title:"Learn",icon:"school-outline",active:"school"},
 {name:"care",title:"Care",icon:"hand-heart-outline",active:"hand-heart"},
 {name:"profile",title:"You",icon:"account-circle-outline",active:"account-circle"},
];
export default function Layout(){
 const {t,isRTL}=useLanguage();
 const titles:Record<string,string>={index:t("tabs.today"),salah:t("tabs.salah"),discover:t("tabs.gather"),school:t("tabs.learn"),care:t("tabs.care"),profile:t("tabs.you")};
 return <Tabs screenOptions={({navigation})=>({
  headerShown:false,
  sceneStyle:{
   backgroundColor:"transparent",
   ...(Platform.OS==="web"?{display:navigation.isFocused()?"flex":"none"}:{}),
  },
  tabBarActiveTintColor:"#FFFFFF",
  tabBarInactiveTintColor:"rgba(255,255,255,0.66)",
  tabBarShowLabel:true,
  tabBarLabelPosition:"below-icon",
  tabBarLabelStyle:{fontWeight:"600",fontSize:10,marginTop:2},
  tabBarItemStyle:{paddingVertical:0,justifyContent:"center"},
  tabBarStyle:{
   position:"absolute",
   left:14,
   right:14,
   bottom:14,
   ...(Platform.OS==="web"?({maxWidth:480,marginHorizontal:"auto"} as object):{}),
   height:66,
   paddingTop:0,
   paddingBottom:0,
   paddingHorizontal:6,
   borderRadius:30,
   overflow:"hidden",
   backgroundColor:G.dock,
   borderWidth:1,
   borderTopWidth:1,
   borderColor:G.border,
   borderTopColor:G.borderBright,
   shadowColor:"#16102A",
   shadowOpacity:0.35,
   shadowOffset:{width:0,height:12},
   shadowRadius:28,
   elevation:8,
   direction:isRTL?"rtl":"ltr",
   ...(webGlass(28) as object),
  },
 })}>
  {tabs.map(tab=><Tabs.Screen key={tab.name} name={tab.name} options={{
   title:titles[tab.name],
   tabBarIcon:({color,focused})=><View style={{
    width:40,height:28,borderRadius:14,alignItems:"center",justifyContent:"center",
    backgroundColor:focused?"rgba(255,255,255,0.22)":"transparent",
    borderWidth:focused?1:0,
    borderColor:focused?"rgba(255,255,255,0.40)":"transparent",
   }}>
    <MaterialCommunityIcons name={focused?tab.active:tab.icon} size={20} color={color}/>
   </View>,
  }}/>)}
 </Tabs>;
}
