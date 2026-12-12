import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import Button from "./UI/Button";
import { GlassSheet } from "./UI/glass";
import { Chip, DayChips, TimeStepper, finishLine, whenStyles } from "./WhenPicker";
import { dateKey, relativeDay } from "../util/recipeUtils";
import { F, G } from "../constants/theme";

const DEFAULT_TIME = "19:00";

/**
 * "מתי מבשלים?": pick the day to cook and, optionally, the time the food should be ready.
 * onSave({ date: "YYYY-MM-DD", day: Date, finishBy: "HH:MM" | null }). totalMin (kitchen time) adds the start line.
 * Navigate only from onClosed: this is a native Modal.
 */
export default function CookDateSheet({ visible, onClose, onClosed, onSave, totalMin = 0, now = new Date() }) {
  const [day, setDay] = useState(() => now);
  const [by, setBy] = useState(false);
  const [time, setTime] = useState(DEFAULT_TIME);

  useEffect(() => {
    if (visible) {
      setDay(new Date());
      setBy(false);
      setTime(DEFAULT_TIME);
    }
  }, [visible]);

  const when = relativeDay(day, now);
  const { line, late } = by ? finishLine({ totalMin, day, time, now }) : {};
  return (
    <GlassSheet visible={visible} onClose={onClose} onClosed={onClosed}>
      <View style={styles.body}>
        <Text style={styles.title}>מתי מבשלים?</Text>
        <DayChips value={day} now={now} onChange={setDay} />
        <View style={whenStyles.wrap}>
          <Chip label="בלי שעת סיום" on={!by} onPress={() => setBy(false)} />
          <Chip label="לסיים עד" on={by} onPress={() => setBy(true)} />
        </View>
        {by && <TimeStepper value={time} onChange={setTime} />}
        {!!line && <Text style={[whenStyles.line, { color: late ? G.danger : G.label2 }]}>{line}</Text>}
        <Button title={`שמירה ל${when}`} onPress={() => onSave({ date: dateKey(day), day, finishBy: by ? time : null })} />
      </View>
    </GlassSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 14 },
  title: { fontFamily: F.display700, fontSize: 24, color: G.label },
});
