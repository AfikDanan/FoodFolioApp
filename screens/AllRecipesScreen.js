import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Image,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  fetchAllRecipesWithCategories,
  fetchAllCategories,
  deleteCategoryById,
} from "../util/database";
import { Segmented, EmptyState, useToast } from "../components/UI/kit";
import RecipeBrowser, { useRecipeFilter } from "../components/RecipeBrowser";
import { shareRecipes } from "../util/shareRecipes";
import getImageSource from "../util/image";
import { count } from "../util/hebrew";
import Button from "../components/UI/Button";
import { F, G, SCREEN_PAD, useTabBarSpace } from "../constants/theme";
import { categoryList, hasPhoto, tintFor } from "../util/recipeUtils";

const DEFAULT_CATEGORY = "מועדפים";

function AllRecipesScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const toast = useToast();
  const searchRef = useRef(null);
  const [mode, setMode] = useState("all");
  const [recipes, setRecipes] = useState([]);
  const [categories, setCategories] = useState([]);
  // Picking recipes to share as one PDF: null when not picking, else a Set of ids.
  const [picked, setPicked] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [status, setStatus] = useState("loading"); // loading | ready | error

  const load = useCallback(async () => {
    try {
      const [r, c] = await Promise.all([
        fetchAllRecipesWithCategories(),
        fetchAllCategories(),
      ]);
      setRecipes(r || []);
      setCategories(c || []);
      setStatus("ready");
    } catch (e) {
      console.warn("Loading recipes failed:", e);
      // a failed refresh keeps what is already on screen
      setStatus((prev) => (prev === "ready" ? "ready" : "error"));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Home's search box focuses the field here.
  const focusToken = route.params?.focusSearch;
  useEffect(() => {
    if (focusToken) {
      setMode("all");
      setTimeout(() => searchRef.current?.focus(), 250);
    }
  }, [focusToken]);

  const filter = useRecipeFilter(recipes);
  const { filtered, cat: catFilter, setCat: setCatFilter } = filter;
  const categoryNames = useMemo(() => categories.map((c) => c.name), [categories]);

  const openCategory = (name) => {
    setCatFilter(name);
    setMode("all");
  };

  const togglePick = (id) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const allVisiblePicked = !!picked && filtered.length > 0 && filtered.every((r) => picked.has(r.id));

  const pickAllVisible = () =>
    setPicked(allVisiblePicked ? new Set() : new Set(filtered.map((r) => r.id)));

  const sharePicked = async () => {
    const rows = recipes.filter((r) => picked.has(r.id));
    if (!rows.length || sharing) return;
    // A whole category shared at once is titled after it.
    const wholeCategory =
      catFilter && rows.length === filtered.length && allVisiblePicked ? catFilter : undefined;
    setSharing(true);
    try {
      await shareRecipes(rows, { title: wholeCategory });
      setPicked(null);
    } finally {
      setSharing(false);
    }
  };

  const confirmDeleteCategory = (cat) => {
    if (cat.name === DEFAULT_CATEGORY) return;
    Alert.alert("מחיקת קטגוריה", `למחוק את ״${cat.name}״? המתכונים עצמם יישארו.`, [
      { text: "ביטול", style: "cancel" },
      {
        text: "מחיקה",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteCategoryById(cat.id);
          } catch (e) {
            console.warn("Deleting category failed:", e);
            toast("לא הצלחנו למחוק את הקטגוריה. נסו שוב");
            return;
          }
          if (catFilter === cat.name) setCatFilter(null);
          load();
        },
      },
    ]);
  };

  const categoryTile = (cat) => {
    const inCat = recipes.filter((r) => categoryList(r).includes(cat.name));
    const cover = hasPhoto(cat.image) ? cat.image : inCat.find((r) => hasPhoto(r.image))?.image;
    return (
      <TouchableOpacity
        key={cat.id}
        activeOpacity={0.85}
        style={[styles.catTile, { backgroundColor: tintFor(cat.id, cat.name) }]}
        onPress={() => openCategory(cat.name)}
        onLongPress={() => confirmDeleteCategory(cat)}
      >
        {cover && (
          <Image
            source={getImageSource(cover)}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
          />
        )}
        <LinearGradient
          colors={G.surfaceFade}
          locations={[0, 0.65]}
          style={styles.catFade}
        >
          <Text style={styles.catName} numberOfLines={1}>
            {cat.name}
          </Text>
          <Text style={styles.catCount}>{count(inCat.length, "מתכון אחד", "מתכונים")}</Text>
        </LinearGradient>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.root}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 10, paddingBottom: tabSpace },
          picked && { paddingBottom: tabSpace + 74 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleRow}>
          <Text style={styles.title}>המתכונים שלי</Text>
          {mode === "all" && recipes.length > 0 ? (
            <TouchableOpacity
              style={styles.pickToggle}
              onPress={() => setPicked(picked ? null : new Set())}
            >
              <Ionicons name={picked ? "close" : "share-outline"} size={16} color={G.label} />
              <Text style={styles.pickToggleText}>{picked ? "ביטול" : "שיתוף כמה"}</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.count}>{count(recipes.length, "מתכון אחד", "מתכונים")}</Text>
          )}
        </View>

        <Segmented
          value={mode}
          onChange={(m) => {
            setMode(m);
            setPicked(null);
          }}
          options={[
            { key: "all", label: "כל המתכונים" },
            { key: "cats", label: "קטגוריות" },
          ]}
        />

        {status === "loading" ? (
          <ActivityIndicator testID="recipes-loading" size="large" color={G.primary} style={styles.state} />
        ) : status === "error" ? (
          <EmptyState text="לא הצלחנו לטעון את המתכונים">
            <Button size="sm" variant="secondary" title="ניסיון חוזר" onPress={load} />
          </EmptyState>
        ) : mode === "all" ? (
          <RecipeBrowser
            recipes={recipes}
            filter={filter}
            categories={categoryNames}
            searchRef={searchRef}
            picked={picked}
            onTogglePick={togglePick}
            onOpenRecipe={(r) => navigation.navigate("RecipeDisplay", { recipeId: r.id })}
            onAddRecipe={() => navigation.navigate("AddRecipe", { start: "link", at: Date.now() })}
          />
        ) : (
          <View style={styles.catGrid}>
            {categories.map(categoryTile)}
            <TouchableOpacity
              activeOpacity={0.8}
              style={[styles.catTile, styles.catNew]}
              onPress={() => navigation.navigate("AddCategory")}
            >
              <Ionicons name="add" size={26} color={G.label2} />
              <Text style={styles.catNewText}>קטגוריה חדשה</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {!!picked && mode === "all" && (
        <View style={[styles.pickBar, { bottom: tabSpace - 8 }]}>
          <TouchableOpacity onPress={pickAllVisible} style={styles.pickAll}>
            <Text style={styles.pickAllText}>{allVisiblePicked ? "ניקוי" : "בחירת הכל"}</Text>
          </TouchableOpacity>
          <Button
            size="sm"
            icon="document-text-outline"
            style={styles.pickShare}
            disabled={picked.size === 0 || sharing}
            onPress={sharePicked}
            title={sharing ? "מכין PDF…" : picked.size === 0 ? "בחרו מתכונים לשיתוף" : `שיתוף ${count(picked.size, "מתכון אחד", "מתכונים")} כ-PDF`}
          />
        </View>
      )}
    </View>
  );
}

export default AllRecipesScreen;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.bg },
  content: { paddingHorizontal: SCREEN_PAD, paddingBottom: 28, gap: 14 },
  titleRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" },
  title: { fontFamily: F.display900, fontSize: 30, color: G.label },
  count: { fontFamily: F.medium, fontSize: 14, color: G.label2 },
  pickToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: G.surface,
    borderWidth: 1,
    borderColor: G.sep,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  pickToggleText: { fontFamily: F.medium, fontSize: 14, color: G.label },
  pickBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: SCREEN_PAD,
    paddingVertical: 12,
    backgroundColor: G.bg,
    borderTopWidth: 1,
    borderTopColor: G.sep,
  },
  pickAll: { paddingVertical: 10, paddingHorizontal: 4 },
  pickShare: { flex: 1, height: 44, borderRadius: 22 },
  pickAllText: { fontFamily: F.semi, fontSize: 15, color: G.primary },
  state: { marginTop: 40 },
  catGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  catTile: { width: "48%", height: 150, borderRadius: 20, overflow: "hidden" },
  catFade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 14,
    paddingBottom: 12,
    paddingTop: 36,
  },
  catName: { fontFamily: F.display700, fontSize: 19, color: G.label },
  catCount: { fontFamily: F.medium, fontSize: 12, color: G.label2 },
  catNew: {
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: G.sepStrong,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  catNewText: { fontFamily: F.semi, fontSize: 14, color: G.label2 },
});
