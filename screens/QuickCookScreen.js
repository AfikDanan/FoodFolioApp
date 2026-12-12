import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, View, Text, TextInput, ScrollView, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RecipeImage } from "../components/UI/kit";
import { Glass, GlassButton, PressableScale } from "../components/UI/glass";
import { fetchAllRecipesWithCategories } from "../util/database";
import { addItem, removeItem, resolveItems } from "../util/cookItems";
import { mealForTime, mealShort, suggestForMeal } from "../util/mealSuggestions";
import { buildTracks, kitchenTotal } from "../util/cookSession";
import { usePrefs } from "../util/prefs";
import { normalizeRecipe, timeLabel } from "../util/recipeUtils";
import { F, G, R, T, SCREEN_PAD } from "../constants/theme";

// Round selection mark: filled dark green with a check, or an empty grey ring.
function Check({ on }) {
  return (
    <View style={[styles.chk, on && styles.chkOn]}>
      {on && <Ionicons name="checkmark" size={15} color={G.white} />}
    </View>
  );
}

/**
 * "מה מבשלים?": pick recipes and go straight to the cooking plan. No dates and
 * no meals; servings are changed on the plan screen. Navigates to CookTogether { dishes }.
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

  const meal = mealForTime(new Date());
  const q = query.trim();
  // Suggestions for this time of day first, then the rest. Searching shows one list.
  const { suggested, rest, found } = useMemo(() => {
    const top = suggestForMeal(recipes, meal, { date: new Date() });
    const ids = new Set(top.map((r) => r.id));
    return {
      suggested: top,
      rest: recipes.filter((r) => !ids.has(r.id)),
      found: recipes.filter((r) => r.title.includes(q)),
    };
  }, [recipes, meal, q]);
  // The same kitchen time as the plan screen will show.
  const minutes = useMemo(
    () => kitchenTotal(buildTracks(resolveItems(items, recipes)), kitchen),
    [items, recipes, kitchen]
  );

  const n = items.length;
  const toggle = (r) => setItems((cur) => (cur.some((x) => x.id === r.id) ? removeItem(cur, r.id) : addItem(cur, r)));

  const renderGroup = (list) => (
    <View style={styles.list}>
      {list.map((r, i) => {
        const on = items.some((x) => x.id === r.id);
        const noSteps = r.steps.length === 0;
        const meta = [r.time ? timeLabel(r.time) : null, noSteps ? "אין שלבים" : r.servings ? `${r.servings} מנות` : null]
          .filter(Boolean)
          .join(" · ");
        return (
          <PressableScale
            key={r.id}
            scaleTo={0.98}
            disabled={noSteps}
            accessibilityRole="button"
            accessibilityLabel={r.title}
            accessibilityState={{ selected: on, disabled: noSteps }}
            style={[styles.row, i > 0 && styles.divider, noSteps && { opacity: 0.55 }]}
            onPress={() => toggle(r)}
          >
            <RecipeImage recipe={r} style={styles.thumb} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {r.title}
              </Text>
              <Text style={styles.rowMeta} numberOfLines={1}>
                {meta}
              </Text>
            </View>
            {!noSteps && <Check on={on} />}
          </PressableScale>
        );
      })}
    </View>
  );

  return (
    <View style={styles.root}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 10, paddingBottom: 24 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <GlassButton icon="arrow-forward" accessibilityLabel="חזרה" onPress={() => navigation.goBack()} style={{ alignSelf: "flex-start" }} />
        <Text style={styles.title}>מה מבשלים?</Text>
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
            placeholder="חיפוש"
            placeholderTextColor={G.label3}
            accessibilityLabel="חיפוש מתכון"
          />
        </View>
        {q ? (
          found.length ? renderGroup(found) : <Text style={styles.empty}>לא נמצאו מתכונים</Text>
        ) : (
          <>
            <Text style={styles.section}>{mealShort(meal)}</Text>
            {renderGroup(suggested)}
            {rest.length > 0 && (
              <>
                <Text style={styles.section}>כל המתכונים</Text>
                {renderGroup(rest)}
              </>
            )}
          </>
        )}
          </>
        )}
      </ScrollView>

      {!loading && recipes.length > 0 && (
      <View style={[styles.footerWrap, { paddingBottom: 10 + insets.bottom }]} pointerEvents="box-none">
        <Glass variant="light" radius={32} style={styles.footer}>
          <Text style={styles.footNote}>
            {n === 0 ? "לא נבחרו מתכונים" : `${n} ${n === 1 ? "מתכון" : "מתכונים"} · כ־${timeLabel(minutes)} במטבח`}
          </Text>
          <PressableScale
            disabled={!n}
            accessibilityRole="button"
            accessibilityState={{ disabled: !n }}
            onPress={() => navigation.navigate("CookTogether", { dishes: items })}
            style={[styles.cta, { opacity: n ? 1 : 0.4 }]}
          >
            <Text style={styles.ctaText}>המשך לתוכנית</Text>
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
  section: { fontFamily: F.semi, fontSize: 15, color: G.label2, marginHorizontal: 4, marginBottom: -6 },
  chk: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: G.label3, alignItems: "center", justifyContent: "center" },
  chkOn: { backgroundColor: G.accent, borderColor: G.accent },
  footerWrap: { paddingHorizontal: 12, paddingTop: 6 },
  footer: { padding: 12, gap: 8 },
  footNote: { fontFamily: F.medium, fontSize: 14, color: G.label2, textAlign: "center" },
  cta: { height: 52, borderRadius: 26, backgroundColor: G.label, alignItems: "center", justifyContent: "center" },
  ctaText: { fontFamily: F.semi, fontSize: 17, color: G.white },
});
