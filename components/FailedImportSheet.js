import React, { useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { GlassSheet, ltrProps, ltrStyle } from "./UI/glass";
import Button from "./UI/Button";
import { sheetTextFor } from "../util/importErrors";
import { ALIGN_START, F, G, T } from "../constants/theme";

// What to do with a link that could not be imported in the background.
// `job` is the failed job (null closes the sheet); the three actions get it back. `onClosed` runs after the sheet has
// gone, which is when it is safe to navigate away (a screen change under an open Modal leaves it stuck on screen).
export default function FailedImportSheet({ job, onClose, onClosed, onRetry, onManual, onRemove }) {
  const last = useRef(job);
  if (job) last.current = job; // the content stays while the sheet fades out
  const shown = last.current;
  const text = sheetTextFor(shown?.error);
  return (
    <GlassSheet visible={!!job} onClose={onClose} onClosed={onClosed}>
      {shown ? (
        <View style={styles.body}>
          <Text style={styles.title}>לא הצלחנו לשמור את המתכון</Text>
          <Text style={styles.sub}>{text}</Text>
          <View style={styles.pill} {...ltrProps}>
            <Text style={styles.link} numberOfLines={1} ellipsizeMode="tail">
              {shown.url}
            </Text>
          </View>
          <Button title="נסו שוב" onPress={() => onRetry(shown)} />
          <Button title="הוספה ידנית" variant="secondary" onPress={() => onManual(shown)} />
          <Button title="הסרה" variant="danger" onPress={() => onRemove(shown)} />
        </View>
      ) : null}
    </GlassSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12, paddingBottom: 4 },
  title: { ...T.title3, fontSize: 22, textAlign: ALIGN_START },
  sub: { fontFamily: F.body, fontSize: 15, lineHeight: 21, color: G.label2, textAlign: ALIGN_START },
  pill: { backgroundColor: G.fill, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, ...ltrStyle },
  link: { fontFamily: F.body, fontSize: 14, color: G.label2, textAlign: "left" },
});
