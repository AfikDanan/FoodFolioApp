// The home kitchen as the cooking scheduler sees it: how many dishes fit in the
// oven, how many burners there are, and which step uses which. Pure logic, no
// React and no database, so it can be tested on its own.

// Starting values; each person sets their own in Settings ("המטבח שלי").
export const DEFAULT_KITCHEN = { ovenSlots: 2, burners: 4 };
export const OVEN_SLOTS = [1, 4];
export const BURNERS = [2, 6];

// Two dishes share the oven only when their temperatures are this close.
const TEMP_GAP = 15;

const OVEN = /תנור|אופים|לאפות|נאפה|צולים|לצלות|גריל/;
const PREHEAT = /מחממים|מחמם|לחמם|חימום/;
const STOVE =
  /סיר|מחבת|על (?:ה)?אש|מבשלים|לבשל|מטגנים|לטגן|מקפיצים|מרתיחים|להרתיח|מצמצמים|מאדים|צורבים|משחימים|קולים|מזהיבים|ווק|wok/i;

/** "oven", "stove" or null (counter work, fridge, resting). Warming the oven up holds nothing. */
export function stepResource(text) {
  const s = String(text || "");
  if (OVEN.test(s)) return PREHEAT.test(s) && !/אופים|צולים|מכניסים/.test(s) ? null : "oven";
  if (STOVE.test(s)) return "stove";
  return null;
}

/** Oven temperature in °C named in a step ("180 מעלות", "200°"), or null. */
export function stepTemp(text) {
  const m = String(text || "").match(/(\d{2,3})\s*(?:מעלות|°)/);
  if (!m) return null;
  const t = Number(m[1]);
  return t >= 50 && t <= 300 ? t : null;
}

const LARGE = /תבנית גדולה|מגש התנור|מגש תנור|תבנית תנור/;

/** Oven slots a dish takes: 2 when it is doubled or baked on a big tray, else 1. */
export function dishOvenUnits(steps, factor = 1) {
  if (factor >= 2) return 2;
  return (steps || []).some((s) => LARGE.test(String(s || ""))) ? 2 : 1;
}

/** Can two dishes be in the oven together? A missing temperature fits anything. */
export function tempsFit(a, b) {
  if (a == null || b == null) return true;
  return Math.abs(a - b) <= TEMP_GAP;
}

const clamp = (n, [lo, hi], fallback) => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
};

/** A kitchen with numbers in range, for settings read from storage. */
export function normalizeKitchen(raw) {
  const k = raw && typeof raw === "object" ? raw : {};
  return {
    ovenSlots: clamp(k.ovenSlots ?? DEFAULT_KITCHEN.ovenSlots, OVEN_SLOTS, DEFAULT_KITCHEN.ovenSlots),
    burners: clamp(k.burners ?? DEFAULT_KITCHEN.burners, BURNERS, DEFAULT_KITCHEN.burners),
  };
}
