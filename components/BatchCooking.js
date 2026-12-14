import React, { useMemo, useState } from "react";
import { View, Text, TextInput, ScrollView, TouchableOpacity, Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { EmptyState, RecipeImage, SheetScrollView, useToastBottom } from "./UI/kit";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Button from "./UI/Button";
import { Glass, GlassButton, PressableScale, ltrProps, ltrStyle, rtlProps, rtlStyle } from "./UI/glass";
import FinishBy from "./FinishBy";
import RecipePickerSheet from "./RecipePickerSheet";
import {
  autoCompletePicks,
  cookDayCandidates,
  coverFrom,
  distribute,
  slotKey,
} from "../util/planner";
import { buildTracks } from "../util/cookSession";
import { sessionMinutes } from "../util/prepList";
import { normalizeTime, startLine } from "../util/kitchen";
import { usePrefs } from "../util/prefs";
import { count as counted } from "../util/hebrew";
import { dateKey, dayName, longDate, shortDate, timeLabel } from "../util/recipeUtils";
import { recipeToShoppingItems } from "../util/shopping";
import { ALIGN_START, F, G, R, SHADOWS, T } from "../constants/theme";

const STEPS = ["מתי", "מה מבשלים", "התוכנית"];
const DAY_LETTERS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
const PAD = 4; // content inset inside the sheet
// Batch cooking covers the main meals the person actually eats.
const BATCH_CANDIDATES = ["צהריים", "ערב"];
const WEEKS = 3;

// Glass capsule stepper: - value +
function Stepper({ value, onDec, onInc, small = false, label }) {
  const h = small ? 32 : 40;
  return (
    <View {...ltrProps} style={[styles.stepper, ltrStyle, { height: h, borderRadius: h / 2 }]}>
      <PressableScale
        accessibilityLabel={label ? `הפחתת ${label}` : "הפחתה"}
        onPress={onDec}
        style={[styles.stepBtn, { width: h, height: h }]}
      >
        <Ionicons name="remove" size={small ? 16 : 19} color={G.label2} />
      </PressableScale>
      <Text style={[styles.stepValue, small && { fontSize: 15 }]}>{value}</Text>
      <PressableScale
        accessibilityLabel={label ? `הוספת ${label}` : "הוספה"}
        onPress={onInc}
        style={[styles.stepBtn, { width: h, height: h }]}
      >
        <Ionicons name="add" size={small ? 16 : 19} color={G.label2} />
      </PressableScale>
    </View>
  );
}

// Text tab used for the category filter: selected = dark capsule.
function Chip({ label, on, onPress }) {
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.chip, on && { backgroundColor: G.primary }]}
    >
      <Text style={[styles.chipText, { color: on ? G.white : G.label2 }]}>{label}</Text>
    </TouchableOpacity>
  );
}

// Round check: tinted when on, hollow when off.
function Check({ on }) {
  return (
    <View style={[styles.check, on && styles.checkOn]}>
      {on && <Ionicons name="checkmark" size={17} color={G.white} />}
    </View>
  );
}

// Fridge life as a quiet footnote, never a coloured tag.
const fridgeLine = (f) => (f >= 3 ? `${f} ימים במקרר` : f > 0 ? "עדיף טרי" : "לא מתאים לבישול מראש");

/**
 * "יום בישול": 1. pick the day (any day of the next three weeks) and how many
 * days it covers, 2. pick from ALL recipes, 3. see the split over the days and
 * either save the plan or start cooking now.
 * Props: recipes (normalized), meals (the person's meals), session (saved one or null),
 * onAddRecipe (optional: offered when there is no recipe to pick), onSave({ plan, prep, session }, { cookingNow }), onShopping(items, count), onCookNow({ picks, people, finishBy, date, fromCookDay: true }), toast.
 */
function BatchCooking({ recipes, meals: dayMeals, session, onSave, onShopping, onCookNow, onAddRecipe, toast, bottomInset = 0, onClose }) {
  const BATCH_MEALS = BATCH_CANDIDATES.filter((m) => dayMeals.includes(m));
  const today = useMemo(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }, []);
  const grid = useMemo(() => {
    const first = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay());
    return Array.from({ length: WEEKS * 7 }, (_, i) =>
      new Date(first.getFullYear(), first.getMonth(), first.getDate() + i)
    );
  }, [today]);
  const parse = (key) => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  };

  const [step, setStep] = useState(0);
  // A saved cooking day that has passed opens on today instead of a disabled date.
  const [cookDate, setCookDate] = useState(() => {
    const saved = session ? parse(session.date) : today;
    return saved < today ? today : saved;
  });
  const [count, setCount] = useState(session?.days || 5);
  const [people, setPeople] = useState(session?.people || 2);
  const [meals, setMeals] = useState(() =>
    Object.fromEntries(BATCH_MEALS.map((m) => [m, !session || session.meals.includes(m)]))
  );
  const [picks, setPicks] = useState(() =>
    session ? Object.fromEntries(Object.entries(session.picks).map(([id, k]) => [Number(id), k])) : {}
  );
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(null);
  const [shopped, setShopped] = useState(!!session?.shopping);
  // When the food should be ready: "HH:MM", or null to just start now.
  const [finishBy, setFinishBy] = useState(session?.finishBy || null);
  const [lastTime, setLastTime] = useState(session?.finishBy || "18:00");
  const [swapId, setSwapId] = useState(null); // the dish being replaced on step 3

  const chosenMeals = BATCH_MEALS.filter((m) => meals[m]);
  const cover = useMemo(() => coverFrom(cookDate, count), [cookDate, count]);
  const coverKeys = useMemo(() => new Set(cover.map(dateKey)), [cover]);
  const need = cover.length * chosenMeals.length;
  const picked = Object.entries(picks)
    .map(([id, k]) => ({ r: recipes.find((x) => x.id === Number(id)), k }))
    .filter((x) => x.r && x.k > 0);
  const have = picked.reduce((a, x) => a + x.k, 0);
  const candidates = useMemo(() => cookDayCandidates(recipes), [recipes]);
  const categories = useMemo(() => {
    const counts = {};
    recipes.forEach((r) => r.cat.forEach((c) => (counts[c] = (counts[c] || 0) + 1)));
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [recipes]);
  const shown = useMemo(() => {
    const q = query.trim();
    return candidates.filter(
      (r) => (!category || r.cat.includes(category)) && (!q || r.title.includes(q))
    );
  }, [candidates, query, category]);
  const slots = useMemo(
    () => distribute({ picks: picked, cover, meals: chosenMeals }),
    [picks, cover, meals] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const { kitchen, prepFirst } = usePrefs();
  // The same kitchen time as the cooking screen and Home; packing is said apart.
  const kitchenMinutes = useMemo(() => {
    const tracks = buildTracks(picked.map((x) => ({ r: x.r, factor: (x.k * people) / x.r.servings })));
    return sessionMinutes(tracks, kitchen, prepFirst);
  }, [picks, people, kitchen, prepFirst]); // eslint-disable-line react-hooks/exhaustive-deps

  const setK = (id, k) => setPicks((p) => ({ ...p, [id]: Math.max(0, k) }));
  // Replaces a dish keeping its meal count; a dish already picked takes the meals on top.
  const swapDish = (oldId, newId) => {
    setPicks((p) => {
      const { [oldId]: k = 0, ...rest } = p;
      if (oldId === newId) return p;
      return { ...rest, [newId]: (rest[newId] || 0) + k };
    });
    setSwapId(null);
  };
  const removeDish = (id) =>
    setPicks((p) => {
      const { [id]: _gone, ...rest } = p;
      return rest;
    });
  const cookKey = dateKey(cookDate);
  const startText = picked.length > 0 && startLine({ totalMin: kitchenMinutes, date: cookKey, finishBy });
  const frozen = slots.filter((s) => s.freeze).length;
  const isToday = dateKey(cookDate) === dateKey(today);
  const dayWord = isToday ? "היום" : dayName(cookDate);

  const build = () => {
    const plan = {};
    const prep = {};
    for (const s of slots) {
      if (!s.r) continue;
      const key = slotKey(s.date, s.meal);
      plan[key] = s.r.id;
      prep[key] = s.freeze ? "freeze" : "fridge";
    }
    const session = {
      date: dateKey(cookDate),
      days: count,
      meals: chosenMeals,
      people,
      picks: Object.fromEntries(picked.map((x) => [x.r.id, x.k])),
      slots: Object.keys(plan),
      shopping: shopped,
      finishBy: normalizeTime(finishBy),
    };
    return { plan, prep, session };
  };

  const addCookShopping = async () => {
    const items = picked.flatMap((x) =>
      recipeToShoppingItems(x.r.row, (x.k * people) / x.r.servings)
    );
    if (!items.length) return;
    let ok;
    try {
      ok = await onShopping(items, picked.length);
    } catch {
      ok = false;
    }
    if (ok === false) return; // the caller reported the failure
    setShopped(true);
  };

  const next = () => {
    if (step === 0) {
      if (!chosenMeals.length) return toast("בחרו לפחות ארוחה אחת לכסות");
      setStep(1);
    } else if (step === 1) {
      if (have) setStep(2);
    }
  };

  const [searchOpen, setSearchOpen] = useState(false);
  const canGo = (i) => i === 0 || (i === 1 && chosenMeals.length > 0) || (i === 2 && have > 0);
  const TITLES = ["מתי מבשלים?", "מה מבשלים?", "התוכנית"];
  const lastCover = cover[cover.length - 1];
  const visibleDays = grid.filter((d) => d >= today);
  const footH = step === 0 ? 96 : step === 1 ? 168 : 250;
  const insets = useSafeAreaInsets();
  // an in-sheet toast floats above the footer: sheet gap + sheet padding + footer offset + footer height + margin
  useToastBottom(Math.max(8, insets.bottom) + 16 + bottomInset + 4 + footH + 8);

  const section = (text) => <Text style={styles.sectionLabel}>{text}</Text>;

  return (
    <View {...rtlProps} style={[{ flex: 1 }, rtlStyle]}>
      <View style={styles.header}>
        {step === 0 ? (
          <GlassButton icon="close" size="md" accessibilityLabel="סגירה" onPress={onClose} />
        ) : (
          <GlassButton icon="chevron-forward" size="md" accessibilityLabel="חזרה" onPress={() => setStep(step - 1)} />
        )}
        <View {...rtlProps} style={[styles.dots, rtlStyle]}>
          {STEPS.map((label, i) => (
            <Pressable
              key={label}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`שלב ${i + 1}, ${label}`}
              accessibilityState={{ selected: i === step }}
              onPress={() => canGo(i) && setStep(i)}
            >
              <View style={[styles.dot, i === step && styles.dotOn]} />
              <Text style={styles.srOnly}>
                {i + 1}. {label}
              </Text>
            </Pressable>
          ))}
        </View>
        {step === 1 ? (
          <GlassButton
            icon="search"
            size="md"
            accessibilityLabel="חיפוש"
            onPress={() => {
              setSearchOpen(!searchOpen);
              if (searchOpen) setQuery("");
            }}
          />
        ) : (
          <View style={{ width: 44 }} />
        )}
      </View>
      <Text style={styles.title} accessibilityRole="header">
        {TITLES[step]}
      </Text>

      <SheetScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingBottom: footH + 24 + bottomInset }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {step === 0 && (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.bleed}
              contentContainerStyle={styles.days}
            >
              {visibleDays.map((d) => {
                const key = dateKey(d);
                const cook = key === dateKey(cookDate);
                const covered = coverKeys.has(key) && !cook;
                const isTodayCell = key === dateKey(today);
                return (
                  <PressableScale
                    key={key}
                    accessibilityLabel={`${dayName(d)} ${shortDate(d)}`}
                    accessibilityState={{ selected: cook }}
                    scaleTo={0.94}
                    onPress={() => setCookDate(d)}
                    style={[styles.dayCap, covered && styles.dayCapCovered, cook && styles.dayCapOn]}
                  >
                    <Text style={[styles.dayLetter, covered && { color: G.primary }, cook && { color: G.white }]}>
                      {isTodayCell ? "היום" : DAY_LETTERS[d.getDay()]}
                    </Text>
                    <Text style={[styles.dayNum, covered && { color: G.primary }, cook && { color: G.white }]}>
                      {d.getDate()}
                    </Text>
                  </PressableScale>
                );
              })}
            </ScrollView>
            <Text style={styles.footnote}>
              האוכל מכסה עד {dayName(lastCover).replace("יום ", "")} · {need} ארוחות לבשל
            </Text>

            <View style={styles.group}>
              <View style={styles.groupRow}>
                <Text style={styles.rowLabel}>ימים</Text>
                <Stepper
                  value={count}
                  label="ימים"
                  onDec={() => setCount(Math.max(1, count - 1))}
                  onInc={() => setCount(Math.min(7, count + 1))}
                />
              </View>
              <View style={[styles.groupRow, styles.sep]}>
                <Text style={styles.rowLabel}>סועדים</Text>
                <Stepper
                  value={people}
                  label="סועדים"
                  onDec={() => setPeople(Math.max(1, people - 1))}
                  onInc={() => setPeople(people + 1)}
                />
              </View>
              <View style={[styles.groupRow, styles.sep]}>
                <Text style={styles.rowLabel}>ארוחות</Text>
                <View style={styles.mealTrack}>
                  {BATCH_MEALS.map((m) => (
                    <PressableScale
                      key={m}
                      accessibilityState={{ selected: !!meals[m] }}
                      scaleTo={0.95}
                      onPress={() => setMeals((x) => ({ ...x, [m]: !x[m] }))}
                      style={[styles.mealCap, meals[m] && styles.mealCapOn]}
                    >
                      <Text style={[styles.mealText, { color: meals[m] ? G.white : G.label2 }]}>{m}</Text>
                    </PressableScale>
                  ))}
                </View>
              </View>
            </View>

            {section("מתי רוצים לסיים")}
            <View style={[styles.group, { padding: 14 }]}>
              <FinishBy
                value={finishBy ? { mode: "by", time: finishBy } : { mode: "now", time: lastTime }}
                days={false}
                totalMin={kitchenMinutes}
                onChange={(v) => {
                  if (v.mode === "by") {
                    setLastTime(v.time);
                    setFinishBy(v.time);
                  } else setFinishBy(null);
                }}
              />
            </View>
            <Text style={styles.footnote}>
              {shortDate(cover[0])}–{shortDate(lastCover)} · {chosenMeals.join(" ו")}
            </Text>
          </>
        )}

        {step === 1 && (
          <>
            {searchOpen && (
              <View style={styles.searchBox}>
                <Ionicons name="search" size={18} color={G.label2} />
                <TextInput
                  autoFocus
                  style={styles.searchInput}
                  value={query}
                  onChangeText={setQuery}
                  placeholder={`חיפוש ב־${recipes.length} מתכונים`}
                  placeholderTextColor={G.label3}
                  accessibilityLabel="חיפוש מתכון"
                />
              </View>
            )}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.bleed}
              contentContainerStyle={styles.chips}
            >
              <Chip label="הכל" on={!category} onPress={() => setCategory(null)} />
              {categories.map(([c]) => (
                <Chip key={c} label={c} on={category === c} onPress={() => setCategory(c)} />
              ))}
            </ScrollView>
            <View style={styles.group}>
              {shown.length === 0 && (
                <EmptyState text={candidates.length ? "לא נמצאו מתכונים" : "עדיין אין מתכונים"}>
                  {/* never a dead end: clear the filters, or add a recipe */}
                  {candidates.length > 0 && (query.trim() || category) && (
                    <Button
                      size="sm"
                      variant="secondary"
                      title="ניקוי סינון"
                      onPress={() => {
                        setQuery("");
                        setCategory(null);
                      }}
                    />
                  )}
                  {candidates.length === 0 && !!onAddRecipe && <Button size="sm" title="הוספת מתכון" onPress={onAddRecipe} />}
                </EmptyState>
              )}
              {shown.map((r, i) => {
                const k = picks[r.id] || 0;
                return (
                  <View key={r.id} style={[styles.listRow, i > 0 && styles.sep]}>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityLabel={r.title}
                      accessibilityState={{ checked: k > 0 }}
                      style={styles.pickMain}
                      onPress={() => setK(r.id, k > 0 ? 0 : 2)}
                    >
                      <RecipeImage recipe={r} style={styles.thumb} />
                      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
                        <Text style={styles.rowTitle} numberOfLines={1}>
                          {r.title}
                        </Text>
                        <Text style={styles.rowMeta} numberOfLines={1}>
                          {[r.time ? timeLabel(r.time) : null, fridgeLine(r.fridge)].filter(Boolean).join(" · ")}
                        </Text>
                      </View>
                      <Check on={k > 0} />
                    </Pressable>
                    {k > 0 && (
                      <View style={styles.qtyRow}>
                        <Stepper
                          small
                          value={k}
                          label={r.title}
                          onDec={() => setK(r.id, k - 1)}
                          onInc={() => setK(r.id, k + 1)}
                        />
                        <Text style={styles.rowMeta}>
                          {counted(k, "ארוחה אחת", "ארוחות")} · {counted(k * people, "מנה אחת", "מנות")}
                        </Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </>
        )}

        {step === 2 && (
          <>
            <View style={[styles.group, styles.stats]}>
              {[
                [timeLabel(kitchenMinutes) || "0", "במטבח"],
                [String(have), "קופסאות"],
                [String(picked.length), "מתכונים"],
              ].map(([v, l], i) => (
                <View key={l} style={[styles.stat, i > 0 && styles.statSep]}>
                  <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
                    {v}
                  </Text>
                  <Text style={styles.footnoteSm}>{l}</Text>
                </View>
              ))}
            </View>
            {startText && <Text style={styles.startLine}>{startText}</Text>}
            <Text style={styles.footnote}>
              ✦ ועוד כ־20 דק׳ לחלוקה לקופסאות. מנות שמחזיקות פחות זמן מוגשות ראשונות.
              {frozen ? ` ${frozen} מהן עוברות למקפיא, עם תזכורת להפשיר ערב קודם.` : ""}
            </Text>
            {section("המנות")}
            <View style={styles.group}>
              {picked.map((x, i) => (
                <View key={x.r.id} style={[styles.listRow, styles.dishRow, i > 0 && styles.sep]}>
                  <RecipeImage recipe={x.r} style={styles.thumb} />
                  <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {x.r.title}
                    </Text>
                    <Text style={styles.rowMeta}>{counted(x.k, "ארוחה אחת", "ארוחות")}</Text>
                  </View>
                  <Button size="sm" variant="secondary" title="החלפה" onPress={() => setSwapId(x.r.id)} />
                  <PressableScale
                    accessibilityLabel={`הסרת ${x.r.title}`}
                    style={styles.removeBtn}
                    onPress={() => removeDish(x.r.id)}
                  >
                    <Ionicons name="close" size={16} color={G.label2} />
                  </PressableScale>
                </View>
              ))}
            </View>
            {section("חלוקה לשבוע")}
            {cover.map((date, i) => (
              <View key={dateKey(date)} style={styles.group}>
                <View style={styles.dayHead}>
                  <Text style={styles.distDay}>{i === 0 ? `${dayName(date)} · יום הבישול` : dayName(date)}</Text>
                  <Text style={styles.footnoteSm}>{shortDate(date)}</Text>
                </View>
                {slots
                  .filter((s) => s.date === date)
                  .map((s) => (
                    <View key={s.meal} style={[styles.distRow, styles.sep]}>
                      <Text style={styles.mealLabel}>{s.meal}</Text>
                      {s.r ? (
                        <>
                          <RecipeImage recipe={s.r} style={styles.thumbSm} />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.distTitle} numberOfLines={1}>
                              {s.r.title}
                            </Text>
                            <Text style={styles.rowMeta}>{s.freeze ? "מהמקפיא" : "מהמקרר"}</Text>
                          </View>
                        </>
                      ) : (
                        <Text style={styles.uncovered}>לא מכוסה, אפשר להוסיף עוד מנה</Text>
                      )}
                    </View>
                  ))}
              </View>
            ))}
            <PressableScale style={[styles.group, styles.shopRow]} onPress={addCookShopping}>
              <Ionicons name={shopped ? "checkmark-circle" : "cart-outline"} size={22} color={G.primary} />
              <Text style={styles.shopText}>
                {shopped ? "המרכיבים נוספו לקניות, להוסיף שוב" : "הוספת מרכיבים לרשימת הקניות"}
              </Text>
            </PressableScale>
          </>
        )}
      </SheetScrollView>

      <View style={[styles.footWrap, { bottom: bottomInset + 4 }]} pointerEvents="box-none">
        {step === 0 ? (
          <Button title="המשך" onPress={next} />
        ) : (
          <Glass variant="light" radius={R.sheet - 10} style={styles.foot}>
            {step === 1 && (
              <View style={styles.trayRow}>
                <Text style={styles.trayText}>
                  {picked.length} {picked.length === 1 ? "מתכון" : "מתכונים"} · {Math.min(have, need)} מתוך {need} ארוחות
                </Text>
                {have < need && (
                  <TouchableOpacity
                    onPress={() => {
                      setPicks(autoCompletePicks({ recipes, picks, need }));
                      toast("✦ נבחרו מנות שמחזיקות טוב במקרר");
                    }}
                  >
                    <Text style={styles.autoText}>השלמה אוטומטית</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            {step === 1 ? (
              <Button title={have ? "המשך" : "בחרו לפחות מתכון אחד"} style={!have && { opacity: 0.45 }} onPress={next} />
            ) : (
              <View style={{ gap: 8 }}>
                <Button
                  title={!picked.length ? "בחרו לפחות מתכון אחד" : isToday ? "שמירה להיום" : `שמירה ל${dayName(cookDate)}`}
                  disabled={!picked.length}
                  onPress={() => onSave(build())}
                />
                <Text style={styles.ctaNote}>ביום הבישול יחכה בדף הבית הכפתור ״מתחילים לבשל״.</Text>
                <Button
                  variant="secondary"
                  icon="flame-outline"
                  title="לבשל כבר עכשיו"
                  disabled={!picked.length}
                  onPress={() => {
                    onSave(build(), { cookingNow: true }); // cooking now: no start reminder
                    onCookNow({
                      picks: Object.fromEntries(picked.map((x) => [x.r.id, x.k])),
                      people,
                      finishBy: normalizeTime(finishBy),
                      date: cookKey,
                      fromCookDay: true,
                    });
                  }}
                />
              </View>
            )}
          </Glass>
        )}
      </View>
      <RecipePickerSheet
        visible={swapId != null}
        title="להחליף במתכון"
        recipes={candidates}
        onPick={(r) => swapDish(swapId, r.id)}
        onClose={() => setSwapId(null)}
      />
    </View>
  );
}

export default BatchCooking;

const SOFT_SHADOW = SHADOWS.md;

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 4 },
  dots: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: G.hairlineDot },
  srOnly: { position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" },
  dotOn: { width: 22, backgroundColor: G.primary },
  title: { ...T.largeTitle, fontSize: 32, marginTop: 14, marginBottom: 10, paddingHorizontal: PAD, textAlign: ALIGN_START },
  content: { paddingHorizontal: PAD, gap: 12 },
  bleed: { marginHorizontal: -PAD - 16, flexGrow: 0 },
  days: { paddingHorizontal: PAD + 16, gap: 8, paddingVertical: 2 },
  dayCap: {
    width: 62,
    height: 78,
    borderRadius: 24,
    backgroundColor: G.onDark3,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  dayCapCovered: { backgroundColor: G.coveredFill },
  dayCapOn: { backgroundColor: G.primary },
  dayLetter: { fontFamily: F.semi, fontSize: 13, color: G.label2 },
  dayNum: { fontFamily: F.display900, fontSize: 26, color: G.label, fontVariant: ["tabular-nums"] },
  footnote: { ...T.footnote, paddingHorizontal: 4 },
  footnoteSm: { ...T.footnote, fontSize: 12 },
  sectionLabel: { ...T.caption, marginTop: 6, paddingHorizontal: 4 },
  group: { backgroundColor: G.white, borderRadius: R.card, overflow: "hidden" },
  groupRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, paddingHorizontal: 16 },
  sep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: G.sep },
  rowLabel: { fontFamily: F.semi, fontSize: 17, color: G.label },
  stepper: { flexDirection: "row", alignItems: "center", backgroundColor: G.white, borderWidth: 1, borderColor: G.sep, ...SOFT_SHADOW },
  stepBtn: { alignItems: "center", justifyContent: "center" },
  stepValue: { fontFamily: F.bold, fontSize: 17, color: G.label, minWidth: 28, textAlign: "center", fontVariant: ["tabular-nums"] },
  mealTrack: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 24, backgroundColor: G.fill },
  mealCap: { height: 34, paddingHorizontal: 16, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  mealCapOn: { backgroundColor: G.primary },
  mealText: { fontFamily: F.semi, fontSize: 15 },
  chips: { paddingHorizontal: PAD + 16, gap: 4, alignItems: "center" },
  chip: { height: 38, paddingHorizontal: 16, borderRadius: 19, justifyContent: "center" },
  chipText: { fontFamily: F.semi, fontSize: 16 },
  searchBox: {
    height: 46,
    borderRadius: 23,
    backgroundColor: G.white,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
  },
  searchInput: { flex: 1, fontFamily: F.body, fontSize: 16, color: G.label, padding: 0, textAlign: "right" },
  listRow: { paddingVertical: 10, paddingHorizontal: 14, gap: 8 },
  pickMain: { flexDirection: "row", alignItems: "center", gap: 12 },
  dishRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  qtyRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingStart: 52 },
  thumb: { width: 40, height: 40, borderRadius: 12 },
  thumbSm: { width: 32, height: 32, borderRadius: 10 },
  rowTitle: { fontFamily: F.semi, fontSize: 16, lineHeight: 21, color: G.label },
  rowMeta: { ...T.footnote, fontSize: 13 },
  check: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: G.hairlineDot, alignItems: "center", justifyContent: "center" },
  checkOn: { backgroundColor: G.primary, borderColor: G.primary },
  removeBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: G.fill, alignItems: "center", justifyContent: "center" },
  stats: { flexDirection: "row" },
  stat: { flex: 1, alignItems: "center", paddingVertical: 14, gap: 2 },
  statSep: { borderStartWidth: StyleSheet.hairlineWidth, borderStartColor: G.sep },
  statValue: { fontFamily: F.display900, fontSize: 18, color: G.label },
  startLine: { fontFamily: F.semi, fontSize: 15, color: G.label, paddingHorizontal: 4 },
  dayHead: { flexDirection: "row", alignItems: "baseline", gap: 8, paddingTop: 12, paddingHorizontal: 16, paddingBottom: 8 },
  distDay: { fontFamily: F.bold, fontSize: 17, color: G.label },
  distRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, paddingHorizontal: 16 },
  mealLabel: { width: 54, fontFamily: F.medium, fontSize: 14, color: G.label2 },
  distTitle: { fontFamily: F.semi, fontSize: 15, color: G.label },
  uncovered: { flex: 1, fontFamily: F.medium, fontSize: 14, color: G.warnText },
  shopRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 14, paddingHorizontal: 16 },
  shopText: { fontFamily: F.semi, fontSize: 16, color: G.label },
  footWrap: { position: "absolute", left: 0, right: 0, bottom: 0 },
  foot: { padding: 10, gap: 8 },
  trayRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 8, paddingTop: 2 },
  trayText: { flex: 1, fontFamily: F.bold, fontSize: 15, color: G.label },
  autoText: { fontFamily: F.semi, fontSize: 14, color: G.primary },
  ctaNote: { ...T.footnote, fontSize: 12, textAlign: "center" },
});
