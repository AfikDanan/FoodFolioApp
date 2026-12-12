import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { RecipeImage } from "./UI/kit";
import { Glass, PressableScale } from "./UI/glass";
import { F, G } from "../constants/theme";

/**
 * The Home card for a cook in waiting (an open run to resume, or a planned cook): the first dish's photo with a
 * glass strip holding a caption, one line and the action buttons (stacked: the buttons under the text). Pressing the card does the first action.
 */
export default function CookHero({ recipe, caption, line, onPress, testID, stacked = false, children }) {
  return (
    <PressableScale accessibilityRole="button" testID={testID} onPress={onPress}>
      <RecipeImage recipe={recipe} style={styles.hero}>
        <Glass variant="light" radius={16} style={[styles.strip, stacked && styles.stacked]}>
          <View style={stacked ? undefined : { flex: 1 }}>
            <Text style={styles.cap}>{caption}</Text>
            <Text style={styles.line} numberOfLines={1}>
              {line}
            </Text>
          </View>
          {stacked ? <View style={styles.actions}>{children}</View> : children}
        </Glass>
      </RecipeImage>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  hero: { height: 200, borderRadius: 22, justifyContent: "flex-end", padding: 10 },
  strip: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 10, paddingHorizontal: 14 },
  stacked: { flexDirection: "column", alignItems: "stretch", gap: 8 },
  actions: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6 },
  cap: { fontFamily: F.medium, fontSize: 12.5, color: G.label2 },
  line: { fontFamily: F.semi, fontSize: 16.5, color: G.label },
});
