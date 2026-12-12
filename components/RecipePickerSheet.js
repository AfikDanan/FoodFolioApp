import React, { useEffect, useMemo, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Sheet, Chip, RecipeImage } from "./UI/kit";
import Button from "./UI/Button";
import { F, G } from "../constants/theme";
import { categoryList, recipeTimeLabel } from "../util/recipeUtils";

// Bottom sheet that lets the user pick one recipe, optionally filtered by category.
function RecipePickerSheet({ visible, title, recipes, onPick, onClose, onClosed, onAdd }) {
  const [category, setCategory] = useState(null);

  useEffect(() => {
    if (visible) setCategory(null);
  }, [visible]);

  const categories = useMemo(() => {
    const set = new Set();
    recipes.forEach((r) => categoryList(r).forEach((c) => set.add(c)));
    return [...set];
  }, [recipes]);

  const shown = category
    ? recipes.filter((r) => categoryList(r).includes(category))
    : recipes;

  return (
    <Sheet visible={visible} onClose={onClose} onClosed={onClosed}>
      <Text style={styles.title}>{title}</Text>
      {categories.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chips}
          contentContainerStyle={{ gap: 8 }}
        >
          <Chip label="הכל" on={!category} onPress={() => setCategory(null)} />
          {categories.map((c) => (
            <Chip
              key={c}
              label={c}
              on={category === c}
              onPress={() => setCategory(c)}
            />
          ))}
        </ScrollView>
      )}
      <ScrollView style={{ flexGrow: 0 }}>
        {shown.length === 0 && (
          <View style={styles.emptyBox}>
            <Text style={styles.empty}>{recipes.length ? "אין מתכונים להצגה" : "עדיין אין מתכונים"}</Text>
            {/* never a dead end: show all, or add the first recipe */}
            {recipes.length > 0 && category && <Button size="sm" variant="secondary" title="הצגת הכל" onPress={() => setCategory(null)} />}
            {recipes.length === 0 && !!onAdd && <Button size="sm" title="הוספת מתכון" onPress={onAdd} />}
          </View>
        )}
        {shown.map((r) => (
          <TouchableOpacity
            key={r.id}
            style={styles.row}
            activeOpacity={0.7}
            onPress={() => onPick(r)}
          >
            <RecipeImage recipe={r} style={styles.thumb} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {r.title}
              </Text>
              <Text style={styles.rowMeta}>
                {[recipeTimeLabel(r), categoryList(r)[0]].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <Ionicons name="chevron-back" size={18} color={G.label3} />
          </TouchableOpacity>
        ))}
      </ScrollView>
    </Sheet>
  );
}

export default RecipePickerSheet;

const styles = StyleSheet.create({
  title: { fontFamily: F.display700, fontSize: 22, color: G.label },
  chips: { flexGrow: 0, marginVertical: 12 },
  emptyBox: { alignItems: "center", gap: 6, paddingBottom: 12 },
  empty: { fontFamily: F.body, color: G.label2, textAlign: "center", paddingVertical: 24 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
  },
  thumb: { width: 48, height: 48, borderRadius: 12 },
  rowTitle: { fontFamily: F.semi, fontSize: 15, color: G.label },
  rowMeta: { fontFamily: F.body, fontSize: 12, color: G.label2 },
});
