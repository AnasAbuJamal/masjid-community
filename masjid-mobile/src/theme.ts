import { Platform, StyleSheet } from "react-native";
export type ColorPalette={bg:string;card:string;ice:string;blue:string;deep:string;ink:string;muted:string;line:string;soft:string;success:string;danger:string;white:string;clockBg:string;clockSurface:string;clockBorder:string;clockAccent:string};
export const T:ColorPalette={
 bg:"#F4F7FA",card:"#FFFFFF",ice:"#EAF2FA",blue:"#1B5A90",deep:"#13416B",
 ink:"#0F2234",muted:"#4D6478",line:"#D8E3EE",soft:"#EFF5FB",
 success:"#156E4B",danger:"#B42C3C",white:"#FFFFFF",
 clockBg:"#0F2840",clockSurface:"#173958",clockBorder:"#26527A",clockAccent:"#E5B96B",
};
export const DARK_PALETTE:ColorPalette={
 bg:"#091522",card:"#102336",ice:"#16324B",blue:"#5BA8EC",deep:"#8BC7F8",
 ink:"#F1F7FD",muted:"#B3C7D9",line:"#284663",soft:"#12283C",
 success:"#5DD09D",danger:"#FF7B89",white:"#FFFFFF",
 clockBg:"#0A1C2E",clockSurface:"#122B43",clockBorder:"#284A69",clockAccent:"#E5B96B",
};
export const HIGH_CONTRAST_LIGHT:ColorPalette={
 bg:"#FFFFFF",card:"#FFFFFF",ice:"#E5F2FF",blue:"#004A8F",deep:"#00315E",
 ink:"#000000",muted:"#1A2B3C",line:"#00315E",soft:"#F0F6FC",
 success:"#005A32",danger:"#9E0B1C",white:"#FFFFFF",
 clockBg:"#001D3D",clockSurface:"#002D5E",clockBorder:"#66A3E0",clockAccent:"#FFD166",
};
export const HIGH_CONTRAST_DARK:ColorPalette={
 bg:"#000000",card:"#0A0F16",ice:"#12263A",blue:"#80C4FF",deep:"#B3DCFF",
 ink:"#FFFFFF",muted:"#E2ECF5",line:"#80C4FF",soft:"#0E1C2B",
 success:"#7CE6B5",danger:"#FF9AA4",white:"#FFFFFF",
 clockBg:"#050C14",clockSurface:"#0F1F30",clockBorder:"#80C4FF",clockAccent:"#FFD166",
};
export function getAccessiblePalette(options:{scheme:"light"|"dark";highContrast?:boolean}):ColorPalette{
 if(options.scheme==="dark")return options.highContrast?HIGH_CONTRAST_DARK:DARK_PALETTE;
 return options.highContrast?HIGH_CONTRAST_LIGHT:T;
}
// Native layout units are points on iOS and dp on Android.
export const minimumTouchTarget=Platform.OS==="ios"?44:48;
export const S=StyleSheet.create({
 controlTarget:{minWidth:minimumTouchTarget,minHeight:minimumTouchTarget},
 screen:{flex:1,backgroundColor:T.bg},
 body:{paddingHorizontal:18,paddingTop:18,paddingBottom:40,gap:20,width:"100%",maxWidth:540,alignSelf:"center"},
 overline:{fontSize:11,letterSpacing:1.9,color:T.deep,fontWeight:"800"},
 title:{fontSize:30,fontWeight:"800",color:T.ink,letterSpacing:-0.8,lineHeight:36},
 headline:{fontSize:19,fontWeight:"800",color:T.ink,letterSpacing:-0.35},
 bodyText:{fontSize:15,lineHeight:22,color:T.muted},
 value:{fontSize:24,fontWeight:"800",color:T.ink},
 row:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12},
 label:{fontSize:15,color:T.ink,fontWeight:"700"},
 muted:{fontSize:13,color:T.muted,lineHeight:19},
 glass:{backgroundColor:T.card,borderWidth:1,borderColor:T.line,borderRadius:20,padding:18,shadowColor:"#0F2234",shadowOpacity:0.05,shadowOffset:{width:0,height:6},shadowRadius:14,elevation:2},
 section:{gap:12},
 cardRow:{flexDirection:"row",alignItems:"center",gap:13},
 chip:{borderWidth:1,borderColor:T.line,backgroundColor:T.soft,paddingHorizontal:13,paddingVertical:8,borderRadius:99},
 chipText:{fontSize:12,fontWeight:"700",color:T.deep},
 input:{minHeight:52,borderColor:"#C2D3E3",borderWidth:1.3,borderRadius:14,paddingHorizontal:15,color:T.ink,backgroundColor:T.white,fontSize:16},
});
