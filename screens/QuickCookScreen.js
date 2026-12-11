import React, { useEffect, useMemo, useState } from "react";
import { View, Text, TextInput, ScrollView, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RecipeImage, RoundButton, Chip } from "../components/UI/kit";
import { fetchAllRecipesWithCategories } from "../util/database";
import { addItem, removeItem, resolveItems, setServings } from "../util/cookItems";
import { buildTracks, kitchenTotal } from "../util/cookSession";
import { usePrefs } from "../util/prefs";
import { normalizeRecipe, timeLabel } from "../util/recipeUtils";
import { C, F, SCREEN_PAD } from "../constants/theme";

// Servings stepper, same look as the cooking day picker.
function Stepper({ value, onDec, onInc, label }) {
  return (
    <View style={styles.stepper}>
      <TouchableOpacity accessibilityLabel={`הפחתת ${label}`} style={[styles.stepBtn, { backgroundColor: C.chip }]} onPress={onDec}>
        <Ionicons name="remove" size={16} color={C.ink} />
      </TouchableOpacity>
      <Text style={styles.stepValue}>{value}</Text>
      <TouchableOpacity accessibilityLabel={`הוספת ${label}`} style={[styles.stepBtn, { backgroundColor: C.ink }]} onPress={onInc}>
        <Ionicons name="add" size={16} color={C.white} />
      </TouchableOpacity>
    </View>
  );
}

/**
 * "מבשלים עכשיו": pick recipes (each with its own servings) and go straight to
 * the cooking plan. No dates and no meals. Navigates to CookTogether { dishes }.
 */
export default function QuickCookScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { kitchen } = usePrefs();
  const [recipes, setRecipes] = useState([]);
  const [items, setItems] = useState([]); // [{ id, servings }]
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(null);

  useEffect(() => {
    let live = true;
    fetchAllRecipesWithCategories().then((rows) => live && setRecipes((rows || []).map(normalizeRecipe)));
    return () => {
      live = false;
    };
  }, []);

  const categories = useMemo(() => {
    const counts = {};
    recipes.forEach((r) => r.cat.forEach((c) => (counts[c] = (counts[c] || 0) + 1)));
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [recipes]);
  const shown = useMemo(() => {
    const q = query.trim();
    return recipes.filter((r) => (!category || r.cat.includes(category)) && (!q || r.title.includes(q)));
  }, [recipes, query, category]);
  // The same kitchen time as the plan screen will show.
  const minutes = useMemo(
    () => kitchenTotal(buildTracks(resolveItems(items, recipes)), kitchen),
    [items, recipes, kitchen]
  );

  const n = items.length;
  const change = (id, servings) =>
    setItems((cur) => (servings < 1 ? removeItem(cur, id) : setServings(cur, id, servings)));

  return (
    <View style={styles.root}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 10, paddingBottom: 150 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <RoundButton icon="arrow-forward" onPress={() => navigation.goBack()} style={{ alignSelf: "flex-start" }} />
        <View style={{ gap: 4 }}>
          <Text style={styles.title}>מבשלים עכשיו</Text>
          <Text style={styles.sub}>בוחרים מתכונים ומתחילים. בלי תאריכים ובלי חלוקה לארוחות.</Text>
        </View>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={C.ink} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder={`חיפוש ב־${recipes.length} מתכונים`}
            placeholderTextColor={C.faint}
            accessibilityLabel="חיפוש מתכון"
          />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.bleed}
          contentContainerStyle={{ paddingHorizontal: SCREEN_PAD, gap: 8 }}
        >
          <Chip label={`הכל ${recipes.length}`} on={!category} onPress={() => setCategory(null)} />
          {categories.map(([c, k]) => (
            <Chip key={c} label={`${c} ${k}`} on={category === c} onPress={() => setCategory(c)} />
          ))}
        </ScrollView>
        <View style={styles.list}>
          {shown.length === 0 && <Text style={styles.empty}>לא נמצאו מתכונים</Text>}
          {shown.map((r, i) => {
            const it = items.find((x) => x.id === r.id);
            const noSteps = r.steps.length === 0;
            return (
              <View
                key={r.id}
                style={[styles.row, i > 0 && styles.divider, it && { backgroundColor: C.accentSofter }, noSteps && { opacity: 0.55 }]}
              >
                <RecipeImage recipe={r} style={styles.thumb} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {r.title}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {[r.time ? timeLabel(r.time) : null, r.cat[0]].filter(Boolean).join(" · ")}
                  </Text>
                </View>
                {noSteps ? (
                  <Text style={styles.noSteps}>אין שלבים</Text>
                ) : it ? (
                  <View style={{ alignItems: "center", gap: 3 }}>
                    <Stepper
                      value={it.servings}
                      label={r.title}
                      onDec={() => change(r.id, it.servings - 1)}
                      onInc={() => change(r.id, it.servings + 1)}
                    />
                    <Text style={styles.portions}>{it.servings} מנות</Text>
                  </View>
                ) : (
                  <TouchableOpacity style={styles.addBtn} onPress={() => setItems((cur) => addItem(cur, r))}>
                    <Text style={styles.addBtnText}>+ בחירה</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: 14 + insets.bottom }]}>
        {n > 0 && (
          <Text style={styles.footNote}>
            {n} {n === 1 ? "מתכון" : "מתכונים"} · כ־{timeLabel(minutes)} במטבח
          </Text>
        )}
        <TouchableOpacity
          activeOpacity={0.9}
          disabled={!n}
          style={[styles.cta, { opacity: n ? 1 : 0.4 }]}
          onPress={() => navigation.navigate("CookTogether", { dishes: items })}
        >
          <Text style={styles.ctaText}>{n ? "לתוכנית" : "בחרו לפחות מתכון אחד"}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.paper },
  content: { paddingHorizontal: SCREEN_PAD, gap: 14 },
  title: { fontFamily: F.display900, fontSize: 30, color: C.ink },
  sub: { fontFamily: F.body, fontSize: 14, lineHeight: 20, color: C.muted2 },
  searchBox: {
    height: 48,
    borderRadius: 14,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
  },
  searchInput: { flex: 1, fontFamily: F.body, fontSize: 15, color: C.ink, padding: 0, textAlign: "right" },
  bleed: { marginHorizontal: -SCREEN_PAD, flexGrow: 0 },
  list: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 18, overflow: "hidden" },
  empty: { fontFamily: F.body, fontSize: 14, color: C.muted, padding: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12 },
  divider: { borderTopWidth: 1, borderTopColor: C.line2 },
  thumb: { width: 46, height: 46, borderRadius: 12 },
  rowTitle: { fontFamily: F.semi, fontSize: 15, lineHeight: 19, color: C.ink },
  rowMeta: { fontFamily: F.body, fontSize: 12, color: C.muted },
  noSteps: { fontFamily: F.medium, fontSize: 12, color: C.muted },
  stepper: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepBtn: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  stepValue: { fontFamily: F.bold, fontSize: 17, color: C.ink, minWidth: 16, textAlign: "center" },
  portions: { fontFamily: F.medium, fontSize: 11, color: C.muted },
  addBtn: { height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: C.line4, justifyContent: "center" },
  addBtnText: { fontFamily: F.semi, fontSize: 13, color: C.ink },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 12,
    paddingHorizontal: SCREEN_PAD,
    gap: 8,
    backgroundColor: C.paper,
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  footNote: { fontFamily: F.medium, fontSize: 13, color: C.muted2, textAlign: "center" },
  cta: { height: 52, borderRadius: 16, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" },
  ctaText: { fontFamily: F.semi, fontSize: 15, color: C.white },
});
