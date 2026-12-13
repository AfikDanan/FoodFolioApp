import { fetchMealPlan, replaceMealPlan, getMeta, setMeta } from "./database";
import { normalizeTime } from "./kitchen";
import { dateKey } from "./recipeUtils";

// The plan is a flat map { "YYYY-MM-DD|meal": recipeId } plus a map of prep tags
// { key: "fridge" | "freeze" } for slots filled by batch cooking.
export async function loadPlan() {
  const rows = (await fetchMealPlan()) || [];
  const plan = {};
  const prep = {};
  for (const r of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.day)) continue; // old weekday-name rows
    const key = `${r.day}|${r.meal_type}`;
    plan[key] = r.recipe_id;
    if (r.prep_state) prep[key] = r.prep_state;
  }
  return { plan, prep };
}

export function savePlan(plan, prep = {}) {
  const slots = {};
  for (const [key, id] of Object.entries(plan)) {
    slots[key] = { id, prep: prep[key] || null };
  }
  return replaceMealPlan(slots);
}

// ---- The cooking day ------------------------------------------------------
// One planned cooking day: when, for how many days and people, and what to cook.
// { date: "YYYY-MM-DD", days, meals: [...], people, picks: { recipeId: meals },
//   slots: [plan keys it filled], shopping: bool (ingredients sent to the list),
//   finishBy: "HH:MM" | null (the time the food should be ready, null = just start) }
export function normalizeCookSession(raw) {
  const s = raw && typeof raw === "object" ? raw : null;
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s.date || "")) return null;
  const picks = {};
  for (const [id, k] of Object.entries(s.picks || {})) {
    if (Number(k) > 0) picks[id] = Math.round(Number(k));
  }
  if (!Object.keys(picks).length) return null;
  return {
    date: s.date,
    days: Math.min(7, Math.max(1, Number(s.days) || 5)),
    meals: Array.isArray(s.meals) ? s.meals.filter((m) => typeof m === "string") : [],
    people: Math.min(20, Math.max(1, Number(s.people) || 2)),
    picks,
    slots: Array.isArray(s.slots) ? s.slots.filter((k) => typeof k === "string") : [],
    shopping: !!s.shopping,
    finishBy: normalizeTime(s.finishBy),
  };
}

export async function loadCookSession() {
  try {
    const raw = await getMeta("cook_session");
    return raw ? normalizeCookSession(JSON.parse(raw)) : null;
  } catch (e) {
    return null;
  }
}

export async function saveCookSession(session) {
  const clean = normalizeCookSession(session);
  await setMeta("cook_session", clean ? JSON.stringify(clean) : "");
  return clean;
}

// A cooking session in progress (which step each recipe is on, running timers),
// so leaving the screen or the app does not lose the place.
export async function loadCookRun() {
  try {
    const raw = await getMeta("cook_run");
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}
export const saveCookRun = (state) => setMeta("cook_run", state ? JSON.stringify(state) : "");

// The place in a single recipe's cooking screen: { recipeId, step, timers }, so leaving it does not lose a running timer.
const COOK_STEP_HOURS = 12;
export async function loadCookStep(recipeId, now = Date.now()) {
  try {
    const s = JSON.parse((await getMeta("cook_step")) || "null");
    if (!s || s.recipeId !== recipeId || !(now - s.at < COOK_STEP_HOURS * 3600000)) return null;
    return { step: Number(s.step) || 0, timers: s.timers && typeof s.timers === "object" ? s.timers : {} };
  } catch (e) {
    return null;
  }
}
export const saveCookStep = async (state) =>
  setMeta("cook_step", state ? JSON.stringify({ ...state, at: Date.now() }) : "");

// ---- A planned cook ---------------------------------------------------------
// Recipes picked in "בחר מתכונים לבישול" for another day (or today at a set finish time):
// { date: "YYYY-MM-DD", finishBy: "HH:MM" | null, items: [{ id, servings }], at }
// Home shows it as a card until it is started or cancelled; one at a time.
export async function loadPlannedCook(now = new Date()) {
  try {
    const raw = await getMeta("planned_cook");
    const p = raw ? JSON.parse(raw) : null;
    if (!p || typeof p !== "object" || !/^\d{4}-\d{2}-\d{2}$/.test(p.date || "")) return null;
    if (p.date < dateKey(now)) return null; // the day has passed
    const items = Array.isArray(p.items)
      ? p.items.filter((it) => it && Number.isFinite(Number(it.id))).map((it) => ({ id: Number(it.id), servings: Number(it.servings) || 0 }))
      : [];
    if (!items.length) return null;
    return { date: p.date, finishBy: normalizeTime(p.finishBy), items, at: Number(p.at) || 0 };
  } catch (e) {
    return null;
  }
}

export const savePlannedCook = (planned) =>
  setMeta(
    "planned_cook",
    planned ? JSON.stringify({ date: planned.date, finishBy: normalizeTime(planned.finishBy), items: planned.items, at: planned.at || Date.now() }) : ""
  );
