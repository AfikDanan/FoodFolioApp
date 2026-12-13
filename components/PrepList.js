import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Glass, PressableScale } from "./UI/glass";
import Button from "./UI/Button";
import { count } from "../util/hebrew";
import { prepChecked, prepMinutesLeft, readyWord } from "../util/prepList";
import { F, G, R } from "../constants/theme";

// The combined prep list of a cooking session, on the dark cooking background.
// list: from buildPrepList. checked: row keys ticked off. Pure props, no state.

const SECTIONS = [
  ["cut", "חותכים וקולפים"],
  ["measure", "מודדים ומניחים בצד"],
];

function Check({ on }) {
  return (
    <View style={[styles.check, on && styles.checkOn]} accessible={false}>
      {on && <Ionicons name="checkmark" size={16} color={G.cookBg} />}
    </View>
  );
}

// One ingredient: a round check, its name and total, and what each dish needs of it.
function PrepRow({ entry, on, onToggle }) {
  return (
    <PressableScale
      scaleTo={0.985}
      onPress={() => onToggle(entry.key)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={entry.name}
      style={styles.row}
    >
      <Check on={on} />
      <View style={[styles.rowText, on && styles.dim]}>
        <Text style={[styles.name, on && styles.struck]}>
          {entry.name}
          {entry.total ? <Text style={styles.total}>{` · ${entry.total}`}</Text> : null}
        </Text>
        {entry.uses.map((u) => (
          <View key={u.track} style={styles.use}>
            <View style={[styles.dot, { backgroundColor: u.color }]} />
            <Text style={[styles.useText, on && styles.struck]}>{u.text ? `${u.text} ל${u.short}` : `ל${u.short}`}</Text>
          </View>
        ))}
      </View>
    </PressableScale>
  );
}

export default function PrepList({ list, checked, onToggle, onReady, onSkip }) {
  const done = prepChecked(list, checked);
  const left = prepMinutesLeft(list, checked);
  const share = list.count ? done / list.count : 0;
  return (
    <>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={{ gap: 4 }}>
          <Text style={styles.title}>הכנה מקדימה</Text>
          <Text style={styles.sub}>
            {done} מתוך {list.count}
            {left ? ` · כ־${left} דק׳ נשארו` : " · הכל מוכן"}
          </Text>
        </View>
        <View
          style={styles.bar}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: list.count, now: done }}
        >
          <View style={[styles.barFill, { width: `${Math.round(share * 100)}%` }]} />
        </View>
        {SECTIONS.map(([k, label]) =>
          list[k].length ? (
            <View key={k} style={{ gap: 10 }}>
              <Text style={styles.h2}>{label}</Text>
              <Glass variant="dark" radius={R.card} style={{ overflow: "hidden" }}>
                {list[k].map((e, i) => (
                  <View key={e.key} style={i > 0 && styles.divider}>
                    <PrepRow entry={e} on={checked.includes(e.key)} onToggle={onToggle} />
                  </View>
                ))}
              </Glass>
            </View>
          ) : null
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Button variant="onDark" title="מוכן, מתחילים לבשל" onPress={onReady} style={styles.ready} />
        <Button variant="onDarkPlain" size="md" title="לדלג" onPress={onSkip} style={styles.skip} />
      </View>
    </>
  );
}

/** The plan's row that opens the prep list. */
export function PrepPlanRow({ list, onPress }) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel="הכנה מקדימה">
      <Glass variant="dark" radius={R.card} style={styles.planRow}>
        <View style={styles.planIcon}>
          <Ionicons name="list-outline" size={22} color={G.onDark2} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.planTitle}>הכנה מקדימה</Text>
          <Text style={styles.planSub}>
            {count(list.count, "משימה אחת", "משימות")} · כ־{list.minutes} דק׳ · חותכים פעם אחת לכל המנות
          </Text>
        </View>
        <Ionicons name="chevron-back" size={18} color={G.onDark3} />
      </Glass>
    </PressableScale>
  );
}

/** Under a step: its prep was already done. names: the ingredients. */
export function PrepTag({ names, style }) {
  if (!names?.length) return null;
  return (
    <View style={[styles.tag, style]}>
      <Ionicons name="checkmark" size={14} color={G.cookStep} />
      <Text style={styles.tagText}>
        {names.join(", ")} כבר {readyWord(names)} מההכנה
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { gap: 16, paddingBottom: 16, paddingTop: 8 },
  title: { fontFamily: F.display900, fontSize: 34, lineHeight: 40, letterSpacing: -0.7, color: G.onDark },
  sub: { fontFamily: F.medium, fontSize: 15, lineHeight: 20, color: G.onDark2 },
  bar: { height: 4, borderRadius: 2, backgroundColor: G.darkFill, overflow: "hidden" },
  barFill: { height: 4, borderRadius: 2, backgroundColor: G.accent },
  h2: { fontFamily: F.display700, fontSize: 18, color: G.onDark },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 14, paddingVertical: 14, paddingHorizontal: 16 },
  rowText: { flex: 1, gap: 4 },
  dim: { opacity: 0.5 },
  struck: { textDecorationLine: "line-through" },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: G.darkLine },
  name: { fontFamily: F.bold, fontSize: 17, lineHeight: 24, color: G.onDark },
  total: { fontFamily: F.medium, color: G.onDark3 },
  use: { flexDirection: "row", alignItems: "center", gap: 8 },
  useText: { flex: 1, fontFamily: F.body, fontSize: 14, lineHeight: 20, color: G.onDarkMuted },
  dot: { width: 8, height: 8, borderRadius: 4 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: G.onDarkFaint, alignItems: "center", justifyContent: "center", marginTop: 1 },
  checkOn: { backgroundColor: G.cookStep, borderColor: G.cookStep },
  footer: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 8 },
  ready: { flex: 1, height: 60, borderRadius: 30 },
  skip: { paddingHorizontal: 16 },
  planRow: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14 },
  planIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: G.darkFill, alignItems: "center", justifyContent: "center" },
  planTitle: { fontFamily: F.semi, fontSize: 16, color: G.onDark },
  planSub: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: G.onDarkMuted },
  tag: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  tagText: { flex: 1, fontFamily: F.medium, fontSize: 13, lineHeight: 18, color: G.cookStep },
});
