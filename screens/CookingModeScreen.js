import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, Vibration, View, Text, ScrollView, Pressable, TouchableOpacity, StyleSheet, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useKeepAwake } from "expo-keep-awake";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchRecipeById } from "../util/database";
import { RoundButton, useToast } from "../components/UI/kit";
import StepText from "../components/StepText";
import LoadFailed from "../components/LoadFailed";
import { parseIngredients, parseStepGroups, parseSteps, stepHeading } from "../util/recipeUtils";
import { stepIngredientsFor, stepStages } from "../util/stepQuantities";
import { useFocusEffect } from "@react-navigation/native";
import { loadCookStep, saveCookStep } from "../util/planStore";
import { cancelAllTimerAlerts, cancelTimerAlert, scheduleTimerAlert, setCookingScreenActive, warnIfSilent } from "../util/timerAlerts";
import Button from "../components/UI/Button";
import { F, G } from "../constants/theme";
import { track } from "../util/telemetry";
import { EVENTS } from "../constants/telemetryEvents";

const MINUTES_RE = /(\d+)\s*דקות/;

const clock = (seconds) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

/** Seconds left on a step's timer. Running timers count down to an absolute `endAt`, so time passes while the app sleeps. */
export const timerSeconds = (t, now) => (t.running ? Math.max(0, Math.ceil((t.endAt - now) / 1000)) : t.remaining);

function CookingModeScreen({ navigation, route }) {
  useKeepAwake();
  useEffect(() => {
    track(EVENTS.cook_session_started, { recipe_count: 1, mode: "single" });
  }, []);
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const [recipe, setRecipe] = useState(null);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState(0);
  // Each step keeps its own timer: { endAt: ms, running: bool, remaining: seconds } (remaining is set while stopped)
  const [timers, setTimers] = useState({});
  const [, setTick] = useState(0); // re-render each second while a timer runs

  useEffect(() => {
    const id = route.params.recipeId;
    (async () => {
      const row = await fetchRecipeById(id).catch(() => null);
      if (!row) return setFailed(true);
      const saved = await loadCookStep(id);
      if (saved) {
        setStep(Math.min(saved.step, Math.max(0, parseSteps(row.instructions).length - 1)));
        setTimers(saved.timers);
      }
      setRecipe(row);
    })();
  }, [route.params.recipeId]);
  useEffect(() => {
    if (recipe && (step > 0 || Object.keys(timers).length)) {
      saveCookStep({ recipeId: route.params.recipeId, step, timers }).catch(() => {});
    }
  }, [recipe, step, timers, route.params.recipeId]);

  const steps = useMemo(() => (recipe ? parseSteps(recipe.instructions) : []), [recipe]);
  const stepGroups = useMemo(() => (recipe ? parseStepGroups(recipe.instructions) : []), [recipe]);
  // Amounts shown inside the steps: what the recipe page had on screen (servings,
  // substitutions), or the recipe as written when opened from elsewhere.
  const passed = route.params.stepIngredients;
  const servings = route.params.servings;
  const stepIngredients = useMemo(() => {
    if (passed) return passed;
    if (!recipe) return [];
    const factor = servings ? servings / (recipe.servings || 4) : 1;
    return stepIngredientsFor(parseIngredients(recipe.ingredients), factor);
  }, [passed, recipe, servings]);
  // The part of the dish each step is in, so shared ingredients show the right amount.
  const stages = useMemo(() => stepStages(steps, stepIngredients, stepGroups), [steps, stepIngredients, stepGroups]);

  const timersRef = useRef(timers);
  timersRef.current = timers;

  const anyRunning = Object.values(timers).some((t) => t.running);
  useEffect(() => {
    if (!anyRunning) return undefined;
    const id = setInterval(() => {
      const now = Date.now();
      const done = Object.entries(timersRef.current).filter(([, t]) => t.running && timerSeconds(t, now) === 0);
      if (done.length) {
        setTimers((all) => {
          const next = { ...all };
          done.forEach(([k]) => (next[k] = { running: false, endAt: null, remaining: 0 }));
          return next;
        });
        Vibration.vibrate([0, 500, 250, 500]);
        toast("⏰ הטיימר הסתיים");
      }
      setTick((n) => n + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [anyRunning, toast]);

  const recipeId = route.params.recipeId;
  // While this screen is focused, a ringing timer shows its own toast instead of a banner.
  useFocusEffect(
    useCallback(() => {
      setCookingScreenActive(true);
      return () => setCookingScreenActive(false);
    }, [])
  );
  const allowLeave = useRef(false);
  const runningRef = useRef(false);
  runningRef.current = anyRunning;

  // With timers running, leaving asks whether to keep them (they still ring) or stop them.
  const confirmLeave = (action) => {
    const go = () => {
      allowLeave.current = true;
      if (action) navigation.dispatch(action);
      else navigation.goBack();
    };
    if (Platform.OS === "web") {
      // no Alert.alert on web; OK leaves, Cancel stays
      if (window.confirm("יש טיימר פעיל. לצאת?")) go();
      return;
    }
    Alert.alert("יש טיימר פעיל", "הטיימר ימשיך לצלצל גם אחרי היציאה", [
      { text: "להישאר", style: "cancel" },
      { text: "לצאת", onPress: go },
      {
        text: "לעצור",
        style: "destructive",
        onPress: () => {
          cancelAllTimerAlerts(`single:${recipeId}:`);
          saveCookStep(null).catch(() => {});
          go();
        },
      },
    ]);
  };
  const confirmRef = useRef(confirmLeave);
  confirmRef.current = confirmLeave;
  useEffect(
    () =>
      navigation.addListener?.("beforeRemove", (e) => {
        if (allowLeave.current || !runningRef.current) return;
        e.preventDefault();
        confirmRef.current(e.data.action);
      }),
    [navigation]
  );

  if (failed) return <LoadFailed onBack={() => navigation.goBack()} />;
  if (!recipe) return <View style={styles.root} />;
  if (!steps.length) return <LoadFailed message="במתכון הזה אין שלבי הכנה" onBack={() => navigation.goBack()} />;

  const text = steps[step] || "";
  const match = text.match(MINUTES_RE);
  const total = match ? parseInt(match[1], 10) * 60 : null;
  const timer = timers[step];
  const left = timer ? timerSeconds(timer, Date.now()) : total;
  const isLast = step === steps.length - 1;
  const finished = !!timer && !timer.running && timer.remaining === 0;

  const ring = (k, endAt) => {
    scheduleTimerAlert({ key: `single:${recipeId}:${k}`, endAt, title: `⏰ ${recipe.title}`, body: "הטיימר הסתיים" });
    warnIfSilent(toast);
  };

  const timerAction = () => {
    const now = Date.now();
    if (!timer || finished) {
      const endAt = now + total * 1000;
      setTimers((t) => ({ ...t, [step]: { endAt, running: true, remaining: total } }));
      ring(step, endAt);
    } else if (timer.running) {
      setTimers((t) => ({ ...t, [step]: { endAt: null, running: false, remaining: timerSeconds(timer, now) } }));
      cancelTimerAlert(`single:${recipeId}:${step}`);
    } else {
      const endAt = now + timer.remaining * 1000;
      setTimers((t) => ({ ...t, [step]: { endAt, running: true, remaining: timer.remaining } }));
      ring(step, endAt);
    }
  };

  const goNext = () => setStep((s) => Math.min(s + 1, steps.length - 1));
  const goPrev = () => setStep((s) => Math.max(s - 1, 0));
  // Tap the physical left half for the next step, the right half for the previous one (Hebrew RTL).
  // pageX is physical even under forceRTL, so it is compared to the window midpoint.
  const onStepTap = (e) => (e.nativeEvent.pageX < width / 2 ? goNext() : goPrev());

  const close = () => (anyRunning ? confirmLeave() : navigation.goBack());
  const finish = () => {
    track(EVENTS.cook_session_completed, { recipe_count: 1 });
    if (!anyRunning) saveCookStep(null).catch(() => {});
    navigation.goBack();
  };

  const timerLabel = !timer
    ? "הפעלת טיימר"
    : finished
    ? "שוב"
    : timer.running
    ? "השהיה"
    : "המשך";
  const timerIcon = timer?.running ? "pause" : finished ? "refresh" : "play";

  return (
    <View style={[styles.root, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 16) + 14 }]}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.recipeTitle} numberOfLines={1}>
          {recipe.title}
        </Text>
        <RoundButton
          icon="close"
          accessibilityLabel="סגירה"
          bg={G.darkFill}
          color={G.cookFg}
          onPress={close}
        />
      </View>

      <View style={styles.progress}>
        {steps.map((_, i) => (
          <View
            key={i}
            style={[
              styles.bar,
              { backgroundColor: i <= step ? G.cookNow : G.darkFill3 },
              !!stepHeading(stepGroups, i) && i > 0 && styles.barPartStart,
            ]}
          />
        ))}
      </View>

      {/* key: each step starts scrolled to its top */}
      <ScrollView key={step} style={styles.scroll} contentContainerStyle={{ flexGrow: 1 }}>
        <Pressable testID="step-tap" accessible={false} style={styles.tapArea} onPress={onStepTap}>
          {!!stepGroups[step] && (
            <View style={styles.partPill}>
              <Text style={styles.partText}>{stepGroups[step]}</Text>
            </View>
          )}
          <Text style={styles.stepLabel}>
            שלב {step + 1} מתוך {steps.length}
          </Text>
          <StepText large dark style={styles.stepText} text={text} ingredients={stepIngredients} stage={stages[step]} />
        </Pressable>
      </ScrollView>

      {total !== null && (
        <View style={styles.timerBox}>
          <Text style={styles.digits}>{clock(left)}</Text>
          <Button size="sm" variant="onDarkSoft" icon={timerIcon} title={timerLabel} onPress={timerAction} />
        </View>
      )}

      <View style={styles.footer}>
        <TouchableOpacity
          disabled={step === 0}
          accessibilityRole="button"
          accessibilityLabel="השלב הקודם"
          accessibilityState={{ disabled: step === 0 }}
          style={[styles.prev, step === 0 && { opacity: 0.35 }]}
          onPress={goPrev}
        >
          <Ionicons name="arrow-forward" size={24} color={G.cookFg} />
        </TouchableOpacity>
        <Button
          variant="onDark"
          style={styles.next}
          title={isLast ? "סיום, בתיאבון" : "השלב הבא"}
          onPress={() => (isLast ? finish() : goNext())}
        />
      </View>
    </View>
  );
}

export default CookingModeScreen;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.cookBg, paddingHorizontal: 24 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  recipeTitle: { flex: 1, fontFamily: F.medium, fontSize: 14, color: G.cookFg, opacity: 0.6 },
  progress: { flexDirection: "row", gap: 5, marginTop: 18 },
  bar: { flex: 1, height: 4, borderRadius: 2 },
  // To the screen's edges, where a thumb taps; the text keeps its place.
  scroll: { flex: 1, marginHorizontal: -24 },
  tapArea: { flexGrow: 1, gap: 12, paddingTop: 36, paddingHorizontal: 24 },
  barPartStart: { marginStart: 6 }, // a wider gap where a new part of the dish starts
  partPill: { alignSelf: "flex-start", backgroundColor: G.cookPartFill, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4 },
  partText: { fontFamily: F.semi, fontSize: 14, color: G.cookNow },
  stepLabel: { fontFamily: F.semi, fontSize: 14, color: G.cookStep },
  stepText: { fontFamily: F.display500, fontSize: 30, lineHeight: 42, color: G.cookFg },
  timerBox: { alignSelf: "center", alignItems: "center", gap: 6, marginBottom: 28 },
  digits: {
    fontFamily: F.bold,
    fontSize: 56,
    letterSpacing: 1,
    color: G.cookFg,
    fontVariant: ["tabular-nums"],
    writingDirection: "ltr",
  },
  footer: { flexDirection: "row", gap: 10 },
  prev: {
    width: 64,
    height: 60,
    borderRadius: 18,
    backgroundColor: G.darkFill,
    alignItems: "center",
    justifyContent: "center",
  },
  next: { flex: 1, height: 60, borderRadius: 18 },
});
