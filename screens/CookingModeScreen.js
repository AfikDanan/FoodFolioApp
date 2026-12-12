import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, Vibration, View, Text, ScrollView, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useKeepAwake } from "expo-keep-awake";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchRecipeById } from "../util/database";
import { RoundButton, useToast } from "../components/UI/kit";
import StepText from "../components/StepText";
import { parseIngredients, parseSteps } from "../util/recipeUtils";
import { stepIngredientsFor, stepStages } from "../util/stepQuantities";
import { useFocusEffect } from "@react-navigation/native";
import { cancelAllTimerAlerts, cancelTimerAlert, scheduleTimerAlert, setCookingScreenActive } from "../util/timerAlerts";
import { C, F } from "../constants/theme";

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
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [recipe, setRecipe] = useState(null);
  const [step, setStep] = useState(0);
  // Each step keeps its own timer: { endAt: ms, running: bool, remaining: seconds } (remaining is set while stopped)
  const [timers, setTimers] = useState({});
  const [, setTick] = useState(0); // re-render each second while a timer runs

  useEffect(() => {
    fetchRecipeById(route.params.recipeId).then(setRecipe);
  }, [route.params.recipeId]);

  const steps = useMemo(() => (recipe ? parseSteps(recipe.instructions) : []), [recipe]);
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
  const stages = useMemo(() => stepStages(steps, stepIngredients), [steps, stepIngredients]);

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

  if (!recipe) return <View style={styles.root} />;

  const text = steps[step] || "";
  const match = text.match(MINUTES_RE);
  const total = match ? parseInt(match[1], 10) * 60 : null;
  const timer = timers[step];
  const left = timer ? timerSeconds(timer, Date.now()) : total;
  const isLast = step === steps.length - 1;
  const finished = !!timer && !timer.running && timer.remaining === 0;

  const ring = (k, endAt) =>
    scheduleTimerAlert({ key: `single:${recipeId}:${k}`, endAt, title: `⏰ ${recipe.title}`, body: "הטיימר הסתיים" });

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

  const close = () => (anyRunning ? confirmLeave() : navigation.goBack());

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
      <View style={styles.header}>
        <Text style={styles.recipeTitle} numberOfLines={1}>
          {recipe.title}
        </Text>
        <RoundButton
          icon="close"
          accessibilityLabel="סגירה"
          bg="rgba(255,255,255,0.1)"
          color={C.cookFg}
          onPress={close}
        />
      </View>

      <View style={styles.progress}>
        {steps.map((_, i) => (
          <View
            key={i}
            style={[styles.bar, { backgroundColor: i <= step ? C.cookFg : "rgba(255,255,255,0.18)" }]}
          />
        ))}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.body}>
        <Text style={styles.stepLabel}>
          שלב {step + 1} מתוך {steps.length}
        </Text>
        <StepText large dark style={styles.stepText} text={text} ingredients={stepIngredients} stage={stages[step]} />
      </ScrollView>

      {total !== null && (
        <TouchableOpacity style={styles.timerBox} onPress={timerAction} activeOpacity={0.8}>
          <Text style={styles.digits}>{clock(left)}</Text>
          <View style={styles.timerBtn}>
            <Ionicons name={timerIcon} size={18} color={C.cookFg} />
            <Text style={styles.timerBtnText}>{timerLabel}</Text>
          </View>
        </TouchableOpacity>
      )}

      <View style={styles.footer}>
        <TouchableOpacity
          disabled={step === 0}
          style={[styles.prev, step === 0 && { opacity: 0.35 }]}
          onPress={() => setStep((s) => s - 1)}
        >
          <Ionicons name="arrow-forward" size={24} color={C.cookFg} />
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.9}
          style={styles.next}
          onPress={() => (isLast ? navigation.goBack() : setStep((s) => s + 1))}
        >
          <Text style={styles.nextText}>{isLast ? "סיום, בתיאבון" : "השלב הבא"}</Text>
          <Ionicons name="arrow-back" size={20} color={C.cookBg} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default CookingModeScreen;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.cookBg, paddingHorizontal: 24 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  recipeTitle: { flex: 1, fontFamily: F.medium, fontSize: 14, color: C.cookFg, opacity: 0.6 },
  progress: { flexDirection: "row", gap: 5, marginTop: 18 },
  bar: { flex: 1, height: 4, borderRadius: 2 },
  body: { paddingTop: 36, gap: 12, flexGrow: 1 },
  stepLabel: { fontFamily: F.semi, fontSize: 14, color: "#55c17e" },
  stepText: { fontFamily: F.display500, fontSize: 30, lineHeight: 42, color: C.cookFg },
  timerBox: { alignSelf: "center", alignItems: "center", gap: 6, marginBottom: 28 },
  digits: {
    fontFamily: F.bold,
    fontSize: 56,
    letterSpacing: 1,
    color: C.cookFg,
    fontVariant: ["tabular-nums"],
    writingDirection: "ltr",
  },
  timerBtn: {
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 18,
    backgroundColor: "rgba(255,255,255,0.12)",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  timerBtnText: { fontFamily: F.semi, fontSize: 15, color: C.cookFg },
  footer: { flexDirection: "row", gap: 10 },
  prev: {
    width: 64,
    height: 60,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  next: {
    flex: 1,
    height: 60,
    borderRadius: 18,
    backgroundColor: C.cookFg,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  nextText: { fontFamily: F.semi, fontSize: 17, color: C.cookBg },
});
