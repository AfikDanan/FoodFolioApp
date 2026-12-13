import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, View, Text, ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useToast } from "../components/UI/kit";
import RecipeBrowser from "../components/RecipeBrowser";
import CookDateSheet from "../components/CookDateSheet";
import Button from "../components/UI/Button";
import { Glass, GlassButton } from "../components/UI/glass";
import { fetchAllRecipesWithCategories } from "../util/database";
import { addItem, removeItem, resolveItems } from "../util/cookItems";
import { mealForTime, mealShort, suggestForMeal } from "../util/mealSuggestions";
import { buildTracks } from "../util/cookSession";
import { sessionMinutes } from "../util/prepList";
import { getPrefs, usePrefs } from "../util/prefs";
import { count } from "../util/hebrew";
import { savePlannedCook } from "../util/planStore";
import { syncPlannedReminder } from "../util/reminders";
import { normalizeRecipe, relativeDay, timeLabel } from "../util/recipeUtils";
import { F, G, T, SCREEN_PAD } from "../constants/theme";
import { track } from "../util/telemetry";
import { EVENTS } from "../constants/telemetryEvents";

/**
 * "בחר מתכונים לבישול": pick one or more recipes, then cook now (CookTogether { dishes }) or pick a day
 * (saved as the planned cook shown on Home). Servings are changed on the plan screen.
 */
export default function QuickCookScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { kitchen, prepFirst } = usePrefs();
  const [rows, setRows] = useState([]); // database rows, what the browser filters
  const [recipes, setRecipes] = useState([]); // the same, normalized for cooking
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [items, setItems] = useState([]); // [{ id, servings }]
  const [dateOpen, setDateOpen] = useState(false);
  const backAfterClose = useRef(false);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setLoadError(false);
    fetchAllRecipesWithCategories()
      .then((list) => {
        if (!live) return;
        setRows(list || []);
        setRecipes((list || []).map(normalizeRecipe));
      })
      .catch(() => live && setLoadError(true))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [attempt]);

  const meal = mealForTime(new Date());
  // Recipes that suit this time of day: the first filter chip, selected when there are any.
  const suggested = useMemo(() => {
    const ids = suggestForMeal(recipes, meal, { date: new Date() }).map((r) => r.id);
    return { label: `✦ ${mealShort(meal)}`, ids };
  }, [recipes, meal]);
  const pickedIds = useMemo(() => new Set(items.map((x) => x.id)), [items]);
  const hasSteps = useMemo(() => new Set(recipes.filter((r) => r.steps.length > 0).map((r) => r.id)), [recipes]);
  // The same kitchen time as the plan screen will show.
  const minutes = useMemo(
    () => sessionMinutes(buildTracks(resolveItems(items, recipes)), kitchen, prepFirst),
    [items, recipes, kitchen, prepFirst]
  );

  const n = items.length;
  const toggle = (id) =>
    setItems((cur) => {
      if (cur.some((x) => x.id === id)) return removeItem(cur, id);
      const r = recipes.find((x) => x.id === id);
      return r && r.steps.length ? addItem(cur, r) : cur; // a recipe without steps cannot be cooked
    });

  // Saves the planned cook and returns to Home once the sheet (a native Modal) is gone.
  const savePlanned = async ({ date, day, finishBy }) => {
    const planned = { date, finishBy, items, at: Date.now() };
    try {
      await savePlannedCook(planned);
      track(EVENTS.feature_used, { feature: "plan_cook_day" });
    } catch {
      toast("לא הצלחנו לשמור. נסו שוב");
      return;
    }
    syncPlannedReminder({ planned, recipes, prefs: getPrefs() }).catch(() => {});
    toast(`נשמר ל${relativeDay(day)}`);
    backAfterClose.current = true;
    setDateOpen(false);
  };
  const sheetClosed = () => {
    if (!backAfterClose.current) return;
    backAfterClose.current = false;
    // something shared into the app may have opened over this screen: leave that one alone
    if (navigation.isFocused?.() !== false) navigation.goBack();
  };

  return (
    <View style={styles.root}>
      {/* fixed header outside the ScrollView; the ScrollView content holds only paddings and one body view (the layout that draws on Android) */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <GlassButton icon="arrow-forward" accessibilityLabel="חזרה" onPress={() => navigation.goBack()} style={{ alignSelf: "flex-start" }} />
        <Text style={styles.title}>בחר מתכונים לבישול</Text>
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 14, paddingBottom: 24 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.body}>
          {loading ? (
            <ActivityIndicator style={{ marginTop: 40 }} color={G.label2} accessibilityLabel="טוען מתכונים" />
          ) : loadError ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>לא הצלחנו לטעון את המתכונים</Text>
              <Button title="נסו שוב" style={styles.emptyBtn} onPress={() => setAttempt((a) => a + 1)} />
            </View>
          ) : recipes.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>עדיין אין מתכונים</Text>
              <Text style={styles.sub}>הוסיפו מתכון ראשון ונתחיל לבשל.</Text>
              <Button
                title="הוספת מתכון"
                style={styles.emptyBtn}
                onPress={() => navigation.navigate("AddRecipe", { start: "link", at: Date.now() })}
              />
            </View>
          ) : (
            <RecipeBrowser
              recipes={rows}
              picked={pickedIds}
              onTogglePick={toggle}
              pickable={(r) => hasSteps.has(r.id)}
              unpickableNote="אין שלבים"
              suggested={suggested}
              initial={{ suggested: true }}
            />
          )}
        </View>
      </ScrollView>

      {!loading && recipes.length > 0 && (
        <View style={[styles.footerWrap, { paddingBottom: 10 + insets.bottom }]} pointerEvents="box-none">
          <Glass variant="light" radius={32} style={styles.footer}>
            <Text style={styles.footNote}>
              {n === 0 ? "בחרו מתכון אחד או יותר" : `${n} ${n === 1 ? "מתכון" : "מתכונים"} · כ־${timeLabel(minutes)} במטבח`}
            </Text>
            {n > 0 && (
              <View style={styles.footBtns}>
                <Button
                  title="מבשלים עכשיו"
                  style={{ flex: 1 }}
                  onPress={() => navigation.navigate("CookTogether", { dishes: items })}
                />
                <Button title="בוחרים יום" variant="secondary" style={{ flex: 1 }} onPress={() => setDateOpen(true)} />
              </View>
            )}
          </Glass>
        </View>
      )}

      <CookDateSheet visible={dateOpen} totalMin={minutes} onClose={() => setDateOpen(false)} onClosed={sheetClosed} onSave={savePlanned} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.bg },
  header: { paddingHorizontal: SCREEN_PAD, gap: 14 },
  body: { paddingHorizontal: SCREEN_PAD, gap: 14 },
  title: { ...T.largeTitle },
  sub: { ...T.subhead },
  emptyState: { alignItems: "center", gap: 10, marginTop: 48 },
  emptyTitle: { fontFamily: F.semi, fontSize: 20, color: G.label },
  emptyBtn: { height: 46, borderRadius: 23, marginTop: 6 },
  footerWrap: { paddingHorizontal: 12, paddingTop: 6 },
  footer: { padding: 12, gap: 8 },
  footBtns: { flexDirection: "row", gap: 8 },
  footNote: { fontFamily: F.medium, fontSize: 14, color: G.label2, textAlign: "center" },
});
