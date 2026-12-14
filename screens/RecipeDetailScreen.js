import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Linking,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchRecipeById, deleteRecipeById } from "../util/database";
import { Glass, GlassButton, PressableScale } from "../components/UI/glass";
import NutritionCard, { NutritionButton } from "../components/NutritionCard";
import { fetchNutrition, formatLine, formatValue, readCached } from "../util/nutrition";
import { track } from "../util/telemetry";
import { EVENTS } from "../constants/telemetryEvents";
import {
  Checkbox,
  QuantityStepper,
  RecipeImage,
  Sheet,
  SheetScrollView,
  useToast,
} from "../components/UI/kit";
import StepText from "../components/StepText";
import { fetchSubstitutes } from "../util/substitute";
import { dietConflicts, dietParts, hasDiet, suitsDiet } from "../util/diet";
import { usePrefs, savePrefs } from "../util/prefs";
import { amountLabel, stepStages } from "../util/stepQuantities";
import { shareRecipes } from "../util/shareRecipes";
import { count } from "../util/hebrew";
import { addToShoppingList } from "../util/shopping";
import {
  categoryNamesOf,
  displayUnit,
  formatQty,
  parseIngredients,
  parseJsonList,
  parseQty,
  hasPhoto,
  parseStepGroups,
  parseSteps,
  quantityStep,
  recipeTimeLabel,
  ingredientGroups,
  sourceInfo,
  stepHeading,
  stepNumber,
  stepQuantity,
} from "../util/recipeUtils";
import Button from "../components/UI/Button";
import LoadFailed from "../components/LoadFailed";
import ScreenStatusBar from "../components/ScreenStatusBar";
import { F, G, SCREEN_PAD } from "../constants/theme";

const HERO_HEIGHT = 400;
const CTA_H = 56;

function RecipeDetailScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { recipeId, selectedCategory } = route.params;
  const [recipe, setRecipe] = useState(null);
  const [servings, setServings] = useState(4);
  const [checked, setChecked] = useState({});
  const [subs, setSubs] = useState({}); // { index: { name, unit, ratio } }
  const [subSheet, setSubSheet] = useState(null); // { index, loading, options, error }
  const [mult, setMult] = useState({}); // { index: multiplier } from the + / - controls
  const [editing, setEditing] = useState(null); // index of the row showing its stepper
  const [addSheet, setAddSheet] = useState(null); // { picked: { index: true } }
  const [replacingAll, setReplacingAll] = useState(false);
  const prefs = usePrefs();
  const diet = prefs.diet;
  const [nutrition, setNutrition] = useState({ status: "idle", value: null });
  const [cardOpen, setCardOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pastHero, setPastHero] = useState(false); // scrolled below the dark picture
  // Only the newest substitutes request may fill the sheet; one tap applies once.
  const subRequest = useRef(0);
  const sheetOpen = useRef(false);
  const replacing = useRef(false);
  const subsNow = useRef({});
  subsNow.current = subs;

  useEffect(() => {
    let alive = true;
    setFailed(false);
    fetchRecipeById(recipeId).then((data) => {
      if (!alive) return;
      if (!data) {
        setFailed(true);
        return;
      }
      const names = categoryNamesOf(data);
      setRecipe({ ...data, category: selectedCategory || names[0] || "ללא קטגוריה" });
      setServings(data.servings || 4);
      const cached = readCached(data);
      setNutrition(cached ? { status: "ready", value: cached } : { status: "idle", value: null });
    }).catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [recipeId, selectedCategory]);

  const base = recipe?.servings || 4;
  const factor = servings / base;
  const ingredients = useMemo(() => (recipe ? parseIngredients(recipe.ingredients) : []), [recipe]);
  const steps = useMemo(() => (recipe ? parseSteps(recipe.instructions) : []), [recipe]);
  const stepGroups = useMemo(() => (recipe ? parseStepGroups(recipe.instructions) : []), [recipe]);
  // The ingredients by part of the dish ("לבצק", "לציפוי"), and the part each step is in.
  const groups = useMemo(() => ingredientGroups(ingredients), [ingredients]);
  const stages = useMemo(() => stepStages(steps, ingredients, stepGroups), [steps, ingredients, stepGroups]);
  const tags = recipe ? parseJsonList(recipe.tags) : [];
  const estimated = recipe ? parseJsonList(recipe.est_idx) : [];
  // { index: reason } for ingredients that do not suit the dietary preferences.
  const conflicts = useMemo(
    () => dietConflicts(ingredients.map((i) => i.name), diet),
    [ingredients, diet]
  );

  if (!recipe) {
    return failed ? <LoadFailed onBack={() => navigation.goBack()} /> : <View style={styles.root} />;
  }

  // The amount shown for ingredient `index`: the recipe amount, scaled by servings,
  // by a substitute's ratio and by any + / - taps (the base is what servings alone give).
  const baseQty = (index) =>
    parseQty(ingredients[index].quantity) * factor * (subs[index] ? subs[index].ratio : 1);
  const qtyOf = (index) => baseQty(index) * (mult[index] ?? 1);
  const unitOf = (index) => (subs[index] ? subs[index].unit : ingredients[index].unit);
  const nameOf = (index) => (subs[index] ? subs[index].name : ingredients[index].name);

  const lineFor = (ing, index) => {
    const q = qtyOf(index);
    return {
      qty: [formatQty(q), displayUnit(q, unitOf(index), true)].filter(Boolean).join(" "),
      name: nameOf(index) + (ing.optional && !subs[index] ? " (אופציונלי)" : ""),
    };
  };

  const changeQty = (index, direction) => {
    const next = stepQuantity(qtyOf(index), unitOf(index), direction);
    if (next < quantityStep(unitOf(index))) return; // never below one step
    setMult((m) => ({ ...m, [index]: next / baseQty(index) }));
  };

  // Ingredients still flagged: a replaced one is settled.
  const flagged = Object.keys(conflicts)
    .map(Number)
    .filter((i) => !subs[i]);

  // Suggestions for one ingredient, without anything the household does not eat.
  const loadSubstitutes = async (index) => {
    const ing = ingredients[index];
    const otherNames = ingredients.map((_, i) => i).filter((i) => i !== index).map(nameOf);
    const options = await fetchSubstitutes({
      ingredient: ing.name,
      quantity: qtyOf(index),
      unit: unitOf(index),
      recipeTitle: recipe.title,
      others: otherNames,
      constraints: dietParts(diet),
    });
    return options.filter((o) => suitsDiet(o.name, diet, otherNames));
  };

  const showSheet = (sheet) => {
    sheetOpen.current = !!sheet;
    setSubSheet(sheet);
  };
  const closeSheet = () => {
    subRequest.current += 1; // a late answer must not reopen it
    showSheet(null);
  };

  const openSubstitutes = async (index) => {
    const request = ++subRequest.current;
    showSheet({ index, loading: true, options: [], error: false });
    let next;
    try {
      next = { index, loading: false, options: await loadSubstitutes(index), error: false };
    } catch (e) {
      next = { index, loading: false, options: [], error: true };
    }
    if (request === subRequest.current) showSheet(next);
  };

  const setSubstitute = (index, option) => {
    const original = parseQty(ingredients[index].quantity) * factor;
    setSubs((prev) => ({
      ...prev,
      [index]: {
        name: option.name,
        unit: option.unit,
        ratio: original ? option.quantity / original : 1,
      },
    }));
    setMult((m) => {
      const next = { ...m };
      delete next[index];
      return next;
    });
  };

  const applySubstitute = (option) => {
    if (!sheetOpen.current) return; // a second tap while the sheet closes
    setSubstitute(subSheet.index, option);
    closeSheet();
    toast("הוחלף ל" + option.name);
  };

  // One tap for every flagged ingredient: take the best suggestion for each.
  const replaceAllFlagged = async () => {
    if (replacing.current) return;
    replacing.current = true;
    setReplacingAll(true);
    let replaced = 0;
    let missed = 0;
    for (const index of flagged) {
      if (subsNow.current[index]) continue; // replaced by hand meanwhile
      try {
        const [best] = await loadSubstitutes(index);
        if (subsNow.current[index]) continue;
        if (best) {
          setSubstitute(index, best);
          replaced += 1;
        } else {
          missed += 1;
        }
      } catch (e) {
        missed += 1;
      }
    }
    replacing.current = false;
    setReplacingAll(false);
    const done = replaced === 1 ? "מרכיב אחד הוחלף" : `${replaced} מרכיבים הוחלפו`;
    if (!replaced) toast("לא מצאנו תחליפים מתאימים כרגע, נסו שוב בעוד רגע");
    else if (missed) toast(`${done}. ל${missed === 1 ? "מרכיב אחד" : `־${missed} מרכיבים`} לא נמצא תחליף`);
    else toast(`${done}. אפשר לבטל כל החלפה ברשימה`);
  };

  // What the steps show next to each ingredient: the amount on screen now, and
  // the new name when the ingredient was replaced.
  const stepIngredients = ingredients.map((ing, i) => {
    const hasAmount = String(ing.quantity ?? "").trim() !== "";
    const amount = hasAmount || subs[i] ? amountLabel(qtyOf(i), unitOf(i)) : "";
    return {
      name: ing.name,
      group: ing.group || null,
      label: subs[i] ? [subs[i].name, amount].filter(Boolean).join(" · ") : amount,
    };
  });

  const openAddSheet = () =>
    setAddSheet({ picked: Object.fromEntries(ingredients.map((_, i) => [i, true])) });

  const pickedCount = addSheet ? Object.values(addSheet.picked).filter(Boolean).length : 0;

  const addPicked = async () => {
    const items = ingredients
      .map((ing, i) => ({
        name: nameOf(i),
        quantity: qtyOf(i),
        unit: unitOf(i) || "יחידה",
        department: ing.department || "אחר",
        keep: !!addSheet.picked[i],
      }))
      .filter((item) => item.keep && item.name)
      .map(({ keep, ...item }) => item);
    setAddSheet(null);
    if (!items.length) return;
    try {
      await addToShoppingList(items);
    } catch (e) {
      toast("ההוספה לרשימת הקניות נכשלה, נסו שוב");
      return;
    }
    toast(items.length === 1 ? "מרכיב אחד נוסף לרשימת הקניות" : `${items.length} מרכיבים נוספו לרשימת הקניות`);
  };

  const confirmDelete = () => {
    Alert.alert("מחיקת מתכון", "האם אתה בטוח שברצונך למחוק את המתכון?", [
      { text: "ביטול", style: "cancel" },
      {
        text: "מחיקה",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteRecipeById(recipe.id);
          } catch (e) {
            toast("מחיקת המתכון נכשלה, נסו שוב");
            return;
          }
          navigation.reset({ index: 0, routes: [{ name: "Home" }] });
        },
      },
    ]);
  };

  // Share what is on screen: the current servings, quantities and substitutions.
  const generatePdf = async () => {
    try {
      await shareRecipes([
        {
          ...recipe,
          servings,
          ingredients: ingredients.map((ing, i) => ({
            ...ing,
            name: nameOf(i),
            quantity: qtyOf(i),
            unit: unitOf(i) || "יחידה",
          })),
        },
      ]);
    } catch (err) {
      Alert.alert("השיתוף נכשל", String(err?.message || err));
    }
  };

  // On demand: the first tap asks the backend, later taps use the cached estimate.
  const loadNutrition = async () => {
    setNutrition({ status: "loading", value: null });
    track(EVENTS.feature_used, { feature: "nutrition" });
    try {
      const value = await fetchNutrition(recipe);
      setNutrition({ status: "ready", value });
    } catch (e) {
      setNutrition({ status: e?.code === "not-configured" ? "unavailable" : "error", value: null });
    }
  };
  const openNutrition = () => {
    setCardOpen(true);
    if (nutrition.status === "idle" || nutrition.status === "error") loadNutrition();
  };
  const buttonMode = prefs.nutritionMode === "button";
  const ctaBottom = Math.max(insets.bottom, 16);
  const fabBottom = ctaBottom + CTA_H + 14;
  const per = nutrition.value?.per_serving;
  // The estimate was made for the recipe as stored, not with the replacements.
  const stale = !!per && Object.keys(subs).length > 0;

  const time = recipeTimeLabel(recipe) || recipe.totalTime || "לא צוין";
  const source = sourceInfo(recipe.source_url);

  return (
    <View style={styles.root}>
      <ScreenStatusBar style={pastHero ? "dark" : "light"} />
      <ScrollView
        style={{ flex: 1 }}
        scrollEventThrottle={32}
        onScroll={(e) => setPastHero(e.nativeEvent.contentOffset.y > HERO_HEIGHT - insets.top)}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: buttonMode ? 120 + 64 : 120 }}
      >
        <RecipeImage recipe={recipe} style={{ height: HERO_HEIGHT }}>
          {!hasPhoto(recipe.image) && (
            <LinearGradient colors={G.heroGradient} style={StyleSheet.absoluteFill} />
          )}
          <LinearGradient
            pointerEvents="none"
            colors={G.imageShade}
            locations={[0, 0.3, 0.55, 1]}
            style={StyleSheet.absoluteFill}
          />
          <Glass variant="darkGlass" radius={30} style={styles.panel}>
            <Text style={styles.panelKicker} numberOfLines={1}>
              {[recipe.category, ...tags].join(" · ")}
            </Text>
            <Text style={styles.panelTitle} numberOfLines={3}>
              {recipe.title}
            </Text>
            <View style={styles.panelRow}>
              <Text style={styles.panelMeta}>{time}</Text>
              <Glass variant="light" radius={20} style={styles.stepper}>
                <PressableScale
                  accessibilityLabel="פחות מנות"
                  style={styles.stepBtn}
                  onPress={() => setServings(Math.max(1, servings - 1))}
                >
                  <Ionicons name="remove" size={20} color={G.label} />
                </PressableScale>
                <Text style={styles.stepLabel}>{servings} מנות</Text>
                <PressableScale
                  accessibilityLabel="יותר מנות"
                  style={styles.stepBtn}
                  onPress={() => setServings(servings + 1)}
                >
                  <Ionicons name="add" size={20} color={G.label} />
                </PressableScale>
              </Glass>
            </View>
            {!buttonMode && (
              <>
                <View style={styles.hairline} />
                <PressableScale
                  onPress={openNutrition}
                  testID="nutrition-line"
                  accessibilityLabel={
                    per
                      ? `ערכים תזונתיים: ${formatLine(per)}${stale ? " (לפני ההחלפות)" : ""}`
                      : "הערכת ערכים תזונתיים"
                  }
                >
                  {per ? (
                    <View style={{ gap: 4 }}>
                    <View style={styles.macros}>
                      {[
                        ["calories", "קלוריות"],
                        ["protein_g", "ג׳ חלבון"],
                        ["carbs_g", "ג׳ פחמ׳"],
                        ["fat_g", "ג׳ שומן"],
                      ].map(([f, label]) => (
                        <Text key={f} style={styles.macro}>
                          <Text style={styles.macroNum}>{formatValue(f, per[f])}</Text> {label}
                        </Text>
                      ))}
                    </View>
                    {stale && <Text style={styles.macro}>לפני ההחלפות</Text>}
                    </View>
                  ) : (
                    <Text style={styles.macro}>✦ הערכת ערכים תזונתיים</Text>
                  )}
                </PressableScale>
              </>
            )}
          </Glass>
        </RecipeImage>

        <View style={styles.body}>
          {!!source && (
            <TouchableOpacity
              activeOpacity={0.8}
              style={styles.sourceRow}
              onPress={() =>
                Linking.openURL(source.url).catch(() => toast("לא הצלחנו לפתוח את הקישור"))
              }
            >
              <Ionicons name={source.icon} size={18} color={G.label} />
              <Text style={styles.sourceText} numberOfLines={1}>
                למתכון המקורי ב{source.label}
              </Text>
              <Ionicons name="open-outline" size={16} color={G.label2} />
            </TouchableOpacity>
          )}

          {servings !== base && (
            <View style={styles.scaleNote}>
              <Text style={styles.scaleText}>
                ✦ הכמויות חושבו מחדש מ־{base} ל־{servings} מנות
              </Text>
              <TouchableOpacity onPress={() => setServings(base)}>
                <Text style={styles.scaleReset}>איפוס</Text>
              </TouchableOpacity>
            </View>
          )}

          {flagged.length > 0 && (
            <View style={styles.dietBanner}>
              <View style={styles.dietHead}>
                <Ionicons name="warning-outline" size={22} color={G.warnFg} style={{ marginTop: 1 }} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.dietTitle}>
                    {flagged.length === 1
                      ? "מרכיב אחד לא מתאים לך"
                      : `${flagged.length} מרכיבים לא מתאימים לך`}
                  </Text>
                  <Text style={styles.dietSub}>לפי ההעדפות שלך: {dietParts(diet).join(", ")}.</Text>
                </View>
              </View>
              <View style={styles.dietActions}>
                <Button
                  size="sm"
                  style={styles.dietBtn}
                  loading={replacingAll}
                  icon="swap-horizontal"
                  onPress={flagged.length === 1 ? () => openSubstitutes(flagged[0]) : replaceAllFlagged}
                  title={
                    replacingAll
                      ? "מחפש תחליפים"
                      : flagged.length === 1
                      ? "החלפת המרכיב"
                      : flagged.length === 2
                      ? "החלפת שניהם"
                      : "החלפת כולם"
                  }
                />
                <Button size="sm" variant="secondary" style={styles.dietBtn} title="שינוי ההעדפות" onPress={() => navigation.navigate("Settings")} />
              </View>
            </View>
          )}

          <View style={styles.sectionRow}>
            <Text style={styles.sectionTitle}>מרכיבים</Text>
            <TouchableOpacity onPress={openAddSheet}>
              <Text style={styles.sectionLink}>+ לרשימת הקניות</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.card}>
            {ingredients.length === 0 && <Text style={styles.empty}>אין מרכיבים</Text>}
            {groups.map((g, gi) => (
              <React.Fragment key={`g${gi}`}>
                {!!g.name && (
                  <Text style={[styles.groupHead, gi > 0 && styles.divider]}>{g.name}</Text>
                )}
                {g.items.map(({ ing, index: i }, k) => {
                  const l = lineFor(ing, i);
                  const on = !!checked[i];
                  const sub = subs[i];
                  const open = editing === i;
                  const reason = !sub ? conflicts[i] : null;
                  const toggle = () => setChecked((c) => ({ ...c, [i]: !c[i] }));
                  return (
                    <View
                      key={i}
                      style={[
                        styles.ingRow,
                        (k > 0 || (gi > 0 && !g.name)) && styles.divider,
                        !!reason && styles.ingFlagged,
                        gi === 0 && k === 0 && !g.name && styles.ingFirst,
                        gi === groups.length - 1 && k === g.items.length - 1 && styles.ingLast,
                      ]}
                    >
                      <View style={styles.ingMain}>
                        <Checkbox label={nameOf(i)} checked={on} onPress={toggle} />
                        <TouchableOpacity
                          activeOpacity={0.7}
                          onPress={toggle}
                          style={[{ flex: 1, gap: 1 }, on && { opacity: 0.45 }]}
                        >
                          <Text style={styles.ingText}>{l.name}</Text>
                          {estimated.includes(i) && !sub && mult[i] === undefined && (
                            <Text style={styles.estimated}>כמות משוערת, לא נאמרה בסרטון</Text>
                          )}
                          {!!sub && (
                            <Text style={styles.subbed}>
                              ✦ במקום {ing.name} ·{" "}
                              <Text
                                style={{ textDecorationLine: "underline" }}
                                onPress={() =>
                                  setSubs((prev) => {
                                    const next = { ...prev };
                                    delete next[i];
                                    return next;
                                  })
                                }
                              >
                                החזרה
                              </Text>
                            </Text>
                          )}
                        </TouchableOpacity>
                        <TouchableOpacity
                          activeOpacity={0.7}
                          style={[styles.qtyPill, open && styles.qtyPillOn]}
                          onPress={() => setEditing(open ? null : i)}
                        >
                          <Text style={[styles.qtyPillText, mult[i] !== undefined && { color: G.primary }]}>
                            {l.qty}
                          </Text>
                        </TouchableOpacity>
                      </View>
                      {!!reason && (
                        <View style={styles.flagRow}>
                          <View style={styles.flagTag}>
                            <Text style={styles.flagTagText}>{reason}</Text>
                          </View>
                          <Button size="sm" icon="swap-horizontal" title="החלפה" onPress={() => openSubstitutes(i)} />
                        </View>
                      )}
                      {open && (
                        <View style={styles.editRow}>
                          <QuantityStepper
                            label={l.qty}
                            onDec={() => changeQty(i, -1)}
                            onInc={() => changeQty(i, 1)}
                          />
                          {!sub && (
                            <TouchableOpacity style={styles.subPill} onPress={() => openSubstitutes(i)}>
                              <Ionicons name="swap-horizontal" size={14} color={G.label2Strong} />
                              <Text style={styles.subPillText}>תחליף</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      )}
                    </View>
                  );
                })}
              </React.Fragment>
            ))}
          </View>

          <Text style={[styles.sectionTitle, { marginTop: 8 }]}>אופן ההכנה</Text>
          <View style={{ gap: 16 }}>
            {steps.map((s, i) => (
              <React.Fragment key={i}>
                {!!stepHeading(stepGroups, i) && (
                  <Text accessibilityRole="header" style={[styles.stepPart, i > 0 && styles.stepPartNext]}>
                    {stepGroups[i]}
                  </Text>
                )}
                <View style={styles.stepRow}>
                  <View style={styles.stepNum}>
                    <Text style={styles.stepNumText}>{stepNumber(stepGroups, i)}</Text>
                  </View>
                  <StepText style={styles.stepText} text={s} ingredients={stepIngredients} stage={stages[i]} />
                </View>
              </React.Fragment>
            ))}
          </View>
        </View>
      </ScrollView>

      <View style={[styles.floating, { top: Math.max(insets.top, 44) + 12 }]} pointerEvents="box-none">
        <GlassButton icon="arrow-forward" variant="clear" accessibilityLabel="חזרה" onPress={() => navigation.goBack()} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <GlassButton icon="share-outline" variant="clear" accessibilityLabel="שיתוף" onPress={generatePdf} />
          <GlassButton
            icon="create-outline"
            variant="clear"
            accessibilityLabel="עריכה"
            onPress={() => navigation.navigate("EditRecipe", { recipeId: recipe.id })}
          />
          <GlassButton icon="trash-outline" variant="clear" accessibilityLabel="מחיקה" onPress={confirmDelete} />
        </View>
      </View>

      <Sheet visible={!!addSheet} onClose={() => setAddSheet(null)}>
        {addSheet && (
          <View style={{ gap: 14 }}>
            <View style={styles.pickHead}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.sheetTitle}>הוספה לרשימת הקניות</Text>
                <Text style={styles.sheetSub}>בחרו אילו מרכיבים להוסיף</Text>
              </View>
              <TouchableOpacity
                onPress={() =>
                  setAddSheet({
                    picked: Object.fromEntries(ingredients.map((_, i) => [i, pickedCount === 0])),
                  })
                }
              >
                <Text style={styles.sectionLink}>{pickedCount === 0 ? "בחירת הכל" : "ניקוי"}</Text>
              </TouchableOpacity>
            </View>
            <SheetScrollView style={styles.pickList} showsVerticalScrollIndicator={false}>
              {ingredients.map((ing, i) => {
                const l = lineFor(ing, i);
                const toggle = () =>
                  setAddSheet((a) => ({ picked: { ...a.picked, [i]: !a.picked[i] } }));
                return (
                  <TouchableOpacity
                    key={i}
                    activeOpacity={0.7}
                    style={[styles.pickRow, i > 0 && styles.divider]}
                    onPress={toggle}
                  >
                    <Checkbox label={nameOf(i)} checked={!!addSheet.picked[i]} onPress={toggle} />
                    <Text style={styles.pickName}>
                      {nameOf(i)}
                      {!!ing.group && <Text style={styles.pickGroup}> · {ing.group}</Text>}
                    </Text>
                    <Text style={styles.pickQty}>{l.qty}</Text>
                  </TouchableOpacity>
                );
              })}
            </SheetScrollView>
            <TouchableOpacity
              activeOpacity={0.9}
              disabled={pickedCount === 0}
              style={[styles.pickCta, pickedCount === 0 && { opacity: 0.4 }]}
              onPress={addPicked}
            >
              <Text style={styles.pickCtaText}>
                {pickedCount === 0 ? "בחרו מרכיב אחד לפחות" : `הוספת ${count(pickedCount, "מרכיב אחד", "מרכיבים")}`}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </Sheet>

      <Sheet visible={!!subSheet} onClose={closeSheet}>
        {subSheet && (
          <View style={{ gap: 14 }}>
            <View style={{ gap: 2 }}>
              <Text style={styles.sheetTitle}>תחליף ל{ingredients[subSheet.index]?.name}</Text>
              <Text style={styles.sheetSub}>
                {hasDiet(diet)
                  ? "מתאימים להעדפות שלך, בכמות שהמתכון הזה צריך"
                  : "הכמויות מחושבות לכמות במתכון הזה"}
              </Text>
            </View>
            {subSheet.loading && (
              <ActivityIndicator color={G.primary} style={{ paddingVertical: 24 }} />
            )}
            {subSheet.error && (
              <Text style={styles.sheetSub}>לא הצלחנו להביא הצעות כרגע, נסו שוב בעוד רגע.</Text>
            )}
            {!subSheet.loading && !subSheet.error && subSheet.options.length === 0 && (
              <Text style={styles.sheetSub}>
                לא מצאנו תחליף מתאים למרכיב הזה. אפשר לוותר עליו, או לנסות שוב בעוד רגע.
              </Text>
            )}
            {subSheet.options.map((o) => (
              <TouchableOpacity
                key={o.name}
                activeOpacity={0.8}
                style={styles.option}
                onPress={() => applySubstitute(o)}
              >
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={styles.optionTitle}>
                    {[formatQty(o.quantity), o.unit === "יחידה" ? "" : o.unit, o.name]
                      .filter(Boolean)
                      .join(" ")}
                  </Text>
                  <Text style={styles.optionNote}>{o.note}</Text>
                </View>
                <Text style={styles.optionApply}>החלפה</Text>
              </TouchableOpacity>
            ))}
            <Text style={styles.sheetFoot}>✦ ההצעות נוצרות לפי המתכון והכמות. כדאי לטעום ולהתאים.</Text>
          </View>
        )}
      </Sheet>

      <NutritionCard
        visible={cardOpen}
        onClose={() => setCardOpen(false)}
        bottom={fabBottom}
        state={nutrition}
        servings={servings}
        always={!buttonMode}
        onAlwaysChange={(on) => savePrefs({ nutritionMode: on ? "inline" : "button" })}
        onRetry={loadNutrition}
      />

      <LinearGradient
        colors={G.paperFade}
        locations={[0, 0.4]}
        style={[styles.cta, { paddingBottom: ctaBottom }]}
        pointerEvents="box-none"
      >
        <Button
          icon="flame-outline"
          title="מצב בישול"
          onPress={() => navigation.navigate("CookingMode", { recipeId: recipe.id, servings, stepIngredients })}
        />
      </LinearGradient>

      {buttonMode && !cardOpen && <NutritionButton onPress={openNutrition} bottom={fabBottom} />}
    </View>
  );
}

export default RecipeDetailScreen;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.bg },
  floating: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  body: { paddingTop: 18, paddingHorizontal: SCREEN_PAD, gap: 14 },
  panel: { position: "absolute", left: 16, right: 16, bottom: 34, paddingVertical: 16, paddingHorizontal: 18 },
  panelKicker: { fontFamily: F.semi, fontSize: 13, color: G.onDark2 },
  panelTitle: { fontFamily: F.display900, fontSize: 24, lineHeight: 28, letterSpacing: -0.3, color: G.white, marginTop: 2 },
  panelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 12 },
  panelMeta: { fontFamily: F.body, fontSize: 14, color: G.onImage3 },
  stepper: { height: 40, flexDirection: "row", alignItems: "center", paddingHorizontal: 4 },
  stepBtn: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  stepLabel: { fontFamily: F.semi, fontSize: 15, color: G.label, minWidth: 58, textAlign: "center" },
  hairline: { height: StyleSheet.hairlineWidth * 2, backgroundColor: G.onImageLine, marginTop: 12, marginBottom: 10 },
  macros: { flexDirection: "row", justifyContent: "space-between" },
  macro: { fontFamily: F.body, fontSize: 13, color: G.onDark2 },
  macroNum: { fontFamily: F.bold, color: G.white },
  sourceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: G.surface,
    borderWidth: 1,
    borderColor: G.sep,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  sourceText: { flex: 1, fontFamily: F.medium, fontSize: 15, color: G.label },
  estimated: { fontFamily: F.medium, fontSize: 12, color: G.warnText },
  subbed: { fontFamily: F.medium, fontSize: 12, color: G.primary },
  subPill: {
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: G.sepStrong,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  subPillText: { fontFamily: F.medium, fontSize: 12, color: G.label2Strong },
  sheetTitle: { fontFamily: F.display700, fontSize: 22, color: G.label },
  sheetSub: { fontFamily: F.body, fontSize: 14, color: G.label2 },
  sheetFoot: { fontFamily: F.body, fontSize: 12, color: G.label3 },
  option: {
    backgroundColor: G.surface,
    borderWidth: 1,
    borderColor: G.sep,
    borderRadius: 16,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  optionTitle: { fontFamily: F.semi, fontSize: 16, color: G.label },
  optionNote: { fontFamily: F.body, fontSize: 13, lineHeight: 18, color: G.label2 },
  optionApply: { fontFamily: F.semi, fontSize: 13, color: G.primary },
  scaleNote: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: G.primarySoft,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  scaleText: { fontFamily: F.medium, fontSize: 13, color: G.label, flex: 1 },
  scaleReset: { fontFamily: F.semi, fontSize: 13, color: G.primary },
  sectionRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginTop: 8 },
  sectionTitle: { fontFamily: F.display700, fontSize: 21, color: G.label },
  sectionLink: { fontFamily: F.semi, fontSize: 14, color: G.primary },
  card: { backgroundColor: G.surface, borderRadius: 18, borderWidth: 1, borderColor: G.sep },
  empty: { fontFamily: F.body, color: G.label2, padding: 14 },
  ingRow: { paddingVertical: 11, paddingHorizontal: 14, gap: 10 },
  ingFlagged: { backgroundColor: G.flaggedBg },
  ingFirst: { borderTopLeftRadius: 17, borderTopRightRadius: 17 },
  ingLast: { borderBottomLeftRadius: 17, borderBottomRightRadius: 17 },
  groupHead: { fontFamily: F.semi, fontSize: 14, color: G.primary, paddingTop: 12, paddingBottom: 4, paddingHorizontal: 14 },
  flagRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingStart: 34,
  },
  flagTag: {
    height: 24,
    paddingHorizontal: 9,
    borderRadius: 12,
    backgroundColor: G.flaggedChip,
    justifyContent: "center",
  },
  flagTagText: { fontFamily: F.semi, fontSize: 12, color: G.warnFg },
  dietBanner: { backgroundColor: G.warnBg, borderRadius: 18, padding: 14, gap: 12, marginTop: 8 },
  dietHead: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  dietTitle: { fontFamily: F.bold, fontSize: 16, color: G.warnFg },
  dietSub: { fontFamily: F.body, fontSize: 13, lineHeight: 18, color: G.warnFg },
  dietActions: { flexDirection: "row", gap: 8 },
  dietBtn: { flex: 1, height: 44, borderRadius: 22 },
  ingMain: { flexDirection: "row", alignItems: "center", gap: 12 },
  qtyPill: {
    minHeight: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: G.fill,
    justifyContent: "center",
  },
  qtyPillOn: { backgroundColor: G.primarySoft },
  qtyPillText: { fontFamily: F.bold, fontSize: 13, color: G.label },
  editRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingStart: 34 },
  pickHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  pickList: { maxHeight: 360, backgroundColor: G.surface, borderRadius: 16, borderWidth: 1, borderColor: G.sep },
  pickRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, paddingHorizontal: 14 },
  pickName: { flex: 1, fontFamily: F.medium, fontSize: 15, color: G.label },
  pickGroup: { fontFamily: F.body, fontSize: 13, color: G.label2 },
  pickQty: { fontFamily: F.semi, fontSize: 13, color: G.label2 },
  pickCta: { height: 54, borderRadius: 16, backgroundColor: G.primary, alignItems: "center", justifyContent: "center" },
  pickCtaText: { fontFamily: F.semi, fontSize: 16, color: G.white },
  divider: { borderTopWidth: 1, borderTopColor: G.sep },
  ingText: { fontFamily: F.body, fontSize: 15, color: G.label },
  ingQty: { fontFamily: F.bold },
  stepPart: { fontFamily: F.bold, fontSize: 17, color: G.primary },
  stepPartNext: { borderTopWidth: 1, borderTopColor: G.sep, paddingTop: 16 },
  stepRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  stepNum: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: G.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumText: { fontFamily: F.bold, fontSize: 14, color: G.white },
  stepText: { flex: 1, fontFamily: F.body, fontSize: 16, lineHeight: 28, color: G.label },
  cta: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 28, paddingHorizontal: SCREEN_PAD },
});
