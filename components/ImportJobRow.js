import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { sourceName } from "../util/importErrors";
import { F, G } from "../constants/theme";

// A link being imported in the background (pending or running), as a row of "נוספו לאחרונה". Not pressable.
// Failed imports are never shown as rows: the failure notification is where the person retries or enters it manually.
// `style` is the row style of the list it sits in (layout and divider).
export default function ImportJobRow({ job, style }) {
  const title = `מייבאים ${sourceName(job.url)}…`;
  const meta = "בדרך כלל עד חצי דקה";
  return (
    <View testID={`import-job-${job.id}`} style={style} accessibilityLabel={`${title}. ${meta}`}>
      <View style={styles.thumb}>
        <ActivityIndicator size="small" color={G.primary} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.meta}>{meta}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: { width: 48, height: 48, borderRadius: 12, backgroundColor: G.fill, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: 1 },
  title: { fontFamily: F.semi, fontSize: 16.5, color: G.label },
  meta: { fontFamily: F.body, fontSize: 13, color: G.label2 },
});
