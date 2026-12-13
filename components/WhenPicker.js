import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { finishDate, planStart, shiftTime } from "../util/kitchen";
import { nextDays, relativeDay } from "../util/recipeUtils";
import { F, G } from "../constants/theme";
import { PressableScale } from "./UI/glass";

// The small pieces of "when to cook": a chip, the seven day chips and the quarter-hour time stepper.
// FinishBy (the cooking plan) and CookDateSheet (picking a day) both use them.

export const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const clock = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

// Colours of the light screens and of the dark cooking screen.
export const WHEN_PALETTE = {
  light: { fg: G.label, muted: G.label2, soft: G.fill, onBg: G.primary, onFg: G.onPrimary, warn: G.danger },
  dark: { fg: G.cookFg, muted: G.cookMuted, soft: G.darkFill, onBg: G.accent, onFg: G.onAccent, warn: G.cookWarn },
};

export function Chip({ label, on, onPress, p = WHEN_PALETTE.light }) {
  return (
    <PressableScale
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: on ? p.onBg : p.soft }]}
    >
      <Text style={[styles.chipText, { color: on ? p.onFg : p.fg }]}>{label}</Text>
    </PressableScale>
  );
}

/** Today, tomorrow, then the weekday names: seven days from `now`. value: the chosen Date. */
export function DayChips({ value, onChange, now = new Date(), p = WHEN_PALETTE.light }) {
  return (
    <View style={whenStyles.wrap}>
      {nextDays(7, now).map((d) => {
        const label = relativeDay(d, now);
        return <Chip p={p} key={label} label={label} on={sameDay(d, value)} onPress={() => onChange(d)} />;
      })}
    </View>
  );
}

/** "HH:MM" with a quarter hour earlier / later buttons. */
export function TimeStepper({ value, onChange, p = WHEN_PALETTE.light }) {
  return (
    <View style={styles.timeRow}>
      <PressableScale accessibilityLabel="רבע שעה מוקדם יותר" style={[styles.stepBtn, { backgroundColor: p.soft }]} onPress={() => onChange(shiftTime(value, -15))}>
        <Ionicons name="remove" size={18} color={p.fg} />
      </PressableScale>
      <Text style={[styles.time, { color: p.fg }]}>{value}</Text>
      <PressableScale accessibilityLabel="רבע שעה מאוחר יותר" style={[styles.stepBtn, { backgroundColor: p.soft }]} onPress={() => onChange(shiftTime(value, 15))}>
        <Ionicons name="add" size={18} color={p.fg} />
      </PressableScale>
    </View>
  );
}

/** The line under a finish time: when to start to be ready by `time` on `day`; late when that start has passed. */
export function finishLine({ totalMin, day, time, now = new Date() }) {
  if (!(totalMin > 0)) return { line: `מוכן ב־${time}`, late: false };
  const r = planStart({ totalMin, finishAt: finishDate(day, time, now), now });
  return {
    late: r.late,
    line: r.late
      ? `כבר מאוחר להתחיל ב־${clock(r.startAt)} · אם מתחילים עכשיו, מוכן ב־${clock(r.readyIfNow)}`
      : `מתחילים ב־${clock(r.startAt)} · מוכן ב־${time} (כולל ${r.bufferMin} דק׳ מרווח)`,
  };
}

export const whenStyles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  line: { fontFamily: F.body, fontSize: 13, lineHeight: 19 },
});

const styles = StyleSheet.create({
  chip: { height: 44, paddingHorizontal: 18, borderRadius: 22, justifyContent: "center" },
  chipText: { fontFamily: F.semi, fontSize: 14 },
  timeRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  time: { minWidth: 64, textAlign: "center", fontFamily: F.bold, fontSize: 22, writingDirection: "ltr" },
});
