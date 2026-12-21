import { Platform, StyleSheet } from "react-native";
export type ColorPalette={bg:string;card:string;ice:string;blue:string;deep:string;ink:string;muted:string;line:string;soft:string;success:string;danger:string;white:string};
export const T:ColorPalette={
 bg:"#F7FBFF",card:"#FFFFFF",ice:"#EAF6FF",blue:"#287FCB",deep:"#15588E",
 ink:"#122B43",muted:"#526B7D",line:"#D7EAF8",soft:"#F0F9FF",
 success:"#177550",danger:"#BD3040",white:"#FFFFFF",
};
export const DARK_PALETTE:ColorPalette={
 bg:"#091522",card:"#102336",ice:"#16324B",blue:"#5BA8EC",deep:"#8BC7F8",
 ink:"#F1F7FD",muted:"#B3C7D9",line:"#284663",soft:"#12283C",
 success:"#5DD09D",danger:"#FF7B89",white:"#FFFFFF",
};
export const HIGH_CONTRAST_LIGHT:ColorPalette={
 bg:"#FFFFFF",card:"#FFFFFF",ice:"#E5F2FF",blue:"#004A8F",deep:"#00315E",
 ink:"#000000",muted:"#1A2B3C",line:"#00315E",soft:"#F0F6FC",
 success:"#005A32",danger:"#9E0B1C",white:"#FFFFFF",
};
export const HIGH_CONTRAST_DARK:ColorPalette={
 bg:"#000000",card:"#0A0F16",ice:"#12263A",blue:"#80C4FF",deep:"#B3DCFF",
 ink:"#FFFFFF",muted:"#E2ECF5",line:"#80C4FF",soft:"#0E1C2B",
 success:"#7CE6B5",danger:"#FF9AA4",white:"#FFFFFF",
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
 body:{paddingHorizontal:21,paddingTop:24,paddingBottom:36,gap:20},
 overline:{fontSize:11,letterSpacing:2.3,color:T.deep,fontWeight:"800"},
 title:{fontSize:34,fontWeight:"800",color:T.ink,letterSpacing:-1.1,lineHeight:40},
 headline:{fontSize:23,fontWeight:"800",color:T.ink,letterSpacing:-.65},
 bodyText:{fontSize:15,lineHeight:23,color:T.muted},
 value:{fontSize:26,fontWeight:"800",color:T.ink},
 row:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12},
 label:{fontSize:14,color:T.ink,fontWeight:"700"},
 muted:{fontSize:13,color:T.muted,lineHeight:20},
 glass:{backgroundColor:"rgba(255,255,255,.92)",borderWidth:1,borderColor:"#D6EAF8",borderRadius:24,padding:20,shadowColor:"#245C8E",shadowOpacity:.07,shadowOffset:{width:0,height:9},shadowRadius:20,elevation:3},
 section:{gap:13},
 cardRow:{flexDirection:"row",alignItems:"center",gap:14},
 chip:{borderWidth:1,borderColor:T.line,backgroundColor:T.soft,paddingHorizontal:13,paddingVertical:8,borderRadius:99},
 chipText:{fontSize:12,fontWeight:"700",color:T.deep},
 input:{minHeight:52,borderColor:"#BEDBF0",borderWidth:1.3,borderRadius:16,paddingHorizontal:15,color:T.ink,backgroundColor:T.white,fontSize:16},
});
