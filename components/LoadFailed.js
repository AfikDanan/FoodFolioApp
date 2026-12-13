import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Button from "./UI/Button";
import { F, G, SCREEN_PAD } from "../constants/theme";

// Shown when a screen cannot load its data: a short message and a way back, or another try.
export default function LoadFailed({ message = "לא הצלחנו לטעון את המתכון", onBack, onRetry }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]} testID="load-failed">
      <Text style={styles.text}>{message}</Text>
      {onRetry && <Button title="ניסיון חוזר" onPress={onRetry} />}
      {onBack && <Button title="חזרה" icon="arrow-forward" onPress={onBack} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.bg, alignItems: "stretch", justifyContent: "center", gap: 16, paddingHorizontal: SCREEN_PAD },
  text: { fontFamily: F.display700, fontSize: 20, color: G.label, textAlign: "center" },
});
