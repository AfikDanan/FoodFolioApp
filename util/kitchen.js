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

/** "oven", "stove" or null (counter work, fridge, resting). Warming the oven up holds nothing (see heatsOven). */
export function stepResource(text) {
  const s = String(text || "");
  if (OVEN.test(s)) return PREHEAT.test(s) && !/אופים|צולים|מכניסים/.test(s) ? null : "oven";
  if (STOVE.test(s)) return "stove";
  return null;
}

/** Does the step only heat the oven? It takes no slot, but it must not change the heat of a dish already baking. */
export const heatsOven = (text) => {
  const s = String(text || "");
  return /תנור/.test(s) && PREHEAT.test(s) && stepResource(s) === null;
};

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

// ---- Finishing by a set time --------------------------------------------

/** Spare minutes before serving: 10% of the kitchen time, 10 to 30 minutes. */
export const serveBuffer = (totalMin) => Math.min(30, Math.max(10, Math.round(totalMin * 0.1)));

/**
 * The Date at "HH:MM" on `day` (only the date part of `day` counts). With `now`,
 * a time today that passed over 12 hours ago means the coming night: at 22:00, "00:30" is tomorrow's.
 */
export function finishDate(day, hhmm, now = null) {
  const [h, m] = String(hhmm).split(":").map(Number);
  const at = (plusDays) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + plusDays, h || 0, m || 0);
  const isToday = !!now && day.toDateString() === now.toDateString();
  return isToday && now - at(0) > 12 * 3600000 ? at(1) : at(0);
}

/** "HH:MM" moved by deltaMin, wrapping around midnight. */
export function shiftTime(hhmm, deltaMin) {
  const [h, m] = String(hhmm).split(":").map(Number);
  const total = ((((h || 0) * 60 + (m || 0) + deltaMin) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * When to start so everything is ready by finishAt: kitchen time plus a
 * serving buffer, counted back on real dates (so after midnight works).
 * late: that start has passed; readyIfNow: when it would be ready if started now.
 */
export function planStart({ totalMin, finishAt, now }) {
  const bufferMin = serveBuffer(totalMin);
  const span = (totalMin + bufferMin) * 60000;
  const startAt = new Date(finishAt.getTime() - span);
  return {
    startAt,
    bufferMin,
    late: startAt.getTime() < now.getTime(),
    readyIfNow: new Date(now.getTime() + span),
  };
}

/** A valid "HH:MM" or null. */
export const normalizeTime = (v) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || "")) ? v : null);

export const clockOf = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/**
 * The line that says when to start so the food is ready at `finishBy` on `date`
 * ("YYYY-MM-DD"); null when no finish time is set.
 */
export function startLine({ totalMin, date, finishBy, now = new Date() }) {
  if (!normalizeTime(finishBy)) return null;
  const [y, mo, d] = String(date).split("-").map(Number);
  const r = planStart({ totalMin, finishAt: finishDate(new Date(y, mo - 1, d), finishBy, now), now });
  return r.late
    ? `כבר מאוחר להתחיל ב־${clockOf(r.startAt)} · אם מתחילים עכשיו, מוכן ב־${clockOf(r.readyIfNow)}`
    : `מתחילים ב־${clockOf(r.startAt)} כדי לסיים עד ${finishBy}`;
}
