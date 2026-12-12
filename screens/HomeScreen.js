import React, { useCallback, useMemo, useState } from "react";
import { View, Text, ScrollView, StyleSheet, Pressable, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchAllRecipesWithCategories } from "../util/database";
import { RecipeImage, useToast } from "../components/UI/kit";
import { Glass, GlassButton, PressableScale } from "../components/UI/glass";
import RecipePickerSheet from "../components/RecipePickerSheet";
import { slotKey } from "../util/planner";
import { useMeals } from "../util/mealSettings";
import { loadPlan, savePlan, loadCookSession } from "../util/planStore";
import { loadShoppingList } from "../util/shopping";
import { buildTracks, kitchenTotal } from "../util/cookSession";
import { getPrefs } from "../util/prefs";
import { startLine } from "../util/kitchen";
import { dateKey, dayName, greeting, longDate, nextDays, normalizeRecipe, timeLabel } from "../util/recipeUtils";
import { F, G, R, T, useTabBarSpace } from "../constants/theme";

const DAY_LETTERS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
const PAD = 16;
const HERO_H = 470;

const meta = (r) => [r.time ? timeLabel(r.time) : null, r.cat[0]].filter(Boolean).join(" · ");

function HomeScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const focused = useIsFocused();
  const topInset = Math.max(insets.top, 44);
  const toast = useToast();
  const meals = useMeals();
  // The hero card is dinner when it is part of the day, else the last meal of the day.
  const heroMeal = meals.includes("ערב") ? "ערב" : meals[meals.length - 1];
  const [recipes, setRecipes] = useState([]);
  const [plan, setPlan] = useState({});
  const [prep, setPrep] = useState({});
  const [pickerMeal, setPickerMeal] = useState(null);
  const [session, setSession] = useState(null);
  const [shop, setShop] = useState({ done: 0, total: 0 });
  const today = new Date();
  const week = useMemo(() => nextDays(7), []);
  const todayKey = dateKey(today);

  const load = useCallback(async () => {
    const [rows, stored, cook, list] = await Promise.all([
      fetchAllRecipesWithCategories(),
      loadPlan(),
      loadCookSession(),
      loadShoppingList(),
    ]);
    setRecipes((rows || []).map(normalizeRecipe));
    setPlan(stored.plan);
    setPrep(stored.prep);
    setSession(cook);
    setShop({ done: list.filter((i) => i.checked).length, total: list.length });
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const byId = (id) => recipes.find((r) => r.id === id);
  const openRecipe = (r) => navigation.navigate("RecipeDisplay", { recipeId: r.id });
  const slot = (meal) => byId(plan[slotKey(today, meal)]);
  const dinner = slot(heroMeal);
  const recent = [...recipes].sort((a, b) => b.id - a.id).slice(0, 6);
  const filled = nextDays(7).reduce(
    (n, d) => n + meals.filter((m) => byId(plan[slotKey(d, m)])).length,
    0
  );
  const emptySlots = 7 * meals.length - filled;

  // The saved cooking day: its dishes, and how long it takes in the kitchen.
  const cook = useMemo(() => {
    if (!session || session.date < todayKey) return null;
    // Recipes without steps cannot be cooked together, so they are not counted.
    const dishes = Object.entries(session.picks)
      .map(([id, k]) => ({ r: recipes.find((x) => x.id === Number(id)), k }))
      .filter((x) => x.r && x.r.steps.length > 0);
    if (!dishes.length) return null;
    const tracks = buildTracks(
      dishes.map((x) => ({ r: x.r, factor: (x.k * session.people) / x.r.servings }))
    );
    const meals = dishes.reduce((n, x) => n + x.k, 0);
    const minutes = kitchenTotal(tracks, getPrefs().kitchen);
    return {
      // "start at HH:MM to finish by HH:MM", only when a finish time was set.
      startText: startLine({ totalMin: minutes, date: session.date, finishBy: session.finishBy }),
      dishes,
      meals,
      minutes,
      today: session.date === todayKey,
      when: session.date === todayKey ? "היום" : dayName(new Date(session.date + "T00:00:00")),
      tomorrow: session.date === dateKey(week[1]),
    };
  }, [session, recipes, todayKey, week]); // eslint-disable-line react-hooks/exhaustive-deps

  const startCooking = () =>
    navigation.navigate("CookTogether", {
      picks: session.picks,
      people: session.people,
      finishBy: session.finishBy,
      date: session.date,
      fromCookDay: true,
    });
  const openCookDay = () => navigation.navigate("Meal Plan", { openCookDay: Date.now() });

  const assign = (recipe, meal) => {
    const key = slotKey(today, meal);
    const nextPlan = { ...plan, [key]: recipe.id };
    const nextPrep = { ...prep };
    delete nextPrep[key];
    setPlan(nextPlan);
    setPrep(nextPrep);
    savePlan(nextPlan, nextPrep);
    toast(`${recipe.title} שובץ ל${meal}`);
  };

  // "✦ הציעו לי": a main dish that is not already somewhere in the plan.
  const suggestDinner = () => {
    const used = new Set(Object.values(plan));
    const mains = recipes.filter((r) => r.cat.includes("עיקריות"));
    const pool = mains.length ? mains : recipes;
    const pick = pool.find((r) => !used.has(r.id)) || pool[0];
    if (pick) assign(pick, heroMeal);
  };

  const dinnerMeta = dinner
    ? [timeLabel(dinner.time) || null, `${dinner.servings} מנות`].filter(Boolean).join(" · ")
    : "";
  const heroLabel = heroMeal === "ערב" ? "הערב" : `היום · ${heroMeal}`;

  return (
    <View style={styles.root}>
      {focused && <StatusBar style="light" />}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: tabSpace }}
        showsVerticalScrollIndicator={false}
      >
        {/* Full-bleed hero */}
        <RecipeImage recipe={dinner?.row} style={styles.hero}>
          {!dinner && (
            <LinearGradient colors={["#3f5a4a", "#24362c", "#141a16"]} style={StyleSheet.absoluteFill} />
          )}
          {dinner && (
            <Pressable
              style={StyleSheet.absoluteFill}
              accessibilityLabel={dinner.title}
              onPress={() => openRecipe(dinner)}
            />
          )}
          <LinearGradient
            pointerEvents="none"
            colors={["rgba(0,0,0,0.62)", "rgba(0,0,0,0.25)", "rgba(0,0,0,0)", "rgba(0,0,0,0.5)"]}
            locations={[0, 0.38, 0.55, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.topButtons, { top: topInset + 12 }]} pointerEvents="box-none">
            <GlassButton
              icon="search"
              variant="clear"
              accessibilityLabel={`חיפוש ב־${recipes.length} מתכונים`}
              onPress={() => navigation.navigate("All Recipes", { focusSearch: Date.now() })}
            />
            <GlassButton
              icon="settings-outline"
              variant="clear"
              accessibilityLabel="הגדרות"
              onPress={() => navigation.navigate("Settings")}
            />
          </View>
          <View style={[styles.titleBlock, { top: topInset + 68 }]} pointerEvents="none">
            <Text style={styles.heroDate}>{longDate(today)}</Text>
            <Text style={styles.heroTitle}>{greeting()}</Text>
          </View>

          <Glass variant="darkGlass" radius={30} style={styles.panel}>
            <Text style={styles.panelKicker}>
              {dinner ? heroLabel : "מה אוכלים היום?"}
            </Text>
            {dinner ? (
              <>
                <Text style={styles.panelTitle} numberOfLines={2}>
                  {dinner.title}
                </Text>
                <View style={styles.panelRow}>
                  <PressableScale
                    style={styles.startBtn}
                    accessibilityLabel="מתחילים לבשל"
                    onPress={() => navigation.navigate("CookingMode", { recipeId: dinner.id })}
                  >
                    <Glass variant="light" radius={22} style={styles.startGlass}>
                      <Ionicons name="flame" size={16} color="#E07A2E" />
                      <Text style={styles.startText}>מתחילים לבשל</Text>
                    </Glass>
                  </PressableScale>
                  <Text style={styles.panelMeta}>{dinnerMeta}</Text>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.panelTitle}>
                  {heroMeal === "ערב" ? "עוד לא הוחלט מה אוכלים הערב" : `עוד לא הוחלט מה אוכלים ב${heroMeal}`}
                </Text>
                <View style={styles.panelRow}>
                  {recipes.length > 0 && (
                    <PressableScale style={styles.startBtn} onPress={suggestDinner}>
                      <Glass variant="light" radius={22} style={styles.startGlass}>
                        <Text style={styles.startText}>✦ הציעו לי</Text>
                      </Glass>
                    </PressableScale>
                  )}
                  <PressableScale style={styles.startBtn} onPress={() => setPickerMeal(heroMeal)}>
                    <Glass variant="clear" radius={22} style={styles.startGlass}>
                      <Text style={[styles.startText, { color: "#fff" }]}>אבחר לבד</Text>
                    </Glass>
                  </PressableScale>
                </View>
              </>
            )}
          </Glass>
        </RecipeImage>

        <View style={styles.body}>
          {/* Week strip */}
          <View style={styles.sectionRow}>
            <Text style={T.title3}>השבוע</Text>
            <PressableScale onPress={() => navigation.navigate("Meal Plan")}>
              <Text style={styles.link}>לוח השבוע</Text>
            </PressableScale>
          </View>
          <View style={styles.weekRow}>
            {week.map((d, i) => {
              const planned = meals.filter((m) => byId(plan[slotKey(d, m)])).length;
              const isToday = i === 0;
              const isCook = session?.date === dateKey(d);
              return (
                <PressableScale
                  key={dateKey(d)}
                  accessibilityLabel={`${dayName(d)}, ${planned} מתוך ${meals.length} ארוחות מתוכננות${isCook ? ", יום בישול" : ""}`}
                  style={[styles.dayPill, isToday && styles.dayPillToday]}
                  onPress={() => navigation.navigate("Meal Plan")}
                >
                  <Text style={[styles.dayLetter, isToday && { color: "rgba(255,255,255,0.7)" }]}>
                    {DAY_LETTERS[d.getDay()]}
                  </Text>
                  <Text style={[styles.dayNum, isToday && { color: G.white, fontFamily: F.bold }]}>{d.getDate()}</Text>
                  {isCook ? (
                    <Ionicons name="flame" size={11} color={isToday ? "#5FD08F" : "#E07A2E"} />
                  ) : (
                    <View style={styles.pips}>
                      {planned > 0 ? (
                        <View style={[styles.pip, { backgroundColor: isToday ? "#5FD08F" : G.accent }]} />
                      ) : null}
                    </View>
                  )}
                </PressableScale>
              );
            })}
          </View>

          {/* Cooking day */}
          {cook?.today ? (
            <View style={styles.group}>
              <PressableScale style={styles.cookRow} onPress={openCookDay}>
                <View style={styles.flameTile}>
                  <Ionicons name="flame" size={24} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={T.bodyBold}>היום יום בישול</Text>
                  <Text style={styles.rowSub}>
                    {cook.dishes.length} מתכונים, {cook.meals} ארוחות לשבוע
                  </Text>
                </View>
                <Ionicons name="chevron-back" size={20} color={G.label3} />
              </PressableScale>
              <View style={styles.cookInfo}>
                <Text style={styles.rowSub} numberOfLines={2}>
                  {cook.dishes.slice(0, 4).map((x) => x.r.title).join(" · ")}
                </Text>
                <Text style={styles.rowSub}>כ־{timeLabel(cook.minutes)} במטבח, כשמבשלים הכל יחד</Text>
                {cook.startText && <Text style={styles.rowSub}>{cook.startText}</Text>}
                {shop.total > 0 && (
                  <Text style={styles.rowSub}>
                    {shop.done === shop.total
                      ? "הקניות הושלמו"
                      : `נותרו ${shop.total - shop.done} מוצרים ברשימת הקניות`}
                  </Text>
                )}
                <View style={styles.cookBtns}>
                  <PressableScale style={styles.cookStart} onPress={startCooking}>
                    <Ionicons name="flame" size={17} color="#fff" />
                    <Text style={styles.cookStartText}>מתחילים לבשל</Text>
                  </PressableScale>
                  <PressableScale style={styles.cookEdit} onPress={openCookDay}>
                    <Text style={styles.cookEditText}>עריכת התוכנית</Text>
                  </PressableScale>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.group}>
              <PressableScale style={styles.cookRow} onPress={openCookDay}>
                <View style={styles.flameTile}>
                  <Ionicons name="flame" size={24} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={T.bodyBold}>{cook ? `יום בישול ${cook.tomorrow ? "מחר" : cook.when}` : "יום בישול"}</Text>
                  <Text style={styles.rowSub}>
                    {cook
                      ? `${cook.dishes.length} מתכונים · ${cook.meals} ארוחות לשבוע`
                      : "מבשלים פעם אחת, אוכלים כל השבוע"}
                  </Text>
                </View>
                <Ionicons name="chevron-back" size={20} color={G.label3} />
              </PressableScale>
              {cook && (
                <View style={styles.cookInfo}>
                  {cook.startText && <Text style={styles.rowSub}>{cook.startText}</Text>}
                  {shop.total > 0 && (
                    <View style={{ gap: 6 }}>
                      <Text style={styles.rowSub}>
                        {shop.done} מתוך {shop.total} מוצרים כבר בבית
                      </Text>
                      <View style={styles.soonTrack}>
                        <View style={[styles.soonFill, { width: `${(shop.done / shop.total) * 100}%` }]} />
                      </View>
                    </View>
                  )}
                  <View style={styles.cookBtns}>
                    <PressableScale style={styles.cookEdit} onPress={() => navigation.navigate("Shopping List")}>
                      <Text style={styles.cookEditText}>לרשימת הקניות</Text>
                    </PressableScale>
                    <PressableScale style={styles.cookEdit} onPress={openCookDay}>
                      <Text style={styles.cookEditText}>לתוכנית הבישול</Text>
                    </PressableScale>
                  </View>
                </View>
              )}
            </View>
          )}

          {/* Cook right now, no day and no plan. */}
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="מבשלים עכשיו"
            testID="home-quick-cook"
            style={[styles.group, styles.quickCook]}
            onPress={() => navigation.navigate("QuickCook")}
          >
            <View style={styles.quickIcon}>
              <Ionicons name="flame" size={20} color="#E07A2E" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={T.bodyBold}>מבשלים עכשיו</Text>
              <Text style={styles.rowSub}>בוחרים מתכונים ומתחילים, בלי תכנון</Text>
            </View>
            <Ionicons name="chevron-back" size={20} color={G.label3} />
          </PressableScale>

          {/* Today's meals */}
          <Text style={[T.title3, styles.sideTitle]}>היום</Text>
          <View style={styles.group}>
            {meals.map((meal, i) => {
              const r = slot(meal);
              return (
                <PressableScale
                  key={meal}
                  scaleTo={0.98}
                  style={[styles.listRow, i > 0 && styles.listDivider]}
                  onPress={() => (r ? openRecipe(r) : setPickerMeal(meal))}
                >
                  <Text style={styles.mealLabel}>{meal}</Text>
                  {r ? (
                    <>
                      <RecipeImage recipe={r.row} style={styles.thumb} />
                      <Text style={[T.bodyBold, { flex: 1 }]} numberOfLines={1}>
                        {r.title}
                      </Text>
                      <Ionicons name="chevron-back" size={18} color={G.label3} />
                    </>
                  ) : (
                    <Text style={styles.addSlot}>+ שבצו מתכון</Text>
                  )}
                </PressableScale>
              );
            })}
          </View>

          <PressableScale
            style={[styles.group, styles.aiCard]}
            onPress={() => navigation.navigate("Meal Plan", { openAutoFill: Date.now() })}
          >
            <View style={styles.aiTile}>
              <Text style={styles.aiTileText}>✦</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={T.bodyBold}>תכננו את השבוע אוטומטית</Text>
              <Text style={styles.rowSub}>
                {emptySlots
                  ? `${emptySlots} משבצות ריקות השבוע. ממלאים מתוך המתכונים שלך.`
                  : "השבוע מלא. אפשר לבקש הצעה אחרת."}
              </Text>
            </View>
            <Ionicons name="chevron-back" size={20} color={G.label3} />
          </PressableScale>

          {recent.length > 0 && (
            <>
              <View style={styles.sectionRow}>
                <Text style={T.title3}>נוספו לאחרונה</Text>
                <PressableScale onPress={() => navigation.navigate("All Recipes")}>
                  <Text style={styles.link}>לכל המתכונים</Text>
                </PressableScale>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.bleed}
                contentContainerStyle={{ paddingHorizontal: PAD, gap: 12 }}
              >
                {recent.map((r) => (
                  <PressableScale key={r.id} style={styles.recentCard} onPress={() => openRecipe(r)}>
                    <RecipeImage recipe={r.row} style={styles.recentImg} />
                    <Text style={styles.recentTitle} numberOfLines={2}>
                      {r.title}
                    </Text>
                    <Text style={styles.recentMeta}>{meta(r)}</Text>
                  </PressableScale>
                ))}
              </ScrollView>
            </>
          )}
        </View>
      </ScrollView>

      <RecipePickerSheet
        visible={!!pickerMeal}
        title={pickerMeal ? `${pickerMeal} · היום` : ""}
        recipes={recipes.map((r) => ({ ...r.row, id: r.id }))}
        onPick={(row) => {
          const meal = pickerMeal;
          setPickerMeal(null);
          assign(byId(row.id), meal);
        }}
        onClose={() => setPickerMeal(null)}
      />
    </View>
  );
}

export default HomeScreen;

const GROUP = { backgroundColor: "#fff", borderRadius: R.card, overflow: "hidden" };

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.bg },
  hero: { height: HERO_H },
  topButtons: { position: "absolute", left: PAD, right: PAD, flexDirection: "row", justifyContent: "space-between", zIndex: 12 },
  titleBlock: { position: "absolute", left: 20, right: 20 },
  heroDate: { fontFamily: F.semi, fontSize: 15, color: "rgba(255,255,255,0.9)" },
  heroTitle: {
    ...T.largeTitle,
    color: "#fff",
    ...Platform.select({ web: { textShadow: "0 2px 14px rgba(0,0,0,0.25)" }, default: { textShadowColor: "rgba(0,0,0,0.25)", textShadowRadius: 14, textShadowOffset: { width: 0, height: 2 } } }),
  },
  panel: { position: "absolute", left: PAD, right: PAD, bottom: 34, paddingVertical: 16, paddingHorizontal: 18 },
  panelKicker: { fontFamily: F.semi, fontSize: 13, color: "rgba(255,255,255,0.85)" },
  panelTitle: { fontFamily: F.display900, fontSize: 23, lineHeight: 27, letterSpacing: -0.3, color: "#fff", marginTop: 2 },
  panelRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12 },
  panelMeta: { fontFamily: F.body, fontSize: 14, color: "rgba(255,255,255,0.9)" },
  startBtn: { flex: 1 },
  startGlass: { height: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  startText: { fontFamily: F.semi, fontSize: 16, color: G.label },
  body: { paddingHorizontal: PAD, paddingTop: 18, gap: 16 },
  sectionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginHorizontal: 4, marginBottom: -6 },
  sideTitle: { marginHorizontal: 4, marginBottom: -6, marginTop: 6 },
  link: { fontFamily: F.semi, fontSize: 15, color: G.accent },
  weekRow: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 2 },
  dayPill: { width: 46, height: 70, borderRadius: 23, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", gap: 2 },
  dayPillToday: { backgroundColor: G.label },
  dayLetter: { fontFamily: F.semi, fontSize: 12, color: G.label2 },
  dayNum: { fontFamily: F.semi, fontSize: 19, color: G.label },
  pips: { height: 6, alignItems: "center", justifyContent: "center" },
  pip: { width: 5, height: 5, borderRadius: 3 },
  group: GROUP,
  cookRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 16, paddingHorizontal: 18 },
  flameTile: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EE7F3E",
    ...Platform.select({ web: { backgroundImage: "linear-gradient(160deg,#FFB36B,#E2662E)" }, default: {} }),
  },
  rowSub: { fontFamily: F.body, fontSize: 14, lineHeight: 20, color: G.label2 },
  cookInfo: { paddingHorizontal: 18, paddingBottom: 16, gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: G.sep, paddingTop: 12 },
  cookBtns: { flexDirection: "row", gap: 8, marginTop: 6 },
  cookStart: { flex: 1, height: 44, borderRadius: 22, backgroundColor: G.accent, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  cookStartText: { fontFamily: F.semi, fontSize: 15, color: "#fff" },
  cookEdit: { flex: 1, height: 44, borderRadius: 22, backgroundColor: G.fill, alignItems: "center", justifyContent: "center" },
  cookEditText: { fontFamily: F.semi, fontSize: 15, color: G.label },
  soonTrack: { height: 6, borderRadius: 3, backgroundColor: G.fill, overflow: "hidden", alignItems: "flex-start" },
  soonFill: { height: 6, borderRadius: 3, backgroundColor: G.accent },
  quickCook: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 18 },
  quickIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: "rgba(224,122,46,0.13)", alignItems: "center", justifyContent: "center" },
  listRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 18, minHeight: 60 },
  listDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: G.sep },
  mealLabel: { width: 52, fontFamily: F.semi, fontSize: 13, color: G.label2 },
  thumb: { width: 40, height: 40, borderRadius: 12 },
  addSlot: { flex: 1, fontFamily: F.medium, fontSize: 16, color: G.accent },
  aiCard: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, paddingHorizontal: 18 },
  aiTile: { width: 40, height: 40, borderRadius: 14, backgroundColor: G.accentSoft, alignItems: "center", justifyContent: "center" },
  aiTileText: { color: G.accent, fontSize: 20 },
  bleed: { marginHorizontal: -PAD },
  recentCard: { width: 148, gap: 8 },
  recentImg: { width: 148, height: 120, borderRadius: R.image },
  recentTitle: { ...T.bodyBold, fontSize: 15, lineHeight: 19 },
  recentMeta: { ...T.footnote, marginTop: -4 },
});
