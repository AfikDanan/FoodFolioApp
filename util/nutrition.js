import { apiPost } from "./api";
import { saveRecipeNutrition } from "./database";
import { parseIngredients, parseQty } from "./recipeUtils";

// Estimated nutrition (calories, macros, sodium) per serving and for the whole recipe.
// Fetched on demand from the backend and cached on the recipe, keyed by the ingredients + servings,
// so it is recomputed only when they change.
export const FIELDS = ["calories", "protein_g", "carbs_g", "fat_g", "fiber_g", "sugar_g", "sat_fat_g", "sodium_mg"];

// What the backend gets: at most 60 ingredients, amounts above zero, short strings.
function payloadIngredients(ingredients) {
  return ingredients
    .filter((i) => i && String(i.name || "").trim())
    .slice(0, 60)
    .map((i) => {
      const q = parseQty(i.quantity);
      return {
        name: String(i.name).trim().slice(0, 80),
        quantity: q > 0 && q < 100000 ? q : 1,
        unit: String(i.unit || "").slice(0, 20),
      };
    });
}

// Stable string for name|quantity|unit of every ingredient plus the servings.
export function nutritionKey(ingredients, servings) {
  const text = [servings, ...payloadIngredients(ingredients).map((i) => `${i.name}|${i.quantity}|${i.unit}`)].join("\n");
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const keyOfRecipe = (recipe) => nutritionKey(parseIngredients(recipe.ingredients), recipe.servings || 4);

// The cached estimate when it still matches the recipe, else null.
export function readCached(recipe) {
  try {
    const raw = recipe?.nutrition;
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!v || !v.per_serving || v.key !== keyOfRecipe(recipe)) return null;
    return v;
  } catch (e) {
    return null;
  }
}

export async function fetchNutrition(recipe) {
  const servings = recipe.servings || 4;
  const data = await apiPost("/nutrition", {
    recipe_title: String(recipe.title || "").slice(0, 120),
    servings,
    ingredients: payloadIngredients(parseIngredients(recipe.ingredients)),
  });
  const n = data.nutrition;
  const value = { key: keyOfRecipe(recipe), servings, total: n.total, per_serving: n.per_serving };
  try {
    await saveRecipeNutrition(recipe.id, JSON.stringify(value));
  } catch (e) {
    // a cache failure must not lose the estimate we just got
  }
  return value;
}

export function scaleTotal(perServing, n) {
  return Object.fromEntries(FIELDS.map((f) => [f, (Number(perServing?.[f]) || 0) * n]));
}

// calories and sodium: whole numbers; grams: whole from 10 up, else one decimal
export function formatValue(field, v) {
  const n = Number(v) || 0;
  if (field === "calories" || field === "sodium_mg") return String(Math.round(n));
  if (n >= 10) return String(Math.round(n));
  return String(Math.round(n * 10) / 10);
}

// "600 קלוריות · 22 ג׳ חלבון · 101 ג׳ פחמ׳ · 12 ג׳ שומן"
export function formatLine(p) {
  const f = (k) => formatValue(k, p[k]);
  return `${f("calories")} קלוריות · ${f("protein_g")} ג׳ חלבון · ${f("carbs_g")} ג׳ פחמ׳ · ${f("fat_g")} ג׳ שומן`;
}
