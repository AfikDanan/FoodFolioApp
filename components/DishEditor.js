import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { RecipeImage } from "./UI/kit";
import RecipePickerSheet from "./RecipePickerSheet";
import { addItem, removeItem, setServings, swapItem } from "../util/cookItems";
import { C, F, R } from "../constants/theme";
import { PressableScale } from "./UI/glass";

// Colours of the dark cooking screen.
const MUTED = "#b9b6ab";
const SOFT = "rgba(255,255,255,0.1)";

// The dishes of one cooking: change servings, swap a recipe, remove it, add another.
function DishEditor({ items, recipes, onChange }) {
  const [picker, setPicker] = useState(null); // null | { swapId } | { add: true }
  // Only recipes that have steps can be cooked together.
  const cookable = useMemo(() => recipes.filter((r) => r.steps && r.steps.length), [recipes]);

  const pick = (r) => {
    if (picker?.swapId != null) onChange(swapItem(items, picker.swapId, r.id));
    else onChange(addItem(items, r));
    setPicker(null);
  };

  const rows = items.map((it) => ({ it, r: recipes.find((x) => x.id === it.id) })).filter((x) => x.r);

  return (
    <View style={styles.box}>
      {rows.length === 0 && <Text style={styles.empty}>בחרו לפחות מתכון אחד</Text>}
      {rows.map(({ it, r }) => (
        <View key={it.id} style={styles.row}>
          <RecipeImage recipe={r} style={styles.thumb} />
          <View style={{ flex: 1, gap: 8, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={1}>
              {r.title}
            </Text>
            <View style={styles.line}>
              <View style={styles.stepper}>
                <PressableScale
                  accessibilityLabel={`פחות מנות, ${r.title}`}
                  style={styles.stepBtn}
                  onPress={() => onChange(setServings(items, it.id, it.servings - 1))}
                >
                  <Ionicons name="remove" size={16} color={C.cookFg} />
                </PressableScale>
                <Text style={styles.servings}>{it.servings} מנות</Text>
                <PressableScale
                  accessibilityLabel={`עוד מנות, ${r.title}`}
                  style={styles.stepBtn}
                  onPress={() => onChange(setServings(items, it.id, it.servings + 1))}
                >
                  <Ionicons name="add" size={16} color={C.cookFg} />
                </PressableScale>
              </View>
              <View style={styles.actions}>
                <PressableScale style={styles.swap} onPress={() => setPicker({ swapId: it.id })}>
                  <Text style={styles.swapText}>החלפה</Text>
                </PressableScale>
                <PressableScale
                  accessibilityLabel="הסרה"
                  style={styles.remove}
                  onPress={() => onChange(removeItem(items, it.id))}
                >
                  <Ionicons name="close" size={18} color={C.cookFg} />
                </PressableScale>
              </View>
            </View>
          </View>
        </View>
      ))}
      <PressableScale style={styles.add} onPress={() => setPicker({ add: true })}>
        <Text style={styles.addText}>+ עוד מתכון</Text>
      </PressableScale>
      <RecipePickerSheet
        visible={!!picker}
        title={picker?.swapId != null ? "להחליף במתכון" : "להוסיף מתכון"}
        recipes={cookable}
        onPick={pick}
        onClose={() => setPicker(null)}
      />
    </View>
  );
}

export default DishEditor;

const styles = StyleSheet.create({
  box: { gap: 8 },
  empty: { fontFamily: F.medium, fontSize: 14, color: MUTED, paddingVertical: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    borderRadius: R.row,
    padding: 12,
  },
  thumb: { width: 48, height: 48, borderRadius: 14 },
  title: { fontFamily: F.semi, fontSize: 16, color: C.cookFg },
  // wraps instead of letting the actions run into the stepper on narrow screens
  line: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  actions: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 },
  stepper: { flexDirection: "row", alignItems: "center", height: 36, borderRadius: 18, backgroundColor: SOFT },
  stepBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  servings: { minWidth: 56, textAlign: "center", fontFamily: F.semi, fontSize: 14, color: C.cookFg },
  swap: { height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: SOFT, justifyContent: "center" },
  swapText: { fontFamily: F.semi, fontSize: 13, color: C.cookFg },
  remove: { width: 36, height: 36, borderRadius: 18, backgroundColor: SOFT, alignItems: "center", justifyContent: "center" },
  add: { height: 48, borderRadius: 24, borderWidth: 1.5, borderStyle: "dashed", borderColor: MUTED, alignItems: "center", justifyContent: "center" },
  addText: { fontFamily: F.semi, fontSize: 14, color: C.cookFg },
});
