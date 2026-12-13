import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Chip, Segmented, Stepper, Toggle, useToast } from "../components/UI/kit";
import StepText from "../components/StepText";
import { ALL_MEALS } from "../util/planner";
import { MEAL_PRESETS, saveMeals, useMeals } from "../util/mealSettings";
import { getPrefs, saveDiet, saveKitchen, savePrefs, saveReminder, usePrefs } from "../util/prefs";
import { cancelCookReminder, scheduleCookReminder, sessionStartAt } from "../util/reminders";
import { loadCookSession } from "../util/planStore";
import { fetchAllRecipesWithCategories } from "../util/database";
import { normalizeRecipe } from "../util/recipeUtils";
import { BURNERS, OVEN_SLOTS } from "../util/kitchen";
import { ALLERGENS, DIET_STYLES } from "../util/diet";
import { seedSampleData } from "../util/devSeed";
import * as Clipboard from "expo-clipboard";
import { getTelemetryId, setTelemetryEnabled } from "../util/telemetry";
import { formatConsentDate } from "../util/privacyConsent";
import { Glass, PressableScale } from "../components/UI/glass";
import { F, G, R, SCREEN_PAD } from "../constants/theme";

const MEAL_INFO = {
  בוקר: ["ארוחת בוקר", ""],
  "ביניים 1": ["ביניים בוקר", "נשנוש או ארוחה קטנה לפני הצהריים"],
  צהריים: ["ארוחת צהריים", ""],
  "ביניים 2": ["ביניים אחה״צ", "נשנוש או ארוחה קטנה אחר הצהריים"],
  ערב: ["ארוחת ערב", ""],
};

const LEAD_OPTIONS = [
  { lead: 0, label: "בזמן" },
  { lead: 15, label: "15 דק׳ לפני" },
  { lead: 30, label: "30 דק׳ לפני" },
  { lead: 60, label: "שעה לפני" },
];

// Settings changed: move the saved cooking day's reminder to match (or drop it).
async function resyncReminder() {
  const prefs = getPrefs();
  try {
    const session = await loadCookSession();
    if (!prefs.reminder.on || !session?.finishBy) return cancelCookReminder();
    const rows = await fetchAllRecipesWithCategories();
    const startAt = sessionStartAt(session, (rows || []).map(normalizeRecipe), prefs.kitchen, new Date(), prefs.prepFirst);
    if (!startAt) return cancelCookReminder();
    await scheduleCookReminder({
      startAt,
      finishBy: session.finishBy,
      count: Object.keys(session.picks).length,
      prefs,
    });
  } catch (e) {
    // a reminder problem must not break the setting itself
  }
}

const COOK_VIEW_OPTIONS = [
  { key: "guided", label: "תור מודרך" },
  { key: "board", label: "לוח מתכונים" },
];

const PREVIEW_INGREDIENTS = [
  { name: "בשר טחון", label: "500 גרם" },
  { name: "בצל", label: "1 יחידה" },
];

const sameMeals = (a, b) => a.length === b.length && a.every((m, i) => m === b[i]);

// A chip that turns into a small text field, for adding a free-text item.
function AddChip({ label, placeholder, onAdd }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const submit = () => {
    const value = text.trim();
    if (value) onAdd(value);
    setText("");
    setOpen(false);
  };
  if (!open) {
    return (
      <TouchableOpacity style={styles.addChip} activeOpacity={0.8} onPress={() => setOpen(true)}>
        <Ionicons name="add" size={16} color={G.label} />
        <Text style={styles.addChipText}>{label}</Text>
      </TouchableOpacity>
    );
  }
  return (
    <View style={styles.addField}>
      <TextInput
        autoFocus
        value={text}
        onChangeText={setText}
        onSubmitEditing={submit}
        onBlur={submit}
        placeholder={placeholder}
        placeholderTextColor={G.label2}
        returnKeyType="done"
        maxLength={40}
        style={styles.addInput}
      />
      <TouchableOpacity onPress={submit} hitSlop={10} accessibilityLabel="הוספה">
        <Ionicons name="checkmark" size={20} color={G.primary} />
      </TouchableOpacity>
    </View>
  );
}

function RemovableChip({ label, onRemove }) {
  return (
    <TouchableOpacity
      style={styles.removable}
      activeOpacity={0.8}
      onPress={onRemove}
      accessibilityLabel={`הסרת ${label}`}
    >
      <Text style={styles.removableText}>{label}</Text>
      <Ionicons name="close" size={16} color={G.white} />
    </TouchableOpacity>
  );
}

// ---- Liquid Glass controls for "המטבח שלי" and "תזכורות" ----
function GlassStepper({ value, min, max, onChange, label }) {
  return (
    <Glass variant="light" radius={20} style={styles.gStepper}>
      <PressableScale accessibilityLabel={`הפחתת ${label}`} style={styles.gStepBtn} onPress={() => onChange(Math.max(min, value - 1))}>
        <Ionicons name="remove" size={18} color={G.label} />
      </PressableScale>
      <Text style={styles.gStepValue}>{value}</Text>
      <PressableScale accessibilityLabel={`הוספת ${label}`} style={styles.gStepBtn} onPress={() => onChange(Math.min(max, value + 1))}>
        <Ionicons name="add" size={18} color={G.label} />
      </PressableScale>
    </Glass>
  );
}

function GlassToggle({ on, onPress, label }) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      scaleTo={0.94}
      style={[styles.gToggle, { backgroundColor: on ? G.primary : G.switchOff, alignItems: on ? "flex-end" : "flex-start" }]}
    >
      <View style={styles.gKnob} />
    </PressableScale>
  );
}

function LeadPill({ label, on, onPress }) {
  return (
    <PressableScale onPress={onPress} style={[styles.leadPill, on && { backgroundColor: G.primary }]}>
      <Text style={[styles.leadText, on && { color: G.white }]}>{label}</Text>
    </PressableScale>
  );
}

const SettingsScreen = ({ navigation }) => {
  const toast = useToast();
  const [telemetryId, setTelemetryId] = useState("");
  useEffect(() => {
    getTelemetryId().then((id) => setTelemetryId(id || ""), () => {});
  }, []);
  const meals = useMeals();
  const prefs = usePrefs();
  const diet = prefs.diet;

  const toggleMeal = (meal) => {
    const next = meals.includes(meal) ? meals.filter((m) => m !== meal) : [...meals, meal];
    if (next.length === 0) {
      toast("נדרשת לפחות ארוחה אחת ביום");
      return;
    }
    saveMeals(next);
  };

  const toggleAllergy = (key) =>
    saveDiet({
      allergies: diet.allergies.includes(key)
        ? diet.allergies.filter((k) => k !== key)
        : [...diet.allergies, key],
    });

  const changeReminder = (patch) => async () => {
    const before = getPrefs().reminder.lead;
    await saveReminder(patch);
    // The quick plan isn't saved, so it can't be recomputed: turning reminders off
    // or changing the lead time must drop an already scheduled quick reminder.
    if (patch.on === false || (patch.lead !== undefined && patch.lead !== before)) {
      cancelCookReminder("quick");
    }
    resyncReminder();
  };

  // Prep changes the cooking time, so the saved day's reminder moves with it.
  const togglePrepFirst = async () => {
    await savePrefs({ prepFirst: !prefs.prepFirst });
    resyncReminder();
  };

  const toggleTelemetry = () => {
    const on = !prefs.telemetry;
    savePrefs({ telemetry: on });
    setTelemetryEnabled(on);
  };

  const copyId = async () => {
    if (!telemetryId) return;
    await Clipboard.setStringAsync(telemetryId);
    toast("המזהה הועתק");
  };

  const loadSamples = async () => {
    const { added } = await seedSampleData();
    toast(`נוספו ${added} מתכוני דוגמה`);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.section}>
        <Text style={styles.title}>ארוחות ביום</Text>
        <Text style={styles.sub}>
          לוח התכנון ודף הבית יציגו רק את הארוחות שבחרתם. אפשר לשנות בכל זמן, והתכנון הקיים נשמר.
        </Text>
        <View style={styles.presets}>
          {MEAL_PRESETS.map((p) => (
            <Chip
              key={p.label}
              label={p.label}
              on={sameMeals(meals, p.meals)}
              onPress={() => saveMeals(p.meals)}
            />
          ))}
        </View>
        <View style={styles.card}>
          {ALL_MEALS.map((meal, i) => (
            <TouchableOpacity
              key={meal}
              activeOpacity={0.7}
              style={[styles.row, i > 0 && styles.divider]}
              onPress={() => toggleMeal(meal)}
            >
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={styles.rowLabel}>{MEAL_INFO[meal][0]}</Text>
                {!!MEAL_INFO[meal][1] && <Text style={styles.rowSub}>{MEAL_INFO[meal][1]}</Text>}
              </View>
              <Toggle label={MEAL_INFO[meal][0]} on={meals.includes(meal)} onPress={() => toggleMeal(meal)} />
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.title}>בזמן הבישול</Text>
        <View style={styles.card}>
          <TouchableOpacity
            activeOpacity={0.7}
            style={styles.row}
            onPress={() => savePrefs({ stepQuantities: !prefs.stepQuantities })}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.rowLabel}>כמויות בתוך שלבי ההכנה</Text>
              <Text style={styles.rowSub}>הכמות מופיעה ליד כל מרכיב, בלי לחזור לרשימה</Text>
            </View>
            <Toggle
              label="כמויות בתוך שלבי ההכנה"
              on={prefs.stepQuantities}
              onPress={() => savePrefs({ stepQuantities: !prefs.stepQuantities })}
            />
          </TouchableOpacity>
          <View style={styles.preview}>
            <Text style={styles.previewLabel}>כך זה נראה</Text>
            <StepText
              style={styles.previewText}
              text="מערבבים את הבשר הטחון עם הבצל המגורר."
              ingredients={PREVIEW_INGREDIENTS}
            />
          </View>
          <TouchableOpacity
            activeOpacity={0.7}
            style={[styles.row, styles.divider]}
            onPress={togglePrepFirst}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.rowLabel}>הכנה מקדימה לפני הבישול</Text>
              <Text style={styles.rowSub}>חיתוך ומדידה של כל המנות פעם אחת, לפני שמדליקים אש</Text>
            </View>
            <Toggle label="הכנה מקדימה לפני הבישול" on={prefs.prepFirst} onPress={togglePrepFirst} />
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.7}
            style={[styles.row, styles.divider]}
            onPress={() => savePrefs({ nutritionMode: prefs.nutritionMode === "inline" ? "button" : "inline" })}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.rowLabel}>ערכים תזונתיים</Text>
              <Text style={styles.rowSub}>
                {prefs.nutritionMode === "inline"
                  ? "תמיד בדף המתכון, בתוך הכותרת"
                  : "מוסתרים: כפתור בדף המתכון פותח אותם"}
              </Text>
            </View>
            <Toggle
              label="ערכים תזונתיים"
              on={prefs.nutritionMode === "inline"}
              onPress={() => savePrefs({ nutritionMode: prefs.nutritionMode === "inline" ? "button" : "inline" })}
            />
          </TouchableOpacity>
          <View style={[styles.block, styles.divider]}>
            <View style={{ gap: 1 }}>
              <Text style={styles.rowLabel}>בישול של כמה מתכונים יחד</Text>
              <Text style={styles.rowSub}>
                התצוגה שנפתחת ראשונה. אפשר להחליף ביניהן גם באמצע הבישול.
              </Text>
            </View>
            <Segmented
              options={COOK_VIEW_OPTIONS}
              value={prefs.cookView}
              onChange={(cookView) => savePrefs({ cookView })}
            />
            <Text style={styles.rowSub}>
              {prefs.cookView === "guided"
                ? "תור מודרך: צעד אחד בכל פעם, והאפליקציה מחליטה מה עושים עכשיו."
                : "לוח מתכונים: כל המתכונים על מסך אחד, כל אחד עם השלב והטיימר שלו."}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.gTitle}>המטבח שלי</Text>
        <Text style={styles.gSub}>
          כדי שתוכנית הבישול תתאים למטבח: כמה מנות נכנסות לתנור יחד, וכמה להבות יש.
        </Text>
        <View style={styles.gCard}>
          <View style={styles.gRow}>
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.gLabel}>מקומות בתנור</Text>
              <Text style={styles.gRowSub}>תבנית גדולה או כמות כפולה תופסת שניים</Text>
            </View>
            <GlassStepper
              label="מקומות בתנור"
              value={prefs.kitchen.ovenSlots}
              min={OVEN_SLOTS[0]}
              max={OVEN_SLOTS[1]}
              onChange={async (ovenSlots) => { await saveKitchen({ ovenSlots }); resyncReminder(); }}
            />
          </View>
          <View style={[styles.gRow, styles.gDivider]}>
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.gLabel}>להבות בכיריים</Text>
              <Text style={styles.gRowSub}>כמה סירים ומחבתות על האש בבת אחת</Text>
            </View>
            <GlassStepper
              label="להבות"
              value={prefs.kitchen.burners}
              min={BURNERS[0]}
              max={BURNERS[1]}
              onChange={async (burners) => { await saveKitchen({ burners }); resyncReminder(); }}
            />
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.gTitle}>תזכורות</Text>
        <View style={styles.gCard}>
          <TouchableOpacity activeOpacity={0.7} style={styles.gRow} onPress={changeReminder({ on: !prefs.reminder.on })}>
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.gLabel}>תזכורת לפני שמתחילים לבשל</Text>
              <Text style={styles.gRowSub}>כשקובעים שעת סיום, נזכיר מתי להתחיל</Text>
            </View>
            <GlassToggle label="תזכורת לפני שמתחילים לבשל" on={prefs.reminder.on} onPress={changeReminder({ on: !prefs.reminder.on })} />
          </TouchableOpacity>
          {prefs.reminder.on && (
            <View style={[styles.gBlock, styles.gDivider]}>
              <View style={styles.wrap}>
                {LEAD_OPTIONS.map((o) => (
                  <LeadPill
                    key={o.lead}
                    label={o.label}
                    on={prefs.reminder.lead === o.lead}
                    onPress={changeReminder({ lead: o.lead })}
                  />
                ))}
              </View>
            </View>
          )}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.title}>העדפות תזונה</Text>
        <Text style={styles.sub}>
          מרכיב שלא מתאים לכם יסומן בדף המתכון, עם כפתור להחלפה במרכיב אחר.
        </Text>

        <Text style={styles.label}>סגנון אכילה</Text>
        <View style={styles.wrap}>
          {DIET_STYLES.map((s) => (
            <Chip
              key={s.key}
              label={s.label}
              on={diet.style === s.key}
              onPress={() => saveDiet({ style: s.key })}
            />
          ))}
        </View>

        <View style={styles.card}>
          <TouchableOpacity
            activeOpacity={0.7}
            style={styles.row}
            onPress={() => saveDiet({ kosher: !diet.kosher })}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.rowLabel}>כשר</Text>
              <Text style={styles.rowSub}>בלי חזיר ופירות ים, ובלי בשר וחלב יחד</Text>
            </View>
            <Toggle label="כשר" on={diet.kosher} onPress={() => saveDiet({ kosher: !diet.kosher })} />
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.7}
            style={[styles.row, styles.divider]}
            onPress={() => saveDiet({ noMeatDairy: !diet.noMeatDairy })}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.rowLabel}>בלי בשר וחלב באותו מתכון</Text>
              <Text style={styles.rowSub}>במתכון בשרי יסומנו המרכיבים החלביים</Text>
            </View>
            <Toggle
              label="בלי בשר וחלב באותו מתכון"
              on={diet.noMeatDairy}
              onPress={() => saveDiet({ noMeatDairy: !diet.noMeatDairy })}
            />
          </TouchableOpacity>
        </View>

        <Text style={styles.label}>אלרגיות ורגישויות</Text>
        <View style={styles.wrap}>
          {ALLERGENS.map((a) => (
            <Chip
              key={a.key}
              label={a.label}
              on={diet.allergies.includes(a.key)}
              onPress={() => toggleAllergy(a.key)}
            />
          ))}
          {diet.otherAllergies.map((name) => (
            <RemovableChip
              key={name}
              label={name}
              onRemove={() =>
                saveDiet({ otherAllergies: diet.otherAllergies.filter((x) => x !== name) })
              }
            />
          ))}
          <AddChip
            label="אחר"
            placeholder="למשל חרדל"
            onAdd={(name) => saveDiet({ otherAllergies: [...diet.otherAllergies, name] })}
          />
        </View>

        <Text style={styles.label}>מרכיבים שלא אוכלים אצלנו</Text>
        <View style={styles.wrap}>
          {diet.avoid.map((name) => (
            <RemovableChip
              key={name}
              label={name}
              onRemove={() => saveDiet({ avoid: diet.avoid.filter((x) => x !== name) })}
            />
          ))}
          <AddChip
            label="הוספה"
            placeholder="למשל כוסברה"
            onAdd={(name) => saveDiet({ avoid: [...diet.avoid, name] })}
          />
        </View>

        <View style={styles.notice}>
          <Ionicons name="information-circle-outline" size={20} color={G.warnFg} />
          <Text style={styles.noticeText}>
            הסימון נשען על שמות המרכיבים במתכון, והוא עזר בלבד. באלרגיה חשוב לבדוק גם את רשימת
            הרכיבים שעל האריזה.
          </Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.title}>פרטיות</Text>
        <View style={styles.card}>
          <TouchableOpacity activeOpacity={0.7} style={styles.row} onPress={toggleTelemetry}>
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.rowLabel}>שיתוף נתוני שימוש אנונימיים</Text>
              <Text style={styles.rowSub}>עוזר לנו לשפר את האפליקציה. בלי שמות, בלי תוכן מתכונים.</Text>
            </View>
            <Toggle label="שיתוף נתוני שימוש אנונימיים" on={prefs.telemetry} onPress={toggleTelemetry} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.row, styles.divider]}
            activeOpacity={0.7}
            accessibilityRole="button"
            onPress={() => navigation.navigate("PrivacyPolicy")}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.rowLabel}>מדיניות פרטיות</Text>
              {!!prefs.privacyConsent && (
                <Text style={styles.rowSub}>
                  {`אישרתם גרסה ${prefs.privacyConsent.version}${prefs.privacyConsent.at ? ` ב-${formatConsentDate(prefs.privacyConsent.at)}` : ""}`}
                </Text>
              )}
            </View>
            <Ionicons name="chevron-back" size={18} color={G.label3} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.row, styles.divider]}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="העתקת המזהה האנונימי"
            onPress={copyId}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={styles.rowLabel}>מזהה אנונימי</Text>
              <Text style={styles.idText} numberOfLines={1}>{telemetryId.slice(0, 13)}</Text>
            </View>
            <Ionicons name="copy-outline" size={20} color={G.label3} />
          </TouchableOpacity>
        </View>
        <Text style={styles.sectionNote}>לבקשה למחיקת נתוני שימוש, שלחו לנו את המזהה האנונימי.</Text>
      </View>

      {__DEV__ && (
        <View style={styles.card}>
          <TouchableOpacity style={styles.row} activeOpacity={0.7} onPress={loadSamples}>
            <Ionicons name="flask-outline" size={20} color={G.label} />
            <Text style={styles.rowLabelFlex}>טעינת נתוני דוגמה (פיתוח)</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: G.bg },
  content: { padding: SCREEN_PAD, paddingBottom: 40, gap: 26 },
  section: { gap: 12 },
  title: { fontFamily: F.display700, fontSize: 21, color: G.label },
  sub: { fontFamily: F.body, fontSize: 14, lineHeight: 20, color: G.label2 },
  label: { fontFamily: F.semi, fontSize: 14, color: G.label2Strong, marginTop: 4 },
  presets: { flexDirection: "row", gap: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: { backgroundColor: G.surface, borderRadius: 18, borderWidth: 1, borderColor: G.sep },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, paddingHorizontal: 14 },
  block: { gap: 10, paddingVertical: 14, paddingHorizontal: 14 },
  divider: { borderTopWidth: 1, borderTopColor: G.sep },
  rowLabel: { fontFamily: F.semi, fontSize: 15, color: G.label },
  rowLabelFlex: { flex: 1, fontFamily: F.medium, fontSize: 15, color: G.label },
  idText: { alignSelf: "flex-start", fontFamily: "monospace", fontSize: 13, color: G.label2 },
  sectionNote: { fontFamily: F.body, fontSize: 12, lineHeight: 17, color: G.label2 },
  rowSub: { fontFamily: F.body, fontSize: 13, lineHeight: 18, color: G.label2 },
  preview: {
    marginHorizontal: 14,
    marginBottom: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: G.bg,
    gap: 4,
  },
  previewLabel: { fontFamily: F.medium, fontSize: 12, color: G.label2 },
  previewText: { fontFamily: F.body, fontSize: 15, lineHeight: 28, color: G.label },
  addChip: {
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: G.label3,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  addChipText: { fontFamily: F.medium, fontSize: 13, color: G.label },
  addField: {
    height: 34,
    minWidth: 150,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: G.primary,
    backgroundColor: G.surface,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  addInput: {
    flex: 1,
    padding: 0,
    fontFamily: F.body,
    fontSize: 14,
    color: G.label,
    textAlign: "right",
  },
  removable: {
    height: 34,
    borderRadius: 17,
    backgroundColor: G.primary,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  removableText: { fontFamily: F.medium, fontSize: 13, color: G.white },
  notice: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: G.warnBg,
    borderRadius: 14,
    padding: 12,
    alignItems: "flex-start",
  },
  gTitle: { fontFamily: F.bold, fontSize: 20, color: G.label },
  gSub: { fontFamily: F.body, fontSize: 15, lineHeight: 21, color: G.label2 },
  gCard: { backgroundColor: G.white, borderRadius: R.card, paddingHorizontal: 4 },
  gRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, paddingHorizontal: 14 },
  gBlock: { paddingVertical: 14, paddingHorizontal: 14 },
  gDivider: { borderTopWidth: 1, borderTopColor: G.sep },
  gLabel: { fontFamily: F.semi, fontSize: 17, color: G.label },
  gRowSub: { fontFamily: F.body, fontSize: 13, lineHeight: 18, color: G.label2 },
  gStepper: { flexDirection: "row", alignItems: "center", height: 40, paddingHorizontal: 2 },
  gStepBtn: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  gStepValue: { fontFamily: F.bold, fontSize: 17, color: G.label, minWidth: 22, textAlign: "center", fontVariant: ["tabular-nums"] },
  gToggle: { width: 51, height: 31, borderRadius: 16, justifyContent: "center", paddingHorizontal: 2 },
  gKnob: { width: 27, height: 27, borderRadius: 14, backgroundColor: G.white, shadowColor: G.shadow, shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  leadPill: { height: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: G.fill, justifyContent: "center" },
  leadText: { fontFamily: F.semi, fontSize: 15, color: G.label },
  noticeText: { flex: 1, fontFamily: F.body, fontSize: 13, lineHeight: 19, color: G.warnFg },
});

export default SettingsScreen;
