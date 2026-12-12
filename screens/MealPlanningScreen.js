import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, Dimensions, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchAllRecipesWithCategories } from "../util/database";
import { RecipeImage, useToast } from "../components/UI/kit";
import { GlassButton, GlassSheet, PressableScale } from "../components/UI/glass";
import RecipePickerSheet from "../components/RecipePickerSheet";
import AutoFillSheet, { DEFAULT_FILL_OPTIONS } from "../components/AutoFillSheet";
import BatchCooking from "../components/BatchCooking";
import { addToShoppingList, recipeToShoppingItems } from "../util/shopping";
import { generateFill, slotKey } from "../util/planner";
import { useMeals } from "../util/mealSettings";
import { getPrefs } from "../util/prefs";
import { syncDayReminder } from "../util/reminders";
import { clockOf } from "../util/kitchen";
import { loadPlan, savePlan, loadCookSession, saveCookSession } from "../util/planStore";
import { dateKey, dayName, normalizeRecipe, nextDays, shortDate } from "../util/recipeUtils";
import { C, F, G, R, T, SCREEN_PAD, useTabBarSpace } from "../constants/theme";

const dayLabel = (date, index) => (index === 1 ? "מחר" : dayName(date));

const omit = (obj, key) => {
  const next = { ...obj };
  delete next[key];
  return next;
};

function MealPlanningScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const tabSpace = useTabBarSpace();
  const meals = useMeals();
  const days = useMemo(() => nextDays(7), []);
  const [mode, setMode] = useState("daily");
  const [recipes, setRecipes] = useState([]);
  const [plan, setPlan] = useState({}); // { "YYYY-MM-DD|meal": recipeId }
  const [prep, setPrep] = useState({}); // { key: "fridge" | "freeze" }
  const [session, setSession] = useState(null); // the saved cooking day
  const [review, setReview] = useState(null); // { before, beforePrep, suggested, seed }
  const [picker, setPicker] = useState(null);
  const [fillOpen, setFillOpen] = useState(false);
  const [fillOptions, setFillOptions] = useState(DEFAULT_FILL_OPTIONS);

  const load = useCallback(async () => {
    const [rows, stored, cook] = await Promise.all([
      fetchAllRecipesWithCategories(),
      loadPlan(),
      loadCookSession(),
    ]);
    setRecipes((rows || []).map(normalizeRecipe));
    setPlan(stored.plan);
    setPrep(stored.prep);
    setSession(cook);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Home's AI card opens the sheet here.
  const fillToken = route.params?.openAutoFill;
  useEffect(() => {
    if (fillToken) {
      setMode("daily");
      setFillOpen(true);
    }
  }, [fillToken]);

  // Home's cooking-day card opens the cooking day here.
  const cookToken = route.params?.openCookDay;
  useEffect(() => {
    if (cookToken) setMode("prep");
  }, [cookToken]);

  const byId = (id) => recipes.find((r) => r.id === id);
  const inWeek = (key) => days.some((d) => key.startsWith(dateKey(d)));
  const slotsInWeek = 7 * meals.length;
  // Batch cooking needs a lunch or a dinner to cover.
  const canBatch = meals.includes("צהריים") || meals.includes("ערב");
  const isEnabled = (key) => meals.includes(key.split("|")[1]);
  const planned = Object.keys(plan).filter(
    (k) => inWeek(k) && isEnabled(k) && byId(plan[k])
  ).length;
  const emptyCount = slotsInWeek - planned;

  const commit = (nextPlan, nextPrep) => {
    setPlan(nextPlan);
    setPrep(nextPrep);
    savePlan(nextPlan, nextPrep);
  };

  const assign = (recipe) => {
    const { key, meal } = picker;
    setPicker(null);
    commit({ ...plan, [key]: recipe.id }, omit(prep, key));
    toast(`${recipe.title} שובץ ל${meal}`);
  };

  const remove = (key) => commit(omit(plan, key), omit(prep, key));

  const runFill = (seed, base = { plan, prep }) => {
    const { plan: filled, suggested } = generateFill({
      recipes,
      plan: base.plan,
      days,
      options: fillOptions,
      seed,
      meals,
    });
    commit(filled, base.prep);
    setReview({ before: base.plan, beforePrep: base.prep, suggested, seed });
    setFillOpen(false);
    setMode("daily");
  };

  const retry = () => runFill(review.seed + 1, { plan: review.before, prep: review.beforePrep });
  const undo = () => {
    commit(review.before, review.beforePrep);
    setReview(null);
  };

  const buildShoppingList = async () => {
    const keys = Object.keys(plan).filter((k) => inWeek(k) && isEnabled(k) && byId(plan[k]));
    if (!keys.length) return;
    await addToShoppingList(keys.flatMap((k) => recipeToShoppingItems(byId(plan[k]).row)));
    setReview(null);
    toast(`נוספו מרכיבים מ־${keys.length} ארוחות, ממוזגים לפי מוצר`);
    navigation.navigate("Shopping List");
  };

  // Saves the cooking day. Meals an earlier version of it filled are cleared first.
  const applyBatch = async ({ plan: batchPlan, prep: batchPrep, session: next }, { cookingNow = false } = {}) => {
    const basePlan = { ...plan };
    const basePrep = { ...prep };
    for (const key of session?.slots || []) {
      delete basePlan[key];
      delete basePrep[key];
    }
    commit({ ...basePlan, ...batchPlan }, { ...basePrep, ...batchPrep });
    setReview(null); // the batch replaces any pending suggestions
    const saved = await saveCookSession(next);
    setSession(saved);
    setMode("daily");
    toast(`יום הבישול נשמר, ${Object.keys(batchPlan).length} ארוחות שובצו בלוח`);
    // Remind me when to start (not when cooking right now: that cancels it).
    const at = await syncDayReminder({ session: saved, recipes, prefs: getPrefs(), cookingNow });
    if (at) toast(`נזכיר לך ב־${clockOf(at)} להתחיל לבשל`);
  };

  // params: { picks, people, finishBy, date, fromCookDay } from the cooking day.
  // The sheet is a native Modal (its own window above the navigator): navigate only once it is gone (see sheetClosed).
  const pendingCook = useRef(null);
  const cookNow = (params) => {
    pendingCook.current = params;
    setMode("daily");
  };
  // reopening the sheet during the fade-out cancels the pending cook so it can't fire on a later, unrelated close
  useEffect(() => {
    if (mode === "prep") pendingCook.current = null;
  }, [mode]);
  const sheetClosed = () => {
    const params = pendingCook.current;
    pendingCook.current = null;
    if (params) navigation.navigate("CookTogether", { fromCookDay: true, ...params });
  };

  // The cooking-day sheet stays open (leaving it would unmount BatchCooking and lose the unsaved plan), so the
  // confirmation has no "לקניות" button; the list is reachable from the tab once the sheet is closed.
  const batchShopping = async (items) => {
    // resolves true when the items were added, false (with an error toast) when not
    try {
      await addToShoppingList(items);
    } catch {
      toast("לא הצלחנו להוסיף לרשימת הקניות");
      return false;
    }
    toast("המרכיבים נוספו לרשימת הקניות");
    return true;
  };

  const reviewCount = review ? Object.keys(review.suggested).length : 0;

  return (
    <View style={styles.root}>
      <View style={[styles.head, { paddingTop: insets.top + 10 }]}>
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.title}>השבוע</Text>
            <Text style={styles.subtitle}>
              {shortDate(days[0])}–{shortDate(days[6])} · {planned} מתוך {slotsInWeek} ארוחות
            </Text>
          </View>
          <View style={styles.headBtns}>
            <GlassButton size="sm" icon="flame-outline" label="מבשלים עכשיו" onPress={() => navigation.navigate("QuickCook")} />
            {mode === "daily" && (
              <GlassButton size="sm" variant="tint" label="✦ מילוי אוטומטי" onPress={() => setFillOpen(true)} />
            )}
          </View>
        </View>
        {canBatch && (
          <View style={styles.segTrack}>
            {[
              { key: "daily", label: "לפי ימים", icon: "calendar-outline" },
              { key: "prep", label: "יום בישול", icon: "flame-outline" },
            ].map((o) => {
              const on = (mode === "prep" ? "prep" : "daily") === o.key;
              return (
                <PressableScale
                  key={o.key}
                  scaleTo={0.97}
                  accessibilityState={{ selected: on }}
                  onPress={() => setMode(o.key)}
                  style={[styles.seg, on && styles.segOn]}
                >
                  <Ionicons name={o.icon} size={16} color={on ? G.label : G.label2} />
                  <Text style={[styles.segText, { color: on ? G.label : G.label2 }]}>{o.label}</Text>
                </PressableScale>
              );
            })}
          </View>
        )}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingBottom: tabSpace + 80 }]}
        showsVerticalScrollIndicator={false}
      >
        {review && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              ✦ שובצו {reviewCount} ארוחות מתוך המתכונים שלך. המסומנות במסגרת הן ההצעות.
            </Text>
            <View style={styles.bannerBtns}>
              <TouchableOpacity style={styles.bLight} onPress={() => setReview(null)}>
                <Text style={styles.bLightText}>אישור</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.bOutline} onPress={retry}>
                <Text style={styles.bOutlineText}>הצעה אחרת</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.bText} onPress={undo}>
                <Text style={styles.bTextText}>ביטול</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {days.map((date, i) => (
          <View key={dateKey(date)} style={[styles.dayCard, i === 0 && styles.today]}>
            <View style={styles.dayHeader}>
              <Text style={styles.dayName}>{dayLabel(date, i)}</Text>
              <Text style={styles.dayDate}>{shortDate(date)}</Text>
              {i === 0 && (
                <View style={styles.todayBadge}>
                  <Text style={styles.todayBadgeText}>היום</Text>
                </View>
              )}
              {session?.date === dateKey(date) && (
                <View style={styles.cookBadge}>
                  <Ionicons name="flame" size={12} color={C.white} />
                  <Text style={styles.cookBadgeText}>יום בישול</Text>
                </View>
              )}
            </View>
            {meals.map((meal) => {
              const key = slotKey(date, meal);
              const r = byId(plan[key]);
              const ai = !!review?.suggested[key];
              const tag = prep[key];
              return (
                <View key={meal} style={styles.slotRow}>
                  <Text style={styles.mealLabel}>{meal}</Text>
                  {r ? (
                    <>
                      <TouchableOpacity
                        activeOpacity={0.7}
                        style={[
                          styles.filled,
                          ai && { borderWidth: 1.5, borderColor: G.accent, backgroundColor: G.accentSoft },
                        ]}
                        onPress={() => navigation.navigate("RecipeDisplay", { recipeId: r.id })}
                      >
                        <RecipeImage recipe={r} style={styles.thumb} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.filledTitle} numberOfLines={1}>
                            {r.title}
                          </Text>
                          {!!tag && <Text style={styles.prepText}>{tag === "freeze" ? "מהמקפיא" : "מוכן מראש"}</Text>}
                        </View>
                        {ai && <Text style={styles.sparkle}>✦</Text>}
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.remove} onPress={() => remove(key)} accessibilityLabel="הסרה">
                        <Ionicons name="close" size={18} color={G.label3} />
                      </TouchableOpacity>
                    </>
                  ) : (
                    <TouchableOpacity
                      activeOpacity={0.7}
                      style={styles.emptySlot}
                      onPress={() =>
                        setPicker({
                          key,
                          meal,
                          label: `${meal} · ${i === 0 ? "היום" : dayName(date)}`,
                        })
                      }
                    >
                      <Ionicons name="add" size={18} color={G.accent} />
                      <Text style={styles.emptyText}>הוספה</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </View>
        ))}
      </ScrollView>

      <View style={[styles.ctaWrap, { bottom: tabSpace }]} pointerEvents="box-none">
        <GlassButton
          variant="tint"
          size="lg"
          icon="cart-outline"
          label={`רשימת קניות מ־${planned} ארוחות`}
          style={!planned && { opacity: 0.45 }}
          onPress={buildShoppingList}
        />
      </View>

      <GlassSheet
        visible={mode === "prep" && canBatch}
        onClose={() => setMode("daily")}
        onClosed={sheetClosed}
        style={{ height: Dimensions.get("window").height * 0.9 }}
      >
        <BatchCooking
          recipes={recipes}
          session={session}
          onSave={applyBatch}
          onCookNow={cookNow}
          onShopping={batchShopping}
          toast={toast}
          meals={meals}
          onClose={() => setMode("daily")}
        />
      </GlassSheet>

      <RecipePickerSheet
        visible={!!picker}
        title={picker?.label || ""}
        recipes={recipes.map((r) => ({ ...r.row, id: r.id }))}
        onPick={(row) => assign(byId(row.id))}
        onClose={() => setPicker(null)}
      />
      <AutoFillSheet
        visible={fillOpen}
        onClose={() => setFillOpen(false)}
        recipeCount={recipes.length}
        emptyCount={emptyCount}
        options={fillOptions}
        onChange={setFillOptions}
        onGenerate={() => runFill((review?.seed ?? 0) + (emptyCount ? 0 : 1))}
      />
    </View>
  );
}

export default MealPlanningScreen;

const SHADOW = { shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 3, elevation: 1 };

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.bg },
  head: { paddingHorizontal: SCREEN_PAD, gap: 14, paddingBottom: 14 },
  titleRow: { gap: 12 },
  title: { ...T.largeTitle },
  subtitle: { ...T.subhead, fontSize: 14 },
  headBtns: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  segTrack: { flexDirection: "row", padding: 3, borderRadius: 22, backgroundColor: G.fill },
  seg: { flex: 1, height: 38, borderRadius: 19, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  segOn: { backgroundColor: G.white, ...SHADOW },
  segText: { fontFamily: F.semi, fontSize: 14 },
  content: { paddingHorizontal: SCREEN_PAD, gap: 14 },
  banner: { backgroundColor: G.label, borderRadius: R.card, paddingVertical: 14, paddingHorizontal: 16, gap: 12 },
  bannerText: { fontFamily: F.medium, fontSize: 14, lineHeight: 20, color: C.white },
  bannerBtns: { flexDirection: "row", gap: 8 },
  bLight: { height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: C.card, justifyContent: "center" },
  bLightText: { fontFamily: F.semi, fontSize: 13, color: C.ink },
  bOutline: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    justifyContent: "center",
  },
  bOutlineText: { fontFamily: F.semi, fontSize: 13, color: C.white },
  bText: { height: 34, paddingHorizontal: 14, justifyContent: "center" },
  bTextText: { fontFamily: F.semi, fontSize: 13, color: "rgba(255,255,255,0.75)" },
  dayCard: { backgroundColor: G.white, borderRadius: R.card, overflow: "hidden", paddingBottom: 6 },
  today: { borderWidth: 1.5, borderColor: G.accent },
  dayHeader: { flexDirection: "row", alignItems: "baseline", gap: 8, paddingTop: 14, paddingHorizontal: 16, paddingBottom: 6 },
  dayName: { fontFamily: F.bold, fontSize: 18, color: G.label },
  dayDate: { ...T.footnote },
  todayBadge: { backgroundColor: G.accentSoft, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  todayBadgeText: { fontFamily: F.semi, fontSize: 11, color: G.accent },
  cookBadge: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: G.label, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  cookBadgeText: { fontFamily: F.semi, fontSize: 11, color: C.white },
  slotRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, paddingStart: 16, paddingEnd: 10 },
  mealLabel: { width: 58, fontFamily: F.medium, fontSize: 13, color: G.label2 },
  filled: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 4, borderRadius: 16, minWidth: 0, borderWidth: 1.5, borderColor: "transparent" },
  thumb: { width: 36, height: 36, borderRadius: 11 },
  filledTitle: { fontFamily: F.semi, fontSize: 15, color: G.label },
  sparkle: { color: G.accent, fontSize: 13 },
  prepText: { ...T.footnote, fontSize: 12 },
  remove: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  emptySlot: { flex: 1, height: 44, borderRadius: 22, backgroundColor: G.fill, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 14 },
  emptyText: { fontFamily: F.semi, fontSize: 14, color: G.accent },
  ctaWrap: { position: "absolute", left: 0, right: 0, paddingHorizontal: SCREEN_PAD },
});
