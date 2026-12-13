import React, { useMemo, useState } from "react";
import { View, Text, TextInput, ScrollView, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Chip, RecipeImage, Checkbox, EmptyState } from "./UI/kit";
import Button from "./UI/Button";
import { G, F, SCREEN_PAD } from "../constants/theme";
import { categoryList, parseIngredients, parseJsonList, recipeTimeLabel } from "../util/recipeUtils";

/**
 * The filter state of a recipe list: search text (name, ingredient or tag), one category,
 * one tag, and an optional "suggested" set of ids. The category and the suggestion chips are
 * one choice (picking one clears the other). `filtered` keeps the order of `recipes`.
 * A screen that needs the filtered list itself (to pick all visible) calls this and hands the
 * result to <RecipeBrowser filter={...}>.
 */
export function useRecipeFilter(recipes, { suggested, initial } = {}) {
  const [query, setQuery] = useState("");
  const [cat, setCategory] = useState(initial?.category || null);
  const [tag, setTag] = useState(initial?.tag || null);
  const [onlySuggested, setOnlySuggested] = useState(!!initial?.suggested && !!suggested?.ids?.length);

  const setCat = (name) => {
    setCategory(name);
    if (name) setOnlySuggested(false);
  };
  const pickSuggested = (on) => {
    setOnlySuggested(on);
    if (on) setCategory(null);
  };
  const clear = () => {
    setQuery("");
    setCategory(null);
    setTag(null);
    setOnlySuggested(false);
  };

  const ids = useMemo(() => new Set(suggested?.ids || []), [suggested]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recipes.filter((r) => {
      if (onlySuggested && !ids.has(r.id)) return false;
      if (cat && !categoryList(r).includes(cat)) return false;
      if (tag && !parseJsonList(r.tags).includes(tag)) return false;
      if (!q) return true;
      if (r.title.toLowerCase().includes(q)) return true;
      if (parseJsonList(r.tags).some((t) => t.toLowerCase().includes(q))) return true;
      return parseIngredients(r.ingredients).some((i) => String(i.name || "").toLowerCase().includes(q));
    });
  }, [recipes, query, cat, tag, onlySuggested, ids]);

  return { query, setQuery, cat, setCat, tag, setTag, onlySuggested, pickSuggested, clear, filtered };
}

/**
 * Search box, filter chips (suggestion, categories, tags) and the recipe grid, shared by the recipes
 * page and the "בחר מתכונים לבישול" picker. Renders a fragment: the parent supplies the padding and gap.
 *
 * recipes        database rows (tags and ingredients as stored)
 * picked         Set of ids when picking (cards toggle and show a checkbox), else null
 * onTogglePick   (id) => void
 * onOpenRecipe   (recipe) => void, used when not picking
 * pickable       (recipe) => bool; an unpickable card is dimmed, without a checkbox, and shows unpickableNote
 * suggested      { label, ids }: adds a first chip that filters to those ids
 * initial        { suggested, category, tag }: the filter to open with
 * categories     category names to offer (default: the ones the recipes use, most used first)
 * filter         result of useRecipeFilter, when the screen owns the filter state
 * searchRef      ref of the search input
 * onAddRecipe    shown as an action when there are no recipes at all
 */
export default function RecipeBrowser({
  recipes,
  picked = null,
  onTogglePick,
  onOpenRecipe,
  pickable,
  unpickableNote,
  suggested,
  initial,
  categories,
  filter,
  searchRef,
  onAddRecipe,
}) {
  const own = useRecipeFilter(recipes, { suggested, initial });
  const f = filter || own;

  const categoryCounts = useMemo(() => {
    const counts = {};
    for (const r of recipes) for (const c of categoryList(r)) counts[c] = (counts[c] || 0) + 1;
    return counts;
  }, [recipes]);
  const categoryNames = useMemo(
    () =>
      categories ||
      Object.keys(categoryCounts).sort((a, b) => categoryCounts[b] - categoryCounts[a] || a.localeCompare(b, "he")),
    [categories, categoryCounts]
  );

  // Every tag, most used first (no cap: a missing tag cannot be filtered on).
  const allTags = useMemo(() => {
    const counts = {};
    for (const r of recipes) for (const t of parseJsonList(r.tags)) counts[t] = (counts[t] || 0) + 1;
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b, "he"));
  }, [recipes]);

  const hasSuggested = !!suggested?.ids?.length;
  const noCategoryFilter = !f.cat && !f.onlySuggested;

  return (
    <>
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={G.label} />
        <TextInput
          ref={searchRef}
          style={styles.input}
          value={f.query}
          onChangeText={f.setQuery}
          placeholder="שם מתכון, מרכיב או תגית"
          placeholderTextColor={G.label3}
          accessibilityLabel="חיפוש מתכון"
          returnKeyType="search"
        />
      </View>

      {(categoryNames.length > 0 || hasSuggested) && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.bleed}
          contentContainerStyle={{ paddingHorizontal: SCREEN_PAD, gap: 8 }}
        >
          {hasSuggested && (
            <Chip on={f.onlySuggested} label={suggested.label} onPress={() => f.pickSuggested(!f.onlySuggested)} />
          )}
          <Chip on={noCategoryFilter} label={`הכל · ${recipes.length}`} onPress={() => (f.pickSuggested(false), f.setCat(null))} />
          {categoryNames.map((name) => (
            <Chip
              key={name}
              on={f.cat === name}
              label={`${name} · ${categoryCounts[name] || 0}`}
              onPress={() => f.setCat(f.cat === name ? null : name)}
            />
          ))}
        </ScrollView>
      )}

      {allTags.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.bleed}
          contentContainerStyle={{ paddingHorizontal: SCREEN_PAD, gap: 8 }}
        >
          {allTags.map((t) => (
            <Chip key={t} label={t} on={f.tag === t} onPress={() => f.setTag(f.tag === t ? null : t)} />
          ))}
        </ScrollView>
      )}

      {f.filtered.length === 0 ? (
        <EmptyState text={recipes.length ? "לא נמצאו מתכונים" : "עדיין אין מתכונים"}>
          {/* never a dead end: drop the filters, or add the first recipe */}
          {recipes.length > 0 ? (
            <Button size="sm" variant="secondary" title="ניקוי סינון" onPress={f.clear} />
          ) : (
            !!onAddRecipe && <Button size="sm" title="הוספת מתכון" onPress={onAddRecipe} />
          )}
        </EmptyState>
      ) : (
        <View style={styles.grid}>
          {f.filtered.map((r) => {
            const canPick = !picked || !pickable || pickable(r);
            const on = !!picked?.has(r.id);
            return (
              <TouchableOpacity
                key={r.id}
                activeOpacity={0.85}
                style={[styles.card, !canPick && styles.cardDim]}
                disabled={!canPick}
                accessibilityRole="button"
                accessibilityLabel={r.title}
                accessibilityState={{ selected: on, disabled: !canPick }}
                onPress={() => (picked ? onTogglePick?.(r.id) : onOpenRecipe?.(r))}
              >
                <RecipeImage recipe={r} style={[styles.cardImg, on && styles.cardImgPicked]}>
                  {!!picked && canPick && (
                    <View testID={`pick-${r.id}`} style={styles.pickBadge} pointerEvents="none">
                      <Checkbox checked={on} onPress={() => onTogglePick?.(r.id)} />
                    </View>
                  )}
                  {!!recipeTimeLabel(r) && (
                    <View style={styles.timePill}>
                      <Ionicons name="time-outline" size={13} color={G.label} />
                      <Text style={styles.timeText}>{recipeTimeLabel(r)}</Text>
                    </View>
                  )}
                </RecipeImage>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {r.title}
                </Text>
                {!canPick && !!unpickableNote ? (
                  <Text style={styles.cardCat}>{unpickableNote}</Text>
                ) : (
                  !!categoryList(r)[0] && <Text style={styles.cardCat}>{categoryList(r)[0]}</Text>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  searchBox: {
    height: 46,
    borderRadius: 14,
    backgroundColor: G.surface,
    borderWidth: 1,
    borderColor: G.sep,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
  },
  input: { flex: 1, fontFamily: F.body, fontSize: 15, color: G.label },
  bleed: { marginHorizontal: -SCREEN_PAD, flexGrow: 0 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 18 },
  card: { width: "48%", gap: 6 },
  cardDim: { opacity: 0.55 },
  cardImg: { width: "100%", aspectRatio: 1 / 1.05, borderRadius: 18 },
  cardImgPicked: { borderWidth: 3, borderColor: G.primary },
  pickBadge: {
    position: "absolute",
    top: 10,
    left: 10,
    padding: 3,
    borderRadius: 16,
    backgroundColor: G.surfaceGlass,
  },
  timePill: {
    position: "absolute",
    bottom: 8,
    end: 8,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 9,
    backgroundColor: G.surfaceGlass,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  timeText: { fontFamily: F.semi, fontSize: 12, color: G.label },
  cardTitle: { fontFamily: F.semi, fontSize: 15, lineHeight: 19, color: G.label },
  cardCat: { fontFamily: F.body, fontSize: 12, color: G.label2, marginTop: -3 },
});
