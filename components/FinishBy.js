import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { finishDate, planStart, shiftTime } from "../util/kitchen";
import { C, F } from "../constants/theme";

const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const clock = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

// Today, tomorrow, then the weekday names: seven days from `now`.
const dayChips = (now) =>
  Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    return { d, label: i === 0 ? "היום" : i === 1 ? "מחר" : `יום ${DAYS[d.getDay()]}` };
  });

function Chip({ label, on, onPress, p }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: on ? p.onBg : p.soft }]}
    >
      <Text style={[styles.chipText, { color: on ? p.onFg : p.fg }]}>{label}</Text>
    </TouchableOpacity>
  );
}

/**
 * When to cook: start now, or finish by a time (optionally on another day).
 * value: { mode: "now" | "by", day?: Date, time: "HH:MM" }. dark: for the dark cooking screen.
 * Shows the start time that follows, from the kitchen time `totalMin`.
 */
function FinishBy({ value, days = false, totalMin, onChange, now = new Date(), dark = false }) {
  const p = dark
    ? { fg: C.cookFg, muted: "#b9b6ab", soft: "rgba(255,255,255,0.1)", onBg: C.cookFg, onFg: C.cookBg, warn: "#f0b86e" }
    : { fg: C.ink, muted: C.muted, soft: C.chip, onBg: C.ink, onFg: C.white, warn: C.danger };
  const by = value.mode === "by";
  const day = value.day || now;
  const set = (patch) => onChange({ ...value, ...patch });

  let line = null;
  let late = false;
  if (!(totalMin > 0)) {
    // No dishes yet, so no start to compute: only the finish time.
    line = by ? `מוכן ב־${value.time}` : null;
  } else if (by) {
    const r = planStart({ totalMin, finishAt: finishDate(day, value.time), now });
    late = r.late;
    line = r.late
      ? `כבר מאוחר להתחיל ב־${clock(r.startAt)} · אם מתחילים עכשיו, מוכן ב־${clock(r.readyIfNow)}`
      : `מתחילים ב־${clock(r.startAt)} · מוכן ב־${value.time} (כולל ${r.bufferMin} דק׳ מרווח)`;

  } else {
    const r = planStart({ totalMin, finishAt: now, now });
    line = `מוכן ב־${clock(r.readyIfNow)}`;
  }

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.wrap}>
        <Chip p={p} label="מתחילים עכשיו" on={!by} onPress={() => set({ mode: "now" })} />
        <Chip p={p} label="לסיים עד" on={by} onPress={() => set({ mode: "by", day: value.day || now })} />
      </View>
      {by && days && (
        <View style={styles.wrap}>
          {dayChips(now).map(({ d, label }) => (
            <Chip p={p} key={label} label={label} on={sameDay(d, day)} onPress={() => set({ day: d })} />
          ))}
        </View>
      )}
      {by && (
        <View style={styles.timeRow}>
          <TouchableOpacity accessibilityLabel="רבע שעה מוקדם יותר" style={[styles.stepBtn, { backgroundColor: p.soft }]} onPress={() => set({ time: shiftTime(value.time, -15) })}>
            <Ionicons name="remove" size={18} color={p.fg} />
          </TouchableOpacity>
          <Text style={[styles.time, { color: p.fg }]}>{value.time}</Text>
          <TouchableOpacity accessibilityLabel="רבע שעה מאוחר יותר" style={[styles.stepBtn, { backgroundColor: p.soft }]} onPress={() => set({ time: shiftTime(value.time, 15) })}>
            <Ionicons name="add" size={18} color={p.fg} />
          </TouchableOpacity>
        </View>
      )}
      {line && <Text style={[styles.line, { color: late ? p.warn : p.muted }]}>{line}</Text>}
    </View>
  );
}

export default FinishBy;

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { height: 44, paddingHorizontal: 16, borderRadius: 22, justifyContent: "center" },
  chipText: { fontFamily: F.semi, fontSize: 14 },
  timeRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  stepBtn: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  time: { minWidth: 64, textAlign: "center", fontFamily: F.bold, fontSize: 22, writingDirection: "ltr" },
  line: { fontFamily: F.medium, fontSize: 13, lineHeight: 19 },
});
