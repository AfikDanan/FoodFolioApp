import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Dimensions, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { F, G, R, SPRING } from "../constants/theme";
import { FIELDS, formatValue, scaleTotal } from "../util/nutrition";
import Button from "./UI/Button";
import { Glass, PressableScale, useReducedMotion, useSolidGlass, ltrProps, ltrStyle, rtlProps, rtlStyle } from "./UI/glass";
import { useSheetDrag } from "./UI/kit";

export const FAB = 64;
const SIDE = 16;

// [field, label, unit] in reading order (right to left): 4 + 4
const CELLS = [
  ["calories", "קלוריות", ""],
  ["protein_g", "חלבון", "ג׳"],
  ["carbs_g", "פחמימות", "ג׳"],
  ["fat_g", "שומן", "ג׳"],
  ["fiber_g", "סיבים", "ג׳"],
  ["sugar_g", "סוכרים", "ג׳"],
  ["sat_fat_g", "שומן רווי", "ג׳"],
  ["sodium_mg", "נתרן", "מ״ג"],
];

// The glass circle that opens the card in "hidden" mode: same size and place as the + of the tab bar.
export function NutritionButton({ onPress, bottom }) {
  return (
    // full-screen LTR layer: `left` under a native RTL parent means "start", which would put the button on the right
    <View {...ltrProps} style={[StyleSheet.absoluteFill, ltrStyle]} pointerEvents="box-none">
      <View style={[styles.fabWrap, { bottom }]} pointerEvents="box-none">
        <PressableScale onPress={onPress} accessibilityLabel="ערכים תזונתיים" testID="nutrition-button">
          <Glass variant="bar" radius={FAB / 2} style={styles.fab}>
            <Ionicons name="nutrition-outline" size={28} color={G.primary} />
          </Glass>
        </PressableScale>
      </View>
    </View>
  );
}

function Segmented({ options, value, onChange }) {
  return (
    <View style={styles.seg}>
      {options.map(([key, label]) => (
        <Pressable
          key={key}
          accessibilityRole="button"
          accessibilityState={{ selected: value === key }}
          onPress={() => onChange(key)}
          style={[styles.segItem, value === key && styles.segOn]}
        >
          <Text style={[styles.segText, value === key && { color: G.label }]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Switch({ on, onPress, label }) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      scaleTo={0.94}
      style={[styles.sw, { backgroundColor: on ? G.primary : G.switchOff, alignItems: on ? "flex-end" : "flex-start" }]}
    >
      <View style={styles.knob} />
    </PressableScale>
  );
}

/**
 * The nutrition overlay: a glass card growing from the bottom-left corner (where the button sits),
 * a blurred scrim, and the ✕ in the button's place. `state` is { status: "loading" | "ready" | "error" |
 * "unavailable", value }, where value = { per_serving, total }. `servings` is what the page shows now.
 */
export default function NutritionCard({ visible, onClose, bottom, state, servings, always, onAlwaysChange, onRetry }) {
  const reduced = useReducedMotion();
  const solid = useSolidGlass(); // no blur under Reduce Transparency (or on Android, which draws none)
  const p = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  const [scope, setScope] = useState("serving");
  const native = Platform.OS !== "web";
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const y = useRef(new Animated.Value(0)).current; // the finger's drag down (see useSheetDrag)
  const { panHandlers, dragRef } = useSheetDrag({
    y,
    onClose,
    native,
    visibleRef,
    shouldClose: (g) => g.dy > 100 || g.vy > 1,
  });
  const width = Math.min(Dimensions.get("window").width - 2 * SIDE, 340);

  useEffect(() => {
    if (visible) {
      y.setValue(0);
      setMounted(true);
      if (reduced) Animated.timing(p, { toValue: 1, duration: SPRING.fade, useNativeDriver: native }).start();
      else Animated.spring(p, { toValue: 1, ...SPRING.menu, useNativeDriver: native }).start();
    } else if (mounted) {
      const done = ({ finished }) => {
        if (!finished && visibleRef.current) return;
        setMounted(false);
      };
      if (reduced) {
        p.setValue(0);
        done({ finished: true });
      } else Animated.timing(p, { toValue: 0, duration: SPRING.fade, useNativeDriver: native }).start(done);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduced]);

  if (!mounted) return null;
  const s = p.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  const tx = p.interpolate({ inputRange: [0, 1], outputRange: [-(width / 2) * 0.6, 0] });
  const ty = p.interpolate({ inputRange: [0, 1], outputRange: [80, 0] });
  const cardStyle = reduced ? { opacity: p } : { opacity: p, transform: [{ translateY: y }, { translateX: tx }, { translateY: ty }, { scale: s }] };

  const value = state?.value;
  const shown = value ? (scope === "serving" ? value.per_serving : scaleTotal(value.per_serving, servings)) : null;

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: p }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="סגירה">
          {!solid && <BlurView intensity={20} tint="default" style={StyleSheet.absoluteFill} />}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: G.scrim }]} />
        </Pressable>
      </Animated.View>
      {/* full-screen LTR layer so card and ✕ sit physically left on native too (text inside stays RTL) */}
      <View {...ltrProps} style={[StyleSheet.absoluteFill, ltrStyle]} pointerEvents="box-none">
        <Animated.View style={[styles.card, { bottom: bottom + FAB + 10 }, cardStyle]} testID="nutrition-card">
          <Glass variant="bar" radius={R.menu} style={{ width, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 }}>
            <View ref={dragRef} collapsable={false} testID="nutrition-drag" {...panHandlers}>
            <View {...rtlProps} style={rtlStyle}>
              <View style={styles.head}>
                <Text style={styles.cap}>ערכים תזונתיים · הערכה</Text>
                {!!shown && (
                  <Segmented
                    options={[["serving", "למנה"], ["whole", "לכל המתכון"]]}
                    value={scope}
                    onChange={setScope}
                  />
                )}
              </View>

              {state?.status === "loading" && (
                <View style={styles.center}>
                  <ActivityIndicator color={G.primary} />
                  <Text style={styles.msg}>מחשבים…</Text>
                </View>
              )}
              {state?.status === "error" && (
                <View style={styles.center}>
                  <Text style={styles.msg}>לא הצלחנו לחשב כרגע.</Text>
                  <Button size="sm" title="נסו שוב" onPress={onRetry} />
                </View>
              )}
              {state?.status === "unavailable" && (
                <View style={styles.center}>
                  <Text style={styles.msg}>חישוב ערכים תזונתיים לא זמין בגרסה הזו.</Text>
                </View>
              )}
              {!!shown && (
                <View style={styles.grid} testID="nutrition-grid">
                  {CELLS.map(([field, label, unit]) => (
                    <View key={field} style={styles.cell}>
                      <Text {...rtlProps} style={[styles.num, rtlStyle]}>
                        {formatValue(field, shown[field])}
                        {!!unit && <Text style={styles.unit}>{unit}</Text>}
                      </Text>
                      <Text {...rtlProps} style={[styles.lab, rtlStyle]}>{label}</Text>
                    </View>
                  ))}
                </View>
              )}

              <View style={styles.toggleRow}>
                <Text style={styles.toggleLabel}>להציג תמיד בדף המתכון</Text>
                <Switch on={always} onPress={() => onAlwaysChange(!always)} label="להציג תמיד בדף המתכון" />
              </View>
              <Text style={styles.note}>הערכה לפי המצרכים. לא ייעוץ תזונתי.</Text>
            </View>
            </View>
          </Glass>
        </Animated.View>
        <View style={[styles.fabWrap, { bottom }]} pointerEvents="box-none">
          <PressableScale onPress={onClose} accessibilityLabel="סגירה" testID="nutrition-close">
            <Glass variant="bar" radius={FAB / 2} style={styles.fab}>
              <Ionicons name="close" size={32} color={G.label} />
            </Glass>
          </PressableScale>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fabWrap: { position: "absolute", left: SIDE, zIndex: 20 },
  fab: { width: FAB, height: FAB, alignItems: "center", justifyContent: "center" },
  card: { position: "absolute", left: SIDE },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 },
  cap: { fontFamily: F.semi, fontSize: 13, color: G.label2 },
  seg: { flexDirection: "row", backgroundColor: G.fill, borderRadius: 99, padding: 2 },
  segItem: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99 },
  segOn: { backgroundColor: G.white },
  segText: { fontFamily: F.semi, fontSize: 12, color: G.label2 },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 8, paddingVertical: 8 },
  cell: { width: "25%", alignItems: "flex-start" },
  num: { fontFamily: F.semi, fontSize: 17, lineHeight: 22, color: G.label },
  unit: { fontFamily: F.medium, fontSize: 12, color: G.label2 },
  lab: { fontFamily: F.body, fontSize: 12, color: G.label2 },
  center: { alignItems: "center", gap: 10, paddingVertical: 22 },
  msg: { fontFamily: F.medium, fontSize: 14, color: G.label2, textAlign: "center" },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: G.sep,
    paddingVertical: 10,
  },
  toggleLabel: { fontFamily: F.semi, fontSize: 15, color: G.label },
  sw: { width: 46, height: 28, borderRadius: 14, padding: 2, justifyContent: "center" },
  knob: { width: 24, height: 24, borderRadius: 12, backgroundColor: G.white },
  note: { fontFamily: F.body, fontSize: 12, color: G.label3, paddingBottom: 8 },
});
