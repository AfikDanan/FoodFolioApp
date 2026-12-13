import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, ScrollView, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchAllRecipesWithCategories } from "../util/database";
import ImportJobRow from "../components/ImportJobRow";
import FailedImportSheet from "../components/FailedImportSheet";
import { removeJob, retryJob } from "../util/importQueue";
import { useImportJobs } from "../util/useImportJobs";
import { RecipeImage, useToast } from "../components/UI/kit";
import CookHero from "../components/CookHero";
import Button from "../components/UI/Button";
import ScreenStatusBar from "../components/ScreenStatusBar";
import { GlassButton, PressableScale } from "../components/UI/glass";
import { loadCookRun, loadPlannedCook, savePlannedCook } from "../util/planStore";
import { cancelCookReminder } from "../util/reminders";
import { buildTracks, minutesLeft } from "../util/cookSession";
import { resolveItems } from "../util/cookItems";
import { clockOf } from "../util/kitchen";
import { count } from "../util/hebrew";
import { getPrefs } from "../util/prefs";
import { runTracks } from "../util/prepList";
import { mealForTime, mealHeading, suggestForMeal } from "../util/mealSuggestions";
import { greeting, normalizeRecipe, relativeDay, sourceInfo, timeLabel } from "../util/recipeUtils";
import { F, G, R, T, useTabBarSpace } from "../constants/theme";

const PAD = 16;
const OPEN_HOURS = 12; // the same rule CookTogetherScreen uses for a resumable run

const recipeMeta = (r) => (r.time ? timeLabel(r.time) : "");

function HomeScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const toast = useToast();
  const [recipes, setRecipes] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(null);
  const [planned, setPlanned] = useState(null); // { date, finishBy, items } picked for another time
  const today = new Date();
  const meal = mealForTime(today);

  const load = useCallback(async () => {
    // The cook run and the planned cook only add cards: when they cannot be read the rest of the screen still works.
    const optional = (read) => read().catch(() => null);
    try {
      const [rows, run, plannedCook] = await Promise.all([
        fetchAllRecipesWithCategories(),
        optional(loadCookRun),
        optional(loadPlannedCook),
      ]);
      setRecipes((rows || []).map(normalizeRecipe));
      setSaved(run && Date.now() - (run.at || 0) < OPEN_HOURS * 3600 * 1000 && Array.isArray(run.items) ? run : null);
      setPlanned(plannedCook);
      setFailed(false);
    } catch (e) {
      console.warn("Home load failed:", e);
      setFailed(true);
    }
    setLoaded(true);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Links being imported in the background; a saved one leaves the list, and the recipes are reloaded to show it.
  const { jobs, loaded: jobsLoaded } = useImportJobs(load);
  const [sheetId, setSheetId] = useState(null);
  // Only imports in progress are shown; a failure is told by the notification, whose tap opens the sheet below.
  const activeJobs = useMemo(() => jobs.filter((j) => j.status === "pending" || j.status === "running"), [jobs]);
  const sheetJob = jobs.find((j) => j.id === sheetId && j.status === "failed") || null;
  const manualJob = useRef(null); // "הוספה ידנית": navigate once the sheet has closed

  // The failed-import notification opens Home with the job to show.
  const handledJob = useRef(null);
  const wantedJob = route?.params?.importJob;
  const wantedAt = route?.params?.at;
  useEffect(() => {
    if (wantedJob == null || !jobsLoaded || handledJob.current === wantedAt) return;
    handledJob.current = wantedAt;
    if (jobs.some((j) => j.id === wantedJob && j.status === "failed")) setSheetId(wantedJob);
  }, [wantedJob, wantedAt, jobsLoaded, jobs]);

  const closeSheet = () => setSheetId(null);
  const retryFromSheet = (job) => {
    closeSheet();
    retryJob(job.id).catch(() => toast("לא הצלחנו לנסות שוב"));
  };
  const manualFromSheet = (job) => {
    manualJob.current = job;
    closeSheet();
  };
  const removeFromSheet = (job) => {
    closeSheet();
    removeJob(job.id).catch(() => toast("לא הצלחנו להסיר"));
  };
  const sheetClosed = () => {
    const job = manualJob.current;
    manualJob.current = null;
    if (!job) return;
    navigation.navigate("AddRecipe", { start: "link", prefill: { url: job.url, text: job.text || "" }, at: Date.now() });
    removeJob(job.id).catch(() => {});
  };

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
        const left = minutesLeft(runTracks(buildTracks(resolveItems(saved.items, recipes)), !!saved.prep?.done), saved.run, Date.now(), getPrefs().kitchen);
        if (left > 0) line = `מוכן ב־${clockOf(new Date(Date.now() + left * 60000))}`;
      }
    } catch {
      // keep the dish titles
    }
    return { dishes, line };
  }, [saved, recipes]);

  // A planned cook: its dishes, and the finish time when one was set.
  const plan = useMemo(() => {
    if (!planned) return null;
    const dishes = planned.items.map((it) => recipes.find((r) => r.id === it.id)).filter(Boolean);
    if (!dishes.length) return null;
    const [y, m, d] = planned.date.split("-").map(Number);
    const when = relativeDay(new Date(y, m - 1, d));
    return {
      dishes,
      caption: `מתוכנן ל${when} · ${count(dishes.length, "מתכון אחד", "מתכונים")}`,
      line: planned.finishBy ? `מוכן ב־${planned.finishBy}` : dishes.map((r) => r.title).join(" · "),
    };
  }, [planned, recipes]);

  // Starting turns the planned cook into an open run (the resume card takes over), so the plan is done.
  const startPlanned = () => {
    const { items, finishBy, date } = planned;
    savePlannedCook(null).catch(() => {});
    navigation.navigate("CookTogether", { dishes: items, finishBy, date });
  };
  const cancelPlanned = async () => {
    setPlanned(null);
    try {
      await savePlannedCook(null);
    } catch {
      toast("לא הצלחנו לבטל. נסו שוב");
      return;
    }
    cancelCookReminder("quick");
  };
  const resume = () => navigation.navigate("CookTogether", { dishes: saved.items, resume: true });
  const search = () => navigation.navigate("All Recipes", { focusSearch: Date.now() });

  return (
    <View style={styles.root}>
      <ScreenStatusBar style="dark" />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: Math.max(insets.top, 44) + 8, paddingBottom: tabSpace }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.body}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.greeting}>{greeting()}</Text>
            </View>
            <GlassButton icon="settings-outline" accessibilityLabel="הגדרות" onPress={() => navigation.navigate("Settings")} />
          </View>

          {session ? (
            <CookHero
              testID="home-resume"
              recipe={session.dishes[0]}
              caption={`מבשלים עכשיו · ${count(session.dishes.length, "מתכון אחד", "מתכונים")}`}
              line={session.line}
              onPress={resume}
            >
              <Button size="sm" icon="flame-outline" title="להמשיך" onPress={resume} />
            </CookHero>
          ) : (
            plan && (
              <CookHero testID="home-planned" stacked recipe={plan.dishes[0]} caption={plan.caption} line={plan.line} onPress={startPlanned}>
                <Button size="sm" variant="ghost" title="ביטול" onPress={cancelPlanned} />
                <Button size="sm" icon="flame-outline" title="מתחילים לבשל" onPress={startPlanned} />
              </CookHero>
            )
          )}

          {failed && !recipes.length ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>לא הצלחנו לטעון את המתכונים</Text>
              <Button title="ניסיון חוזר" variant="secondary" style={styles.cta} onPress={load} />
            </View>
          ) : loaded && recipes.length === 0 && !activeJobs.length ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>עדיין אין מתכונים. מוסיפים את הראשון ומתחילים לבשל.</Text>
              <Button
                title="הוספת מתכון"
                style={styles.cta}
                onPress={() => navigation.navigate("AddRecipe", { start: "link", at: Date.now() })}
              />
            </View>
          ) : (
            <>
              {recipes.length > 0 && (
                <PressableScale accessibilityRole="search" style={styles.search} onPress={search}>
                  <Ionicons name="search" size={18} color={G.label3} />
                  <Text style={styles.searchText}>{recipes.length === 1 ? "חיפוש במתכון אחד" : `חיפוש ב־${recipes.length} מתכונים`}</Text>
                </PressableScale>
              )}

              {suggestions.length > 0 && <Text style={[styles.sectionTitle, styles.firstSection]}>{mealHeading(meal)}</Text>}
              {suggestions.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.bleed}
                  contentContainerStyle={{ paddingHorizontal: PAD, gap: 12 }}
                >
                  {suggestions.map((r) => (
                    <PressableScale key={r.id} style={styles.card} onPress={() => openRecipe(r)}>
                      <RecipeImage recipe={r} style={[styles.cardImg, (session || plan) && { height: 120 }]} />
                      <Text style={styles.cardTitle} numberOfLines={2}>
                        {r.title}
                      </Text>
                      {!!recipeMeta(r) && <Text style={styles.cardMeta}>{recipeMeta(r)}</Text>}
                    </PressableScale>
                  ))}
                </ScrollView>
              )}

              {!session && recipes.length > 0 && (
                <View>
                  <Button
                    testID="home-quick-cook"
                    icon="flame-outline"
                    title="בחר מתכונים לבישול"
                    style={styles.cta}
                    onPress={() => navigation.navigate("QuickCook")}
                  />
                </View>
              )}

              <Text style={styles.sectionTitle}>נוספו לאחרונה</Text>
              <View style={styles.group}>
                {activeJobs.map((job, i) => (
                  <ImportJobRow key={`job-${job.id}`} job={job} style={[styles.row, i > 0 && styles.divider]} />
                ))}
                {recent.map((r, i) => {
                  const source = sourceInfo(r.row?.source_url)?.label;
                  const meta = [recipeMeta(r), source].filter(Boolean).join(" · ");
                  return (
                    <PressableScale
                      key={r.id}
                      scaleTo={0.98}
                      style={[styles.row, (i > 0 || activeJobs.length > 0) && styles.divider]}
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
      <FailedImportSheet
        job={sheetJob}
        onClose={closeSheet}
        onClosed={sheetClosed}
        onRetry={retryFromSheet}
        onManual={manualFromSheet}
        onRemove={removeFromSheet}
      />
    </View>
  );
}

export default HomeScreen;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.bg },
  body: { paddingHorizontal: PAD, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  greeting: { ...T.largeTitle },
  search: { height: 40, borderRadius: 20, backgroundColor: G.fill, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14 },
  searchText: { fontFamily: F.body, fontSize: 16, color: G.label3 },
  sectionTitle: { fontFamily: F.bold, fontSize: 20, color: G.label, marginHorizontal: 4, marginTop: 10 },
  firstSection: { marginTop: 20, marginHorizontal: 8, marginBottom: -4 },
  bleed: { marginHorizontal: -PAD, flexGrow: 0 },
  card: { width: 150, gap: 2 },
  cardImg: { width: 150, height: 150, borderRadius: 18, marginBottom: 6 },
  cardTitle: { fontFamily: F.semi, fontSize: 15, lineHeight: 19, color: G.label },
  cardMeta: { fontFamily: F.body, fontSize: 13, color: G.label2 },
  cta: { marginTop: 8 },
  group: { backgroundColor: G.white, borderRadius: R.card, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 16, minHeight: 68 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: G.sep },
  thumb: { width: 48, height: 48, borderRadius: 12 },
  rowTitle: { fontFamily: F.semi, fontSize: 16.5, color: G.label },
  rowMeta: { fontFamily: F.body, fontSize: 13, color: G.label2 },
  empty: { alignItems: "center", gap: 10, marginTop: 40 },
  emptyText: { ...T.subhead, textAlign: "center" },
});
