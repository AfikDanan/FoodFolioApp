import React from "react";
import { StatusBar } from "expo-status-bar";
import { useIsFocused } from "@react-navigation/native";

// Status bar icons for one screen: "light" over dark backgrounds, "dark" over light ones.
// Only while the screen is in front, because the screens under it stay mounted.
export default function ScreenStatusBar({ style }) {
  return useIsFocused() ? <StatusBar style={style} /> : null;
}
