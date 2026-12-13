import React, { useState } from "react";
import { View, Text, ScrollView, Modal, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { POLICY_CHANGES, POLICY_SUMMARY, POLICY_VERSION } from "../constants/privacyPolicy";
import { acceptPolicy, isReconsent } from "../util/privacyConsent";
import { getPrefs } from "../util/prefs";
import Button from "./UI/Button";
import { Toggle } from "./UI/kit";
import PrivacyPolicyContent from "./PrivacyPolicyContent";
import { F, G, SCREEN_PAD } from "../constants/theme";

// Shown instead of the app until the person approves the current privacy policy (first run, or a new version).
// There is no decline button: without approval the app does not start.
export default function PrivacyConsent({ onAccepted }) {
  const insets = useSafeAreaInsets();
  const [telemetry, setTelemetry] = useState(() => getPrefs().telemetry !== false);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const again = isReconsent();

  const accept = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await acceptPolicy({ telemetry });
      onAccepted?.();
    } catch (e) {
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 32 }]}>
        <View style={styles.badge}>
          <Ionicons name="shield-checkmark-outline" size={30} color={G.primary} />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          הפרטיות שלכם
        </Text>
        <Text style={styles.subtitle}>
          {again ? "עדכנו את מדיניות הפרטיות." : "לפני שמתחילים, בקצרה מה קורה למידע שלכם ב-FoodFolio."}
          {again && POLICY_CHANGES ? `\n${POLICY_CHANGES}` : ""}
        </Text>

        <View style={styles.card}>
          {POLICY_SUMMARY.map((item, i) => (
            <View key={item.title} style={[styles.row, i > 0 && styles.divider]}>
              <Ionicons name={item.icon} size={22} color={G.primary} style={styles.icon} />
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{item.title}</Text>
                <Text style={styles.rowBody}>{item.body}</Text>
              </View>
              {item.telemetrySwitch && (
                <Toggle label={item.title} on={telemetry} onPress={() => setTelemetry((v) => !v)} />
              )}
            </View>
          ))}
        </View>

        <TouchableOpacity accessibilityRole="link" onPress={() => setReading(true)} hitSlop={10} style={styles.link}>
          <Text style={styles.linkText}>לקריאת מדיניות הפרטיות המלאה</Text>
        </TouchableOpacity>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <Button title="מסכימים וממשיכים" onPress={accept} loading={saving} />
        <Text style={styles.fine}>
          {`בלחיצה אתם מאשרים את מדיניות הפרטיות (גרסה ${POLICY_VERSION}).\nאפשר לשנות את שיתוף הנתונים בכל רגע בהגדרות.`}
        </Text>
      </View>

      <Modal visible={reading} animationType="slide" onRequestClose={() => setReading(false)}>
        <View style={[styles.root, { paddingTop: insets.top }]}>
          <View style={styles.modalBar}>
            <Text accessibilityRole="header" style={styles.modalTitle}>
              מדיניות פרטיות
            </Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="סגירה" onPress={() => setReading(false)} hitSlop={12}>
              <Ionicons name="close" size={26} color={G.label} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
            <PrivacyPolicyContent />
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.bg },
  content: { padding: SCREEN_PAD, paddingBottom: 24, gap: 14 },
  badge: { width: 64, height: 64, borderRadius: 20, backgroundColor: G.primarySoft, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  title: { fontFamily: F.display900, fontSize: 32, color: G.label },
  subtitle: { fontFamily: F.body, fontSize: 16, lineHeight: 24, color: G.label2 },
  card: { backgroundColor: G.surface, borderRadius: 22, paddingHorizontal: 16, marginTop: 6 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 14 },
  divider: { borderTopWidth: 1, borderTopColor: G.sep },
  icon: { marginTop: 1 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: F.semi, fontSize: 16, color: G.label },
  rowBody: { fontFamily: F.body, fontSize: 14, lineHeight: 20, color: G.label2 },
  link: { alignSelf: "center", paddingVertical: 8 },
  linkText: { fontFamily: F.semi, fontSize: 15, color: G.primary },
  footer: { paddingHorizontal: SCREEN_PAD, paddingTop: 16, gap: 12, borderTopWidth: 1, borderTopColor: G.sep, backgroundColor: G.bg },
  fine: { fontFamily: F.body, fontSize: 12, lineHeight: 18, color: G.label2, textAlign: "center" },
  modalBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: SCREEN_PAD, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: G.sep },
  modalTitle: { fontFamily: F.display700, fontSize: 18, color: G.label },
});
