import React, { useCallback, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Image,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Share,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  RoundButton,
  Sheet,
  Checkbox,
  DepartmentIcon,
  QuantityStepper,
  useToast,
} from "../components/UI/kit";
import { departments } from "../constants/recipeConstants";
import {
  loadShoppingList,
  persistShoppingList,
  mergeItems,
  shoppingListToText,
} from "../util/shopping";
import {
  displayUnit,
  formatQty,
  parseIngredientLine,
  quantityStep,
  stepQuantity,
} from "../util/recipeUtils";
import Button from "../components/UI/Button";
import LoadFailed from "../components/LoadFailed";
import { F, G, SCREEN_PAD, useTabBarSpace } from "../constants/theme";
import { track } from "../util/telemetry";
import { EVENTS } from "../constants/telemetryEvents";

function ShoppingListScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [text, setText] = useState("");
  const [clearOpen, setClearOpen] = useState(false);
  // When the saved list cannot be read nothing is shown or saved: saving an empty list would erase the real one.
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(() => {
    loadShoppingList()
      .then((list) => {
        setItems(list);
        setLoadFailed(false);
      })
      .catch((e) => {
        console.warn("Shopping list load failed:", e);
        setLoadFailed(true);
      });
  }, []);

  useFocusEffect(load);

  // Resolves true once saved; when saving fails the list goes back and the user is told.
  const update = async (next) => {
    const before = items;
    setItems(next);
    try {
      await persistShoppingList(next);
      return true;
    } catch {
      setItems(before);
      toast("לא הצלחנו לשמור את הרשימה. נסו שוב");
      return false;
    }
  };

  const groups = useMemo(
    () =>
      departments
        .map((d) => ({
          ...d,
          items: items
            .filter((i) => i.department === d.name)
            .sort((a, b) => Number(a.checked) - Number(b.checked)),
        }))
        .filter((g) => g.items.length > 0),
    [items]
  );

  const done = items.filter((i) => i.checked).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;

  const toggle = (item) =>
    update(items.map((i) => (i === item ? { ...i, checked: !i.checked } : i)));

  const addItem = async () => {
    const parsed = parseIngredientLine(text);
    if (!parsed.name) return;
    setText("");
    if (await update(mergeItems(items, [parsed]))) toast(`${parsed.name} נוסף ל״${parsed.department}״`);
  };

  // + / - on a row. At the smallest amount the minus removes the item.
  const changeQty = (item, direction) => {
    const next = stepQuantity(item.quantity, item.unit, direction);
    if (next <= 0) {
      update(items.filter((i) => i !== item)).then((ok) => ok && toast(`${item.name} הוסר מהרשימה`));
      return;
    }
    update(items.map((i) => (i === item ? { ...i, quantity: next } : i)));
  };

  const openClear = () => {
    if (items.length === 0) {
      toast("הרשימה כבר ריקה");
      return;
    }
    setClearOpen(true);
  };

  // Clearing happens right away, with one tap to bring everything back.
  const clear = async (onlyChecked) => {
    const before = items;
    const next = onlyChecked ? items.filter((i) => !i.checked) : [];
    const removed = before.length - next.length;
    setClearOpen(false);
    if (!(await update(next))) return;
    toast(removed === 1 ? "מוצר אחד הוסר מהרשימה" : `${removed} מוצרים הוסרו מהרשימה`, {
      label: "ביטול",
      onPress: () => update(before),
    });
  };

  // Plain text, so it lands in WhatsApp or Notes as a message instead of a file.
  const share = async () => {
    const message = shoppingListToText(items);
    if (!message) {
      Alert.alert(items.length ? "הכל כבר נאסף" : "הרשימה ריקה", "אין מוצרים לשיתוף");
      return;
    }
    track(EVENTS.feature_used, { feature: "shopping_list_share" });
    try {
      await Share.share({ message });
    } catch (e) {
      console.error("Share failed", e);
    }
  };

  if (loadFailed) return <LoadFailed message="לא הצלחנו לטעון את רשימת הקניות" onRetry={load} />;

  return (
    <View style={styles.root}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 10, paddingBottom: tabSpace }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleRow}>
          <Text style={styles.title}>קניות</Text>
          <View style={styles.actions}>
            <RoundButton icon="share-outline" onPress={share} />
            <RoundButton icon="trash-outline" onPress={openClear} />
          </View>
        </View>

        {items.length > 0 && (
          <View style={{ gap: 8 }}>
            <View style={styles.progressRow}>
              <Text style={styles.progressText}>
                נאספו {done} מתוך {items.length}
              </Text>
              <Text style={styles.progressText}>{pct}%</Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${pct}%` }]} />
            </View>
          </View>
        )}

        <View>
          <View style={styles.addRow}>
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={setText}
              onSubmitEditing={addItem}
              placeholder="למשל: חלב 2 ליטר"
              placeholderTextColor={G.label3}
              returnKeyType="done"
            />
            <Button icon="add" accessibilityLabel="הוספה" style={styles.addBtn} onPress={addItem} />
          </View>
          <Text style={styles.hint}>כמות, יחידה ומחלקה מזוהים אוטומטית</Text>
        </View>

        {items.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>הרשימה ריקה</Text>
            <TouchableOpacity onPress={() => navigation.navigate("Meal Plan")}>
              <Text style={styles.emptyLink}>ליצירה מתוך תכנון השבוע</Text>
            </TouchableOpacity>
          </View>
        ) : (
          groups.map((g) => (
            <View key={g.name} style={{ gap: 8 }}>
              <View style={styles.groupHeader}>
                <DepartmentIcon name={g.name} size={30} />
                <Text style={styles.deptName}>{g.name}</Text>
                <Text style={styles.deptCount}>
                  {g.items.filter((i) => !i.checked).length}
                </Text>
              </View>
              <View style={styles.card}>
                {g.items.map((item, idx) => (
                  <View
                    key={`${item.name}-${item.unit}-${idx}`}
                    style={[styles.itemRow, idx > 0 && styles.divider, item.checked && { opacity: 0.45 }]}
                  >
                    <Checkbox label={item.name} round={false} checked={item.checked} onPress={() => toggle(item)} />
                    <Text style={[styles.itemText, { flex: 1 }, item.checked && styles.struck]}>
                      {item.name}
                    </Text>
                    <QuantityStepper
                      label={[formatQty(item.quantity), displayUnit(item.quantity, item.unit, true)]
                        .filter(Boolean)
                        .join(" ")}
                      removeAtMin={item.quantity <= quantityStep(item.unit)}
                      onDec={() => changeQty(item, -1)}
                      onInc={() => changeQty(item, 1)}
                    />
                  </View>
                ))}
              </View>
            </View>
          ))
        )}
      </ScrollView>

      <Sheet visible={clearOpen} onClose={() => setClearOpen(false)}>
        <View style={{ gap: 10 }}>
          <View style={{ gap: 2 }}>
            <Text style={styles.sheetTitle}>ניקוי הרשימה</Text>
            <Text style={styles.sheetSub}>
              {items.length === 1
                ? done > 0 ? "ברשימה מוצר אחד, והוא כבר נאסף." : "ברשימה מוצר אחד, והוא עוד לא נאסף."
                : done > 0
                  ? `ברשימה ${items.length} מוצרים, ${done} מהם כבר נאספו.`
                  : `ברשימה ${items.length} מוצרים, ואף אחד מהם עוד לא נאסף.`}
            </Text>
          </View>
          {done > 0 && done < items.length && (
            <TouchableOpacity style={styles.clearOption} activeOpacity={0.8} onPress={() => clear(true)}>
              <Ionicons name="checkmark-circle-outline" size={22} color={G.label} />
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={styles.clearTitle}>מחיקת מה שנאסף</Text>
                <Text style={styles.clearSub}>
                  {done === 1 ? "המוצר המסומן יוסר" : `${done} המוצרים המסומנים יוסרו`},{" "}
                  {items.length - done} נשארים
                </Text>
              </View>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.clearOption, styles.clearDanger]}
            activeOpacity={0.8}
            onPress={() => clear(false)}
          >
            <Ionicons name="trash-outline" size={22} color={G.dangerFg} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={[styles.clearTitle, { color: G.dangerFg }]}>ניקוי כל הרשימה</Text>
              <Text style={[styles.clearSub, { color: G.dangerFg }]}>
                {items.length === 1 ? "המוצר היחיד ברשימה יוסר" : `כל ${items.length} המוצרים יוסרו בבת אחת`}
              </Text>
            </View>
          </TouchableOpacity>
          <Button variant="ghost" title="ביטול" onPress={() => setClearOpen(false)} />
          <Text style={styles.clearNote}>מיד אחרי הניקוי אפשר לבטל אותו בלחיצה אחת.</Text>
        </View>
      </Sheet>
    </View>
  );
}

export default ShoppingListScreen;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.bg },
  content: { paddingHorizontal: SCREEN_PAD, paddingBottom: 28, gap: 18 },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontFamily: F.display900, fontSize: 30, color: G.label },
  actions: { flexDirection: "row", gap: 8 },
  progressRow: { flexDirection: "row", justifyContent: "space-between" },
  progressText: { fontFamily: F.medium, fontSize: 13, color: G.label2 },
  track: { height: 6, borderRadius: 3, backgroundColor: G.fill, overflow: "hidden", alignItems: "flex-start" },
  fill: { height: 6, borderRadius: 3, backgroundColor: G.primary },
  addRow: { flexDirection: "row", gap: 10 },
  input: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: G.surface,
    borderWidth: 1,
    borderColor: G.sep,
    paddingHorizontal: 14,
    fontFamily: F.body,
    fontSize: 15,
    color: G.label,
  },
  addBtn: { width: 48, height: 48, borderRadius: 14, paddingHorizontal: 0 },
  hint: { fontFamily: F.body, fontSize: 12, color: G.label2, marginTop: 8 },
  empty: { alignItems: "center", paddingVertical: 48, gap: 10 },
  emptyTitle: { fontFamily: F.display700, fontSize: 22, color: G.label },
  emptyLink: { fontFamily: F.semi, fontSize: 14, color: G.primary },
  groupHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  deptImg: { width: 30, height: 30, resizeMode: "contain" },
  deptName: { flex: 1, fontFamily: F.display700, fontSize: 17, color: G.label },
  deptCount: { fontFamily: F.medium, fontSize: 13, color: G.label2 },
  card: { backgroundColor: G.surface, borderRadius: 16, borderWidth: 1, borderColor: G.sep },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  divider: { borderTopWidth: 1, borderTopColor: G.sep },
  itemText: { fontFamily: F.medium, fontSize: 15, color: G.label },
  struck: { textDecorationLine: "line-through" },
  source: { fontFamily: F.body, fontSize: 12, color: G.label3, marginTop: 2 },
  sheetTitle: { fontFamily: F.display700, fontSize: 20, color: G.label },
  sheetSub: { fontFamily: F.body, fontSize: 14, color: G.label2Strong },
  clearOption: {
    minHeight: 64,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: G.sepStrong,
    backgroundColor: G.surface,
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  clearDanger: { borderColor: G.dangerLine, backgroundColor: G.dangerSoft },
  clearTitle: { fontFamily: F.semi, fontSize: 16, color: G.label },
  clearSub: { fontFamily: F.body, fontSize: 13, color: G.label2Strong },
  clearNote: { fontFamily: F.body, fontSize: 13, color: G.label2Strong, textAlign: "center" },
});
