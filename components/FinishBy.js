import React from "react";
import { View, Text } from "react-native";
import { planStart } from "../util/kitchen";
import { Chip, DayChips, TimeStepper, WHEN_PALETTE, clock, finishLine, whenStyles } from "./WhenPicker";

export { clock };

/**
 * When to cook: start now, or finish by a time (optionally on another day).
 * value: { mode: "now" | "by", day?: Date, time: "HH:MM" }. dark: for the dark cooking screen.
 * Shows the start time that follows, from the kitchen time `totalMin`.
 */
function FinishBy({ value, days = false, totalMin, onChange, now = new Date(), dark = false }) {
  const p = dark ? WHEN_PALETTE.dark : WHEN_PALETTE.light;
  const by = value.mode === "by";
  const day = value.day || now;
  const set = (patch) => onChange({ ...value, ...patch });

  let line = null;
  let late = false;
  if (by) {
    // no dishes yet means no start to compute: finishLine then gives only the finish time
    ({ line, late } = finishLine({ totalMin, day, time: value.time, now }));
  } else if (totalMin > 0) {
    line = `מוכן ב־${clock(planStart({ totalMin, finishAt: now, now }).readyIfNow)}`;
  }

  return (
    <View style={{ gap: 10 }}>
      <View style={whenStyles.wrap}>
        <Chip p={p} label="מתחילים עכשיו" on={!by} onPress={() => set({ mode: "now" })} />
        <Chip p={p} label="לסיים עד" on={by} onPress={() => set({ mode: "by", day: value.day || now })} />
      </View>
      {by && days && <DayChips p={p} value={day} now={now} onChange={(d) => set({ day: d })} />}
      {by && <TimeStepper p={p} value={value.time} onChange={(time) => set({ time })} />}
      {line && <Text style={[whenStyles.line, { color: late ? p.warn : p.muted }]}>{line}</Text>}
    </View>
  );
}

export default FinishBy;
