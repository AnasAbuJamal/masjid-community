import React from "react";
import {ActivityIndicator,Platform,Pressable,ScrollView,StyleProp,Text,TextInput,View,ViewStyle} from "react-native";
import {LinearGradient} from "expo-linear-gradient";
import {SafeAreaView} from "react-native-safe-area-context";
import {MaterialCommunityIcons} from "@expo/vector-icons";
import {G,S,T,webGlass} from "./theme";
import {useLanguage} from "./i18n";
type Icon=React.ComponentProps<typeof MaterialCommunityIcons>["name"];

export function Shell({children}:{children:React.ReactNode}){
 const inner=<ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={S.body} showsVerticalScrollIndicator={false}>{children}</ScrollView>;
 if(Platform.OS==="web"){
  return <SafeAreaView edges={["top"]} style={{flex:1,backgroundColor:"transparent"}}>{inner}</SafeAreaView>;
 }
 return <SafeAreaView edges={["top"]} style={{flex:1,backgroundColor:"#184C82"}}>
  <LinearGradient colors={["#2A6FB0","#1E5792","#174576","#0F2E54"]} start={{x:0.1,y:0}} end={{x:0.9,y:1}} style={{flex:1}}>
   {inner}
  </LinearGradient>
 </SafeAreaView>;
}

export function Head({eyebrow,title,subtitle}:{eyebrow:string;title:string;subtitle?:string}){
 const {isRTL}=useLanguage();const align=isRTL?"right":"left";
 return <View style={{gap:6,marginBottom:2,paddingHorizontal:4}}><Text style={[S.overline,{textAlign:align}]}>{eyebrow.toUpperCase()}</Text>
 <Text accessibilityRole="header" style={[S.title,{textAlign:align}]}>{title}</Text>{subtitle?<Text style={[S.bodyText,{textAlign:align}]}>{subtitle}</Text>:null}</View>;
}

export function Card({children,style}:{children:React.ReactNode;style?:StyleProp<ViewStyle>}){
 return <View style={[S.glass,style]}>{children}</View>;
}

// Mirror reading/navigation symbols only. Physical arrows can opt out explicitly.
const navigationMirrors:Partial<Record<Icon,Icon>>={"arrow-left":"arrow-right","arrow-right":"arrow-left","chevron-left":"chevron-right","chevron-right":"chevron-left"};
export function Action({label,onPress,secondary=false,disabled=false,icon,loading=false,iconDirection="semantic"}:{label:string;onPress:()=>void;secondary?:boolean;disabled?:boolean;icon?:Icon;loading?:boolean;iconDirection?:"semantic"|"physical"}){
 const {isRTL}=useLanguage();
 const blocked=disabled||loading;
 const displayIcon=icon&&isRTL&&iconDirection==="semantic"?(navigationMirrors[icon]||icon):icon;
 const fg=secondary?G.text:G.inkOnPearl;
 const content=<>{loading?<ActivityIndicator accessible={false} color={fg}/>:displayIcon?<MaterialCommunityIcons accessible={false} importantForAccessibility="no" name={displayIcon} size={19} color={fg}/>:null}
  <Text style={{color:fg,fontWeight:"700",fontSize:14,flexShrink:1,textAlign:"center"}}>{label}</Text></>;
 return <Pressable accessible accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled:blocked,busy:loading}} onPress={onPress} disabled={blocked}
 style={({pressed})=>[S.controlTarget,{opacity:blocked ? 0.5 : pressed ? 0.82 : 1,transform:[{scale:pressed&&!blocked ? 0.98 : 1}]}]}>
  {secondary?<View style={{minHeight:48,justifyContent:"center",alignItems:"center",flexDirection:isRTL?"row-reverse":"row",gap:9,paddingHorizontal:16,paddingVertical:11,borderRadius:18,borderColor:G.border,borderWidth:1,backgroundColor:G.fill,...(webGlass(22) as object)}}>{content}</View>
  :<View style={{minHeight:49,borderRadius:18,alignItems:"center",justifyContent:"center",flexDirection:isRTL?"row-reverse":"row",gap:9,paddingHorizontal:18,paddingVertical:11,backgroundColor:"rgba(255,255,255,0.90)",borderWidth:1,borderColor:"#FFFFFF"}}>{content}</View>}
 </Pressable>;
}

export function PressRow({title,subtitle,icon,onPress,disabled=false,loading=false}:{title:string;subtitle?:string;icon:Icon;onPress:()=>void;disabled?:boolean;loading?:boolean}){
 const {isRTL}=useLanguage();const blocked=disabled||loading;
 return <Pressable accessible accessibilityRole="button" accessibilityLabel={[title,subtitle].filter(Boolean).join(". ")} accessibilityState={{disabled:blocked,busy:loading}} disabled={blocked} onPress={onPress} style={({pressed})=>[S.controlTarget,S.cardRow,{paddingVertical:12,paddingHorizontal:14,borderRadius:22,backgroundColor:G.fill,borderWidth:1,borderColor:G.border,flexDirection:isRTL?"row-reverse":"row",opacity:blocked ? 0.5 : pressed ? 0.72 : 1,...(webGlass(22) as object)}]}>
  <View style={{height:44,width:44,borderRadius:15,backgroundColor:G.fillStrong,borderWidth:1,borderColor:G.borderBright,alignItems:"center",justifyContent:"center"}}><MaterialCommunityIcons accessible={false} importantForAccessibility="no" name={icon} size={21} color={G.text}/></View>
  <View style={{flex:1,gap:2}}><Text style={[S.label,{textAlign:isRTL?"right":"left"}]}>{title}</Text>{subtitle?<Text style={[S.muted,{textAlign:isRTL?"right":"left"}]}>{subtitle}</Text>:null}</View>
  {loading?<ActivityIndicator accessible={false} color={G.text}/>:<MaterialCommunityIcons accessible={false} importantForAccessibility="no" name={isRTL?"chevron-left":"chevron-right"} size={21} color={G.textMuted}/>}
 </Pressable>;
}

export function Feedback({loading,error,empty,refresh}:{loading:boolean;error:string;empty:boolean;refresh:()=>void}){
 const {t}=useLanguage();
 if(loading)return <Card><ActivityIndicator color={G.text}/><Text style={[S.muted,{textAlign:"center",marginTop:12}]}>{t("feedback.loading")}</Text></Card>;
 if(error)return <Card><Text style={S.label}>{t("feedback.failed")}</Text><Text style={[S.muted,{marginVertical:12}]}>{error}</Text><Action label={t("feedback.retry")} onPress={refresh} secondary icon="refresh"/></Card>;
 if(empty)return <Card><Text style={S.label}>{t("feedback.empty")}</Text><Text style={[S.muted,{marginTop:8}]}>{t("feedback.emptyDesc")}</Text></Card>;
 return null;
}

export function Field({label,value,onChange,secure=false,keyboardType,multiline=false,error,hint,disabled=false}:{label:string;value:string;onChange:(v:string)=>void;secure?:boolean;keyboardType?:"email-address"|"default"|"numeric";multiline?:boolean;error?:string;hint?:string;disabled?:boolean}){
 const {isRTL}=useLanguage();const labelId=React.useId();
 const align=isRTL&&!secure&&keyboardType!=="email-address"&&keyboardType!=="numeric"?"right":"left";
 const privateInput=secure||keyboardType==="email-address";
 return <View style={{gap:7}}><Text nativeID={labelId} style={[S.label,{textAlign:isRTL?"right":"left"}]}>{label}</Text><TextInput placeholderTextColor={G.textMuted} accessibilityLabel={label} accessibilityLabelledBy={labelId} accessibilityHint={[hint,error].filter(Boolean).join(". ")||undefined} accessibilityState={{disabled}} editable={!disabled} value={value} onChangeText={onChange}
  secureTextEntry={secure} autoCapitalize={privateInput?"none":"sentences"} autoCorrect={privateInput?false:undefined} spellCheck={privateInput?false:undefined} keyboardType={secure?"default":keyboardType||"default"}
  multiline={multiline&&!secure} style={[S.input,{textAlign:align},error?{borderColor:T.danger}:{},disabled?{opacity:0.5}:{},multiline&&!secure?{minHeight:105,textAlignVertical:"top"}:{}]}/>
  {hint?<Text style={[S.muted,{textAlign:isRTL?"right":"left"}]}>{hint}</Text>:null}
  {error?<Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[S.muted,{color:G.accent,textAlign:isRTL?"right":"left"}]}>{error}</Text>:null}
 </View>;
}
