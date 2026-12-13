import { useEffect, useState } from "react";
import { getMeta, setMeta } from "./database";
import { normalizeDiet } from "./diet";
import { normalizeKitchen } from "./kitchen";

// Personal preferences kept on the device: how cooking screens behave and what
// the household eats. One JSON value, loaded once at start, shared through a hook.
export const COOK_VIEWS = ["guided", "board"];

// How the recipe page shows nutrition: a line in the header, or a button that opens a card.
export const NUTRITION_MODES = ["inline", "button"];

export const REMINDER_LEADS = [0, 15, 30, 60];

// Notify when it is time to start cooking: on or off, and how many minutes early.
function normalizeReminder(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  return { on: r.on !== false, lead: REMINDER_LEADS.includes(r.lead) ? r.lead : 15 };
}

function normalizeConsent(raw) {
  if (!raw || typeof raw !== "object" || typeof raw.version !== "string" || !raw.version) return null;
  const at = typeof raw.at === "string" && !Number.isNaN(Date.parse(raw.at)) ? raw.at : null;
  return { version: raw.version, at };
}

export function normalizePrefs(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  return {
    // Show each ingredient's amount next to its name inside the cooking steps.
    stepQuantities: p.stepQuantities !== false,
    // Cut and measure for all the dishes once, before the heat goes on (util/prepList.js).
    prepFirst: p.prepFirst !== false,
    // The view that opens first when cooking several recipes together.
    cookView: COOK_VIEWS.includes(p.cookView) ? p.cookView : "guided",
    diet: normalizeDiet(p.diet),
    // Oven slots and burners, used to plan cooking several recipes together.
    kitchen: normalizeKitchen(p.kitchen),
    reminder: normalizeReminder(p.reminder),
    nutritionMode: NUTRITION_MODES.includes(p.nutritionMode) ? p.nutritionMode : "inline",
    // Share anonymous usage data (util/telemetry.js); on until the person switches it off.
    telemetry: p.telemetry !== false,
    // The privacy policy version the person approved, and when (util/privacyConsent.js); null until they do.
    privacyConsent: normalizeConsent(p.privacyConsent),
  };
}

const KEY = "prefs";
let current = normalizePrefs(null);
const listeners = new Set();

export const getPrefs = () => current;

export async function loadPrefs() {
  try {
    const raw = await getMeta(KEY);
    current = normalizePrefs(raw ? JSON.parse(raw) : null);
  } catch (e) {
    current = normalizePrefs(null);
  }
  listeners.forEach((fn) => fn(current));
  return current;
}

// Merge a partial change, for example savePrefs({ cookView: "board" }).
export async function savePrefs(patch) {
  current = normalizePrefs({ ...current, ...patch });
  listeners.forEach((fn) => fn(current));
  await setMeta(KEY, JSON.stringify(current));
}

export const saveKitchen = (patch) => savePrefs({ kitchen: { ...current.kitchen, ...patch } });

export const saveReminder = (patch) => savePrefs({ reminder: { ...current.reminder, ...patch } });

export const saveDiet = (patch) => savePrefs({ diet: { ...current.diet, ...patch } });

export function usePrefs() {
  const [prefs, setPrefs] = useState(current);
  useEffect(() => {
    listeners.add(setPrefs);
    setPrefs(current);
    return () => listeners.delete(setPrefs);
  }, []);
  return prefs;
}
