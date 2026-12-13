import React from "react";
import { View, Text, StyleSheet, Linking } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { POLICY_EFFECTIVE, POLICY_SECTIONS, POLICY_VERSION, PRIVACY_URL } from "../constants/privacyPolicy";
import { formatConsentDate, hasConsent } from "../util/privacyConsent";
import { usePrefs } from "../util/prefs";
import { F, G } from "../constants/theme";

// The full privacy policy text, shared by the Policy screen and the consent screen's sheet.
// Put it inside a ScrollView; it renders no scrolling of its own.
function Block({ block }) {
  if (block.p) return <Text style={styles.p}>{block.p}</Text>;
  if (block.bullets) {
    return (
      <View style={styles.bullets}>
        {block.bullets.map((b, i) => (
          <View key={i} style={styles.bulletRow}>
            <Text style={styles.dot}>•</Text>
            <Text style={styles.bulletText}>{b}</Text>
          </View>
        ))}
      </View>
    );
  }
  if (block.providers) {
    return (
      <View style={styles.providers}>
        {block.providers.map((p) => (
          <View key={p.name} style={styles.provider}>
            <Text style={styles.providerName}>
              {p.name} <Text style={styles.providerRole}>· {p.role}</Text>
            </Text>
            <Text style={styles.providerLine}>
              <Text style={styles.providerKey}>מקבל: </Text>
              {p.gets}
            </Text>
            <Text style={styles.providerLine}>
              <Text style={styles.providerKey}>היכן: </Text>
              {p.where}
            </Text>
          </View>
        ))}
      </View>
    );
  }
  return null;
}

export default function PrivacyPolicyContent() {
  const prefs = usePrefs();
  const approved = hasConsent(prefs);
  const date = formatConsentDate(prefs.privacyConsent?.at);
  return (
    <View style={styles.root}>
      <Text accessibilityRole="header" style={styles.h2}>
        מדיניות פרטיות
      </Text>
      <Text style={styles.meta}>{`גרסה ${POLICY_VERSION} · בתוקף מיום ${POLICY_EFFECTIVE}`}</Text>
      {approved && (
        <View style={styles.banner}>
          <Ionicons name="checkmark" size={18} color={G.primary} />
          <Text style={styles.bannerText}>{`אישרתם גרסה זו${date ? ` ב-${date}` : ""}`}</Text>
        </View>
      )}
      {POLICY_SECTIONS.map((s) => (
        <View key={s.title} style={styles.section}>
          <Text accessibilityRole="header" style={styles.h3}>
            {s.title}
          </Text>
          {s.blocks.map((b, i) => (
            <Block key={i} block={b} />
          ))}
        </View>
      ))}
      <Text style={styles.web}>
        {"המדיניות מפורסמת גם באתר: "}
        <Text accessibilityRole="link" style={styles.webLink} onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})}>
          {PRIVACY_URL.replace(/^https:\/\//, "")}
        </Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  h2: { fontFamily: F.display900, fontSize: 28, color: G.label },
  meta: { fontFamily: F.body, fontSize: 14, color: G.label2 },
  banner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: G.primarySoft, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14 },
  bannerText: { fontFamily: F.medium, fontSize: 14, color: G.primary },
  section: { gap: 8, marginTop: 10 },
  h3: { fontFamily: F.display700, fontSize: 18, color: G.label },
  p: { fontFamily: F.body, fontSize: 15, lineHeight: 24, color: G.label },
  bullets: { gap: 6 },
  bulletRow: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  dot: { fontFamily: F.body, fontSize: 15, lineHeight: 24, color: G.label },
  bulletText: { flex: 1, fontFamily: F.body, fontSize: 15, lineHeight: 24, color: G.label },
  providers: { gap: 8 },
  provider: { backgroundColor: G.surface, borderRadius: 14, borderWidth: 1, borderColor: G.sep, padding: 12, gap: 3 },
  providerName: { fontFamily: F.semi, fontSize: 15, color: G.label },
  providerRole: { fontFamily: F.body, color: G.label2 },
  providerLine: { fontFamily: F.body, fontSize: 14, lineHeight: 21, color: G.label },
  providerKey: { fontFamily: F.medium, color: G.label2 },
  web: { fontFamily: F.body, fontSize: 13, lineHeight: 20, color: G.label2, marginTop: 16 },
  webLink: { fontFamily: F.medium, color: G.primary },
});
