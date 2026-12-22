import React from "react";
import {Platform} from "react-native";
import {Stack} from "expo-router";
import {DarkTheme,ThemeProvider} from "@react-navigation/native";
import {SessionProvider} from "../src/session";
import {LanguageProvider} from "../src/i18n";
import {VenueProvider} from "../src/venue";

const duskNavTheme={
 ...DarkTheme,
 colors:{
  ...DarkTheme.colors,
  background:Platform.OS==="web"?"transparent":"#184C82",
  card:Platform.OS==="web"?"transparent":"#184C82",
  border:"rgba(255,255,255,0.24)",
  text:"#FFFFFF",
  primary:"#D6ECFF",
 },
};

export default function Root(){
 const bg=Platform.OS==="web"?"transparent":"#184C82";
 return <ThemeProvider value={duskNavTheme}><LanguageProvider><SessionProvider><VenueProvider><Stack screenOptions={({navigation})=>({headerShown:false,animation:Platform.OS==="web"?"none":"default",contentStyle:{backgroundColor:bg,...(Platform.OS==="web"&&!navigation.isFocused()?{display:"none"}:{})}})}>
  <Stack.Screen name="(tabs)"/><Stack.Screen name="auth"/><Stack.Screen name="details/[kind]/[id]"/>
  <Stack.Screen name="circles"/><Stack.Screen name="qibla"/><Stack.Screen name="calendar"/><Stack.Screen name="giving/[id]"/><Stack.Screen name="notifications"/><Stack.Screen name="recover"/><Stack.Screen name="contact"/><Stack.Screen name="care/request"/><Stack.Screen name="community/proposal"/><Stack.Screen name="finance/transparency"/><Stack.Screen name="school/apply/[programId]"/><Stack.Screen name="settings"/><Stack.Screen name="mfa"/><Stack.Screen name="volunteer/shifts"/><Stack.Screen name="receipt/[id]"/><Stack.Screen name="search"/><Stack.Screen name="faith"/>
 </Stack></VenueProvider></SessionProvider></LanguageProvider></ThemeProvider>;
}
