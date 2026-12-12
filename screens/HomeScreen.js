import React, { useCallback, useMemo, useState } from "react";
import { View, Text, ScrollView, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchAllRecipesWithCategories } from "../util/database";
import { RecipeImage } from "../components/UI/kit";
import { Glass, GlassButton, PressableScale } from "../components/UI/glass";
import { loadCookRun } from "../util/planStore";
import { buildTracks, minutesLeft } from "../util/cookSession";
import { resolveItems } from "../util/cookItems";
import { clockOf } from "../util/kitchen";
import { getPrefs } from "../util/prefs";
import { mealForTime, mealHeading, suggestForMeal } from "../util/mealSuggestions";
import { greeting, longDate, normalizeRecipe, sourceInfo, timeLabel } from "../util/recipeUtils";
import { F, G, R, T, useTabBarSpace } from "../constants/theme";

const PAD = 16;
const OPEN_HOURS = 12; // the same rule CookTogetherScreen uses for a resumable run

const recipeMeta = (r) => (r.time ? timeLabel(r.time) : "");

function HomeScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const focused = useIsFocused();
  const [recipes, setRecipes] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(null);
  const today = new Date();
  const meal = mealForTime(today);

  const load = useCallback(async () => {
    const [rows, run] = await Promise.all([fetchAllRecipesWithCategories(), loadCookRun()]);
    setRecipes((rows || []).map(normalizeRecipe));
    setSaved(run && Date.now() - (run.at || 0) < OPEN_HOURS * 3600 * 1000 && Array.isArray(run.items) ? run : null);
    setLoaded(true);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const openRecipe = (r) => navigation.navigate("RecipeDisplay", { recipeId: r.id });
  const suggestions = useMemo(() => suggestForMeal(recipes, meal, { date: new Date() }), [recipes, meal]);
  const recent = useMemo(() => [...recipes].sort((a, b) => b.id - a.id).slice(0, 3), [recipes]);

  // The open cook session: its dishes and, when it can be worked out, when everything is ready.
  const session = useMemo(() => {
    if (!saved) return null;
    const dishes = saved.items.map((it) => recipes.find((r) => r.id === it.id)).filter(Boolean);
    if (!dishes.length) return null;
    let line = dishes.map((r) => r.title).join(" · ");
    try {
      if (Array.isArray(saved.run)) {
        const left = minutesLeft(buildTracks(resolveItems(saved.items, recipes)), saved.run, Date.now(), getPrefs().kitchen);
        if (left > 0) line = `מוכן ב־${clockOf(new Date(Date.now() + left * 60000))}`;
      }
    } catch {
      // keep the dish titles
    }
    return { dishes, line };
  }, [saved, recipes]);

  const resume = () => navigation.navigate("CookTogether", { dishes: saved.items, resume: true });
  const search = () => navigation.navigate("All Recipes", { focusSearch: Date.now() });

  return (
    <View style={styles.root}>
      {focused && <StatusBar style="dark" />}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: Math.max(insets.top, 44) + 8, paddingBottom: tabSpace }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.body}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.date}>{longDate(today)}</Text>
              <Text style={styles.greeting}>{greeting()}</Text>
            </View>
            <GlassButton icon="settings-outline" accessibilityLabel="הגדרות" onPress={() => navigation.navigate("Settings")} />
          </View>

          {session && (
            <PressableScale accessibilityRole="button" testID="home-resume" onPress={resume}>
              <RecipeImage recipe={session.dishes[0]} style={styles.hero}>
                <Glass variant="light" radius={16} style={styles.heroStrip}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.heroCap}>
                      מבשלים עכשיו · {session.dishes.length === 1 ? "מתכון אחד" : `${session.dishes.length} מתכונים`}
                    </Text>
                    <Text style={styles.heroLine} numberOfLines={1}>
                      {session.line}
                    </Text>
                  </View>
                  <View style={styles.heroPill}>
                    <Ionicons name="flame-outline" size={16} color={G.white} />
                    <Text style={styles.heroPillText}>להמשיך</Text>
                  </View>
                </Glass>
              </RecipeImage>
            </PressableScale>
          )}

          {loaded && recipes.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>עדיין אין מתכונים. מוסיפים את הראשון ומתחילים לבשל.</Text>
              <PressableScale
                accessibilityRole="button"
                style={styles.cta}
                onPress={() => navigation.navigate("AddRecipe", { start: "link", at: Date.now() })}
              >
                <Text style={styles.ctaText}>הוספת מתכון</Text>
              </PressableScale>
            </View>
          ) : (
            <>
              <PressableScale accessibilityRole="search" style={styles.search} onPress={search}>
                <Ionicons name="search" size={18} color={G.label3} />
                <Text style={styles.searchText}>חיפוש ב־{recipes.length} מתכונים</Text>
              </PressableScale>

              <View style={styles.sectionRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitle}>{mealHeading(meal)}</Text>
                  <Text style={styles.sectionSub}>לפי השעה ביום</Text>
                </View>
                <PressableScale onPress={() => navigation.navigate("All Recipes")}>
                  <Text style={styles.link}>כל המתכונים</Text>
                </PressableScale>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.bleed}
                contentContainerStyle={{ paddingHorizontal: PAD, gap: 12 }}
              >
                {suggestions.map((r) => (
                  <PressableScale key={r.id} style={styles.card} onPress={() => openRecipe(r)}>
                    <RecipeImage recipe={r} style={[styles.cardImg, session && { height: 120 }]} />
                    <Text style={styles.cardTitle} numberOfLines={2}>
                      {r.title}
                    </Text>
                    {!!recipeMeta(r) && <Text style={styles.cardMeta}>{recipeMeta(r)}</Text>}
                  </PressableScale>
                ))}
              </ScrollView>

              {!session && (
                <View>
                  <PressableScale
                    accessibilityRole="button"
                    testID="home-quick-cook"
                    style={styles.cta}
                    onPress={() => navigation.navigate("QuickCook")}
                  >
                    <Ionicons name="flame-outline" size={18} color={G.white} />
                    <Text style={styles.ctaText}>מבשלים עכשיו</Text>
                  </PressableScale>
                  <Text style={styles.caption}>בוחרים מתכון אחד או כמה, ומקבלים סדר עבודה</Text>
                </View>
              )}

              <Text style={styles.sectionTitle}>נוספו לאחרונה</Text>
              <View style={styles.group}>
                {recent.map((r, i) => {
                  const source = sourceInfo(r.row?.source_url)?.label;
                  const meta = [recipeMeta(r), source].filter(Boolean).join(" · ");
                  return (
                    <PressableScale
                      key={r.id}
                      scaleTo={0.98}
                      style={[styles.row, i > 0 && styles.divider]}
                      onPress={() => openRecipe(r)}
                    >
                      <RecipeImage recipe={r} style={styles.thumb} />
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text style={styles.rowTitle} numberOfLines={1}>
                          {r.title}
                        </Text>
                        {!!meta && <Text style={styles.rowMeta}>{meta}</Text>}
                      </View>
                      <Ionicons name="chevron-back" size={18} color={G.label3} />
                    </PressableScale>
                  );
                })}
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

export default HomeScreen;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.bg },
  body: { paddingHorizontal: PAD, gap: 14 },
  header: { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  date: { fontFamily: F.body, fontSize: 15, color: G.label2 },
  greeting: { ...T.largeTitle },
  hero: { height: 200, borderRadius: 22, justifyContent: "flex-end", padding: 10 },
  heroStrip: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 14 },
  heroCap: { fontFamily: F.medium, fontSize: 12.5, color: G.label2 },
  heroLine: { fontFamily: F.semi, fontSize: 16.5, color: G.label },
  heroPill: { height: 36, borderRadius: 18, paddingHorizontal: 14, backgroundColor: G.label, flexDirection: "row", alignItems: "center", gap: 6 },
  heroPillText: { fontFamily: F.semi, fontSize: 14, color: G.white },
  search: { height: 40, borderRadius: 20, backgroundColor: G.fill, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14 },
  searchText: { fontFamily: F.body, fontSize: 16, color: G.label3 },
  sectionRow: { flexDirection: "row", alignItems: "flex-start", marginTop: 10, marginHorizontal: 4, marginBottom: -4 },
  sectionTitle: { fontFamily: F.bold, fontSize: 20, color: G.label, marginHorizontal: 4, marginTop: 10 },
  sectionSub: { fontFamily: F.body, fontSize: 13, color: G.label2, marginTop: 2 },
  link: { fontFamily: F.medium, fontSize: 15, color: G.accent, marginTop: 4 },
  bleed: { marginHorizontal: -PAD, flexGrow: 0 },
  card: { width: 150, gap: 2 },
  cardImg: { width: 150, height: 150, borderRadius: 18, marginBottom: 6 },
  cardTitle: { fontFamily: F.semi, fontSize: 15, lineHeight: 19, color: G.label },
  cardMeta: { fontFamily: F.body, fontSize: 13, color: G.label2 },
  cta: { height: 52, borderRadius: 26, backgroundColor: G.label, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 8 },
  ctaText: { fontFamily: F.semi, fontSize: 17, color: G.white },
  caption: { fontFamily: F.body, fontSize: 13, color: G.label2, textAlign: "center", marginTop: 6 },
  group: { backgroundColor: G.white, borderRadius: R.card, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 16, minHeight: 68 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: G.sep },
  thumb: { width: 48, height: 48, borderRadius: 12 },
  rowTitle: { fontFamily: F.semi, fontSize: 16.5, color: G.label },
  rowMeta: { fontFamily: F.body, fontSize: 13, color: G.label2 },
  empty: { alignItems: "center", gap: 10, marginTop: 40 },
  emptyText: { ...T.subhead, textAlign: "center" },
});
