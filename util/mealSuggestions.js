// Which recipes to suggest on Home and in the cook picker, by time of day.
// Pure: no React, no database, no Math.random (the order changes day to day).
import { MEAL_CATS } from "./planner";
import { dateKey } from "./recipeUtils";

/** בוקר 4-10, צהריים 11-15, otherwise ערב. */
export function mealForTime(date = new Date()) {
  const h = date.getHours();
  if (h >= 4 && h <= 10) return "בוקר";
  if (h >= 11 && h <= 15) return "צהריים";
  return "ערב";
}

export const fitsMeal = (recipe, meal) => (recipe.cat || []).some((c) => (MEAL_CATS[meal] || []).includes(c));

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
 * Recipes that fit `meal`, shuffled by the day. With fewer than 3 fitting, the
 * rest of the recipes top it up (fitting ones always first).
 */
export function suggestForMeal(recipes, meal, { date = new Date(), limit = 6 } = {}) {
  const day = dateKey(date);
  const rank = (r) => hash(`${day}|${r.id}`);
  const byDay = (a, b) => rank(a) - rank(b) || a.id - b.id;
  const fit = recipes.filter((r) => fitsMeal(r, meal)).sort(byDay);
  const picked = fit.length >= 3 ? fit : [...fit, ...recipes.filter((r) => !fitsMeal(r, meal)).sort(byDay)];
  return picked.slice(0, limit);
}

export const mealHeading = (meal) => `מתאים לארוחת ${meal}`;
export const mealShort = (meal) => `מוצע ל${meal}`;
