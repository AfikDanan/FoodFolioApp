import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { PressableScale } from "./UI/glass";
import { sourceName } from "../util/importErrors";
import { F, G } from "../constants/theme";

// A link being imported in the background, or one that failed, as a row of "נוספו לאחרונה".
// `style` is the row style of the list it sits in (layout and divider).
export default function ImportJobRow({ job, style, onPress }) {
  const failed = job.status === "failed";
  const title = failed ? "לא נשמר" : `מייבאים ${sourceName(job.url)}…`;
  const meta = failed ? "הקישו לפרטים" : "בדרך כלל עד חצי דקה";
  return (
    <PressableScale
      testID={`import-job-${job.id}`}
      scaleTo={0.98}
      disabled={!failed}
      style={style}
      onPress={onPress}
      accessibilityRole={failed ? "button" : undefined}
      accessibilityLabel={`${title}. ${meta}`}
    >
      <View style={[styles.thumb, failed && styles.thumbFailed]}>
        {failed ? (
          <Ionicons name="alert-circle-outline" size={24} color={G.danger} />
        ) : (
          <ActivityIndicator size="small" color={G.primary} />
        )}
      </View>
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.meta, failed && styles.metaFailed]}>{meta}</Text>
      </View>
      {failed ? <Ionicons name="chevron-back" size={18} color={G.label3} /> : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  thumb: { width: 48, height: 48, borderRadius: 12, backgroundColor: G.fill, alignItems: "center", justifyContent: "center" },
  thumbFailed: { backgroundColor: G.dangerSoft },
  text: { flex: 1, gap: 1 },
  title: { fontFamily: F.semi, fontSize: 16.5, color: G.label },
  meta: { fontFamily: F.body, fontSize: 13, color: G.label2 },
  metaFailed: { color: G.dangerFg },
});
