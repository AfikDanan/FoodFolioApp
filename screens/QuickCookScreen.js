import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, View, Text, TextInput, ScrollView, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RecipeImage } from "../components/UI/kit";
import { Glass, GlassButton, PressableScale } from "../components/UI/glass";
import { fetchAllRecipesWithCategories } from "../util/database";
import { addItem, removeItem, resolveItems, setServings } from "../util/cookItems";
import { buildTracks, kitchenTotal } from "../util/cookSession";
import { usePrefs } from "../util/prefs";
import { normalizeRecipe, timeLabel } from "../util/recipeUtils";
import { F, G, R, T, SCREEN_PAD } from "../constants/theme";

// Servings stepper: a quiet glass pair of circles.
function Stepper({ value, onDec, onInc, label }) {
  return (
    <View style={styles.stepper}>
      <PressableScale accessibilityLabel={`הפחתת ${label}`} style={[styles.stepBtn, { backgroundColor: G.fill }]} onPress={onDec}>
        <Ionicons name="remove" size={17} color={G.label} />
      </PressableScale>
      <Text style={styles.stepValue}>{value}</Text>
      <PressableScale accessibilityLabel={`הוספת ${label}`} style={[styles.stepBtn, { backgroundColor: G.label }]} onPress={onInc}>
        <Ionicons name="add" size={17} color={G.white} />
      </PressableScale>
    </View>
  );
}

// Category pill: dark when selected, plain text otherwise.
function Pill({ label, on, onPress }) {
  return (
    <PressableScale onPress={onPress} style={[styles.pill, on && { backgroundColor: G.label }]}>
      <Text style={[styles.pillText, on && { color: G.white }]}>{label}</Text>
    </PressableScale>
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
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [items, setItems] = useState([]); // [{ id, servings }]
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(null);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setLoadError(false);
    fetchAllRecipesWithCategories()
      .then((rows) => live && setRecipes((rows || []).map(normalizeRecipe)))
      .catch(() => live && setLoadError(true))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [attempt]);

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
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 10, paddingBottom: 24 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <GlassButton icon="arrow-forward" accessibilityLabel="חזרה" onPress={() => navigation.goBack()} style={{ alignSelf: "flex-start" }} />
        <View style={{ gap: 4 }}>
          <Text style={styles.title}>מבשלים עכשיו</Text>
          <Text style={styles.sub}>בוחרים מתכונים ומתחילים. בלי תאריכים ובלי חלוקה לארוחות.</Text>
        </View>
        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={G.label2} accessibilityLabel="טוען מתכונים" />
        ) : loadError ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>לא הצלחנו לטעון את המתכונים</Text>
            <PressableScale accessibilityLabel="נסו שוב" style={styles.emptyBtn} onPress={() => setAttempt((a) => a + 1)}>
              <Text style={styles.emptyBtnText}>נסו שוב</Text>
            </PressableScale>
          </View>
        ) : recipes.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>עדיין אין מתכונים</Text>
            <Text style={styles.sub}>הוסיפו מתכון ראשון ונתחיל לבשל.</Text>
            <PressableScale
              accessibilityLabel="הוספת מתכון"
              style={styles.emptyBtn}
              onPress={() => navigation.navigate("AddRecipe", { start: "link", at: Date.now() })}
            >
              <Text style={styles.emptyBtnText}>הוספת מתכון</Text>
            </PressableScale>
          </View>
        ) : (
          <>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={G.label2} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder={`חיפוש ב־${recipes.length} מתכונים`}
            placeholderTextColor={G.label3}
            accessibilityLabel="חיפוש מתכון"
          />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.bleed}
          contentContainerStyle={{ paddingHorizontal: SCREEN_PAD, gap: 8 }}
        >
          <Pill label={`הכל ${recipes.length}`} on={!category} onPress={() => setCategory(null)} />
          {categories.map(([c, k]) => (
            <Pill key={c} label={`${c} ${k}`} on={category === c} onPress={() => setCategory(c)} />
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
                style={[styles.row, i > 0 && styles.divider, it && { backgroundColor: G.accentSoft }, noSteps && { opacity: 0.55 }]}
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
                  <PressableScale style={styles.addBtn} onPress={() => setItems((cur) => addItem(cur, r))}>
                    <Text style={styles.addBtnText}>+ בחירה</Text>
                  </PressableScale>
                )}
              </View>
            );
          })}
        </View>
          </>
        )}
      </ScrollView>

      {!loading && recipes.length > 0 && (
      <View style={[styles.footerWrap, { paddingBottom: 10 + insets.bottom }]} pointerEvents="box-none">
        <Glass variant="light" radius={32} style={styles.footer}>
          {n > 0 && (
            <Text style={styles.footNote}>
              {n} {n === 1 ? "מתכון" : "מתכונים"} · כ־{timeLabel(minutes)} במטבח
            </Text>
          )}
          <PressableScale
            disabled={!n}
            accessibilityState={{ disabled: !n }}
            onPress={() => navigation.navigate("CookTogether", { dishes: items })}
            style={{ opacity: n ? 1 : 0.4 }}
          >
            <Glass variant="tint" radius={26} style={styles.cta}>
              <Text style={styles.ctaText}>{n ? "לתוכנית" : "בחרו לפחות מתכון אחד"}</Text>
            </Glass>
          </PressableScale>
        </Glass>
      </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.bg },
  content: { paddingHorizontal: SCREEN_PAD, gap: 14 },
  title: { ...T.largeTitle },
  sub: { ...T.subhead },
  searchBox: {
    height: 46,
    borderRadius: 23,
    backgroundColor: G.fill,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
  },
  searchInput: { flex: 1, fontFamily: F.body, fontSize: 16, color: G.label, padding: 0, textAlign: "right" },
  bleed: { marginHorizontal: -SCREEN_PAD, flexGrow: 0 },
  pill: { height: 40, paddingHorizontal: 18, borderRadius: 20, justifyContent: "center" },
  pillText: { fontFamily: F.semi, fontSize: 15, color: G.label2 },
  list: { backgroundColor: G.white, borderRadius: R.card, overflow: "hidden" },
  empty: { ...T.subhead, padding: 16 },
  emptyState: { alignItems: "center", gap: 10, marginTop: 48 },
  emptyTitle: { fontFamily: F.semi, fontSize: 20, color: G.label },
  emptyBtn: { height: 46, paddingHorizontal: 24, borderRadius: 23, backgroundColor: G.label, justifyContent: "center", marginTop: 6 },
  emptyBtnText: { fontFamily: F.semi, fontSize: 16, color: G.white },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 16 },
  divider: { borderTopWidth: 1, borderTopColor: G.sep },
  thumb: { width: 48, height: 48, borderRadius: 16 },
  rowTitle: { fontFamily: F.semi, fontSize: 17, lineHeight: 22, color: G.label },
  rowMeta: { ...T.footnote },
  noSteps: { ...T.footnote },
  stepper: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  stepValue: { fontFamily: F.bold, fontSize: 17, color: G.label, minWidth: 18, textAlign: "center" },
  portions: { fontFamily: F.medium, fontSize: 11, color: G.label2 },
  addBtn: { height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: G.accentSoft, justifyContent: "center" },
  addBtnText: { fontFamily: F.semi, fontSize: 14, color: G.accent },
  footerWrap: { paddingHorizontal: 12, paddingTop: 6 },
  footer: { padding: 12, gap: 8 },
  footNote: { fontFamily: F.semi, fontSize: 14, color: G.label, textAlign: "center" },
  cta: { height: 52, alignItems: "center", justifyContent: "center" },
  ctaText: { fontFamily: F.semi, fontSize: 17, color: G.white },
});
