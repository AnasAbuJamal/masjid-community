import { Platform, StyleSheet } from "react-native";
export type ColorPalette={bg:string;card:string;ice:string;blue:string;deep:string;ink:string;muted:string;line:string;soft:string;success:string;danger:string;white:string;clockBg:string;clockSurface:string;clockBorder:string;clockAccent:string};

// Accessible high-contrast palettes verified by WCAG AA tests (opaque hex tokens).
export const T:ColorPalette={
 bg:"#F4F2F8",card:"#FFFFFF",ice:"#EFEBF7",blue:"#5A4C94",deep:"#3E3173",
 ink:"#1E1734",muted:"#514968",line:"#DBD5E8",soft:"#F5F3FA",
 success:"#156E4B",danger:"#B42C3C",white:"#FFFFFF",
 clockBg:"#2D2746",clockSurface:"#3D345D",clockBorder:"#7E72A6",clockAccent:"#F3D2C3",
};
export const DARK_PALETTE:ColorPalette={
 bg:"#161226",card:"#221C38",ice:"#2E264A",blue:"#A598E6",deep:"#C6BCFA",
 ink:"#F5F2FB",muted:"#C7BFD9",line:"#4A406B",soft:"#292242",
 success:"#6ADBA6",danger:"#FF8A98",white:"#FFFFFF",
 clockBg:"#1D1831",clockSurface:"#2A2245",clockBorder:"#62568B",clockAccent:"#F3D2C3",
};
export const HIGH_CONTRAST_LIGHT:ColorPalette={
 bg:"#FFFFFF",card:"#FFFFFF",ice:"#EDE9F8",blue:"#2C1E6B",deep:"#1B104D",
 ink:"#000000",muted:"#1F1933",line:"#1B104D",soft:"#F3F0FA",
 success:"#005A32",danger:"#9E0B1C",white:"#FFFFFF",
 clockBg:"#1A1433",clockSurface:"#281E4D",clockBorder:"#A394D6",clockAccent:"#FFE1C7",
};
export const HIGH_CONTRAST_DARK:ColorPalette={
 bg:"#000000",card:"#0D0A17",ice:"#181229",blue:"#BFB5FF",deep:"#D7D0FF",
 ink:"#FFFFFF",muted:"#E8E3F2",line:"#BFB5FF",soft:"#140F24",
 success:"#7CE6B5",danger:"#FF9AA4",white:"#FFFFFF",
 clockBg:"#090612",clockSurface:"#140F26",clockBorder:"#BFB5FF",clockAccent:"#FFE1C7",
};
export function getAccessiblePalette(options:{scheme:"light"|"dark";highContrast?:boolean}):ColorPalette{
 if(options.scheme==="dark")return options.highContrast?HIGH_CONTRAST_DARK:DARK_PALETTE;
 return options.highContrast?HIGH_CONTRAST_LIGHT:T;
}

// Translucent Liquid Glass tokens matching the Islamic sapphire-blue & pearl-white aesthetic.
export const G={
 fill:"rgba(255,255,255,0.16)",
 fillStrong:"rgba(255,255,255,0.26)",
 fillSoft:"rgba(255,255,255,0.12)",
 fillDark:"rgba(12,42,78,0.44)",
 dock:"rgba(10,34,66,0.56)",
 border:"rgba(255,255,255,0.32)",
 borderBright:"rgba(255,255,255,0.58)",
 text:"#FFFFFF",
 textSoft:"rgba(255,255,255,0.88)",
 textMuted:"rgba(255,255,255,0.72)",
 accent:"#D6ECFF",
 inkOnPearl:"#0D2C54",
 dangerBg:"rgba(255,232,224,0.94)",
};

export function webGlass(blur=26):Record<string,unknown>{
 if(Platform.OS!=="web")return {};
 return {backdropFilter:`blur(${blur}px) saturate(160%)`,WebkitBackdropFilter:`blur(${blur}px) saturate(160%)`};
}

// Native layout units are points on iOS and dp on Android.
export const minimumTouchTarget=Platform.OS==="ios"?44:48;
export const S=StyleSheet.create({
 controlTarget:{minWidth:minimumTouchTarget,minHeight:minimumTouchTarget},
 screen:{flex:1,backgroundColor:"transparent"},
 body:{paddingHorizontal:16,paddingTop:14,paddingBottom:112,gap:16,width:"100%",maxWidth:500,alignSelf:"center"},
 overline:{fontSize:11,letterSpacing:1.8,color:G.textSoft,fontWeight:"700"},
 title:{fontSize:28,fontWeight:"700",color:G.text,letterSpacing:-0.7,lineHeight:34},
 headline:{fontSize:18,fontWeight:"700",color:G.text,letterSpacing:-0.3},
 bodyText:{fontSize:14,lineHeight:21,color:G.textSoft},
 value:{fontSize:22,fontWeight:"700",color:G.text},
 row:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10},
 label:{fontSize:15,color:G.text,fontWeight:"600"},
 muted:{fontSize:12,color:G.textMuted,lineHeight:18},
 glass:{backgroundColor:G.fill,borderWidth:1,borderColor:G.border,borderRadius:26,padding:18,shadowColor:"#1D1533",shadowOpacity:0.22,shadowOffset:{width:0,height:10},shadowRadius:24,elevation:4,...(webGlass(26) as object)},
 section:{gap:11},
 cardRow:{flexDirection:"row",alignItems:"center",gap:13},
 chip:{borderWidth:1,borderColor:G.border,backgroundColor:G.fillSoft,paddingHorizontal:13,paddingVertical:8,borderRadius:99,...(webGlass(18) as object)},
 chipText:{fontSize:12,fontWeight:"600",color:G.text},
 input:{minHeight:50,borderColor:G.border,borderWidth:1,borderRadius:16,paddingHorizontal:15,color:G.text,backgroundColor:G.fillSoft,fontSize:15,...(webGlass(18) as object)},
});
