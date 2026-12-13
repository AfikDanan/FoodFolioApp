// Which recipes to suggest on Home and in the cook picker, by time of day.
// Pure: no React, no database, no Math.random (the order changes day to day).
import { MEAL_CATS } from "./mealCats";
import { dateKey } from "./recipeUtils";

/** בוקר 4-10, צהריים 11-15, otherwise ערב. */
export function mealForTime(date = new Date()) {
  const h = date.getHours();
  if (h >= 4 && h <= 10) return "בוקר";
  if (h >= 11 && h <= 15) return "צהריים";
  return "ערב";
}

const has = (list, words) => (list || []).some((x) => words.includes(x));
const titleHas = (title, words) => words.some((w) => (title || "").includes(w));

const BREAKFAST_TITLES = ["פנקייק", "קרפ", "חביתה", "שקשוקה", "וופל", "טוסט", "גרנולה", "דייסה", "ביצ", "יוגורט", "שייק", "לביבות", "בלינצ", "מאפין", "קרואסון", "פרנץ' טוסט"];
const NOT_BREAKFAST_TITLES = ["עוף", "בשר", "סטייק", "פרגי", "קציצ", "שניצל", "אורז", "מרק", "דג", "סלמון", "שוק", "כבד", "נקניק"];
// Contain a forbidden stem without being what it forbids.
const HARMLESS_TITLES = ["שוקולד", "דגנ"];
const SWEET_TITLES = ["עוגה", "עוגת", "עוגיות", "פנקייק", "קרפ", "וופל"];

/**
 * How well a recipe suits a meal: higher is better, 0 is neutral, and -Infinity
 * means the dish must never be suggested for it (meat at breakfast, dessert at dinner).
 * Uses the categories, the tags and keywords in the title.
 */
export function mealFit(recipe, meal) {
  const cat = recipe.cat || [];
  const tags = recipe.tags || [];
  const title = recipe.title || "";
  const isBreakfastCat = cat.includes("ארוחות בוקר");

  if (meal === "בוקר") {
    if (tags.includes("בשרי")) return -Infinity;
    if (!isBreakfastCat && has(cat, ["עיקריות", "מרקים", "תוספות"])) return -Infinity;
    // "שקשוקה" and "שוקולד" contain "שוק", "דגנים" contains "דג": take such words out first.
    const rest = [...BREAKFAST_TITLES, ...HARMLESS_TITLES].reduce((t, w) => t.split(w).join(" "), title);
    if (titleHas(rest, NOT_BREAKFAST_TITLES)) return -Infinity;
    let score = 0;
    if (isBreakfastCat) score += 10;
    if (cat.includes("מאפים")) score += 4;
    if (titleHas(title, BREAKFAST_TITLES)) score += 6;
    if (has(tags, ["חלבי", "מתוק"])) score += 2;
    return score;
  }

  if (meal === "צהריים" || meal === "ערב") {
    if (cat.includes("קינוחים")) return -Infinity;
    if (isBreakfastCat && !cat.includes("עיקריות")) return -Infinity;
    if (tags.includes("מתוק") || titleHas(title, SWEET_TITLES)) return -Infinity;
    let score = 0;
    if (cat.includes("עיקריות")) score += 10;
    if (cat.includes("תוספות")) score += 3;
    if (cat.includes("סלטים")) score += 3;
    if (cat.includes("מרקים")) score += meal === "ערב" ? 4 : 3;
    return score;
  }

  // Snacks: the categories the planner uses for them.
  return cat.some((c) => (MEAL_CATS[meal] || []).includes(c)) ? 5 : 0;
}

export const fitsMeal = (recipe, meal) => mealFit(recipe, meal) > 0;

// Small string hash (FNV-1a) so the same day and recipe always give the same rank.
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Recipes that fit `meal`, best score first and shuffled by the day among equals.
 * With fewer than 3 fitting, neutral (score 0) recipes top it up; recipes that
 * must never be suggested for the meal are never added, so it may return fewer.
 */
export function suggestForMeal(recipes, meal, { date = new Date(), limit = 6 } = {}) {
  const day = dateKey(date);
  const rank = (r) => hash(`${day}|${r.id}`);
  const scored = recipes.map((r) => ({ r, score: mealFit(r, meal) }));
  const order = (a, b) => b.score - a.score || rank(a.r) - rank(b.r) || a.r.id - b.r.id;
  const fit = scored.filter((x) => x.score > 0).sort(order);
  const neutral = scored.filter((x) => x.score === 0).sort(order);
  const picked = fit.length >= 3 ? fit : [...fit, ...neutral];
  return picked.slice(0, limit).map((x) => x.r);
}

export const mealHeading = (meal) => `מתאים לארוחת ${meal}`;
export const mealShort = (meal) => `מוצע ל${meal}`;
