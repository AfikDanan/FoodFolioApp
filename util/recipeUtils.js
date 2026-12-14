import { departments } from "../constants/recipeConstants";
import { singularUnits } from "./unitConversion";

const SNAPS = [
  [0, ""],
  [0.125, "⅛"],
  [0.25, "¼"],
  [1 / 3, "⅓"],
  [0.5, "½"],
  [2 / 3, "⅔"],
  [0.75, "¾"],
  [1, ""],
];

// Quantities >= 10 round to an integer; below that the fraction snaps to the
// nearest of ¼ ⅓ ½ ⅔ ¾.
export function formatQty(value) {
  const n = Number(value);
  if (!isFinite(n) || n <= 0) return "¼";
  if (n < 0.1875) return "⅛"; // a pinch is not a quarter
  if (n >= 10) return String(Math.round(n));
  let whole = Math.floor(n);
  const frac = n - whole;
  let best = SNAPS[0];
  for (const s of SNAPS) {
    if (Math.abs(s[0] - frac) < Math.abs(best[0] - frac)) best = s;
  }
  if (best[0] === 1) whole += 1;
  const glyph = best[1];
  if (whole === 0) return glyph || "¼";
  return `${whole}${glyph}`;
}

// "1/2", "1.5", "2" -> number
export function parseQty(q) {
  if (typeof q === "number") return q;
  if (!q) return 1;
  const s = String(q).trim().replace(",", ".");
  const frac = s.match(/^(\d+)?\s*(\d+)\/(\d+)$/);
  if (frac) {
    const whole = frac[1] ? parseInt(frac[1], 10) : 0;
    return whole + parseInt(frac[2], 10) / parseInt(frac[3], 10);
  }
  const n = parseFloat(s);
  return isFinite(n) ? n : 1;
}

// totalTime is free text ("30 דקות", "שעה", "1:30", ...). Returns minutes or null.
export function parseMinutes(text) {
  if (text === null || text === undefined) return null;
  const s = String(text);
  if (!/\d|שעה|שעתיים/.test(s)) return null;
  let minutes = 0;
  if (/שעתיים/.test(s)) minutes += 120;
  const colon = s.match(/(\d+):(\d{2})/);
  if (colon) return parseInt(colon[1], 10) * 60 + parseInt(colon[2], 10);
  const hours = s.match(/(\d+(?:[.,]\d+)?)\s*(?:שעות|שעה|ש['׳]?)(?!\S*ני)/);
  if (hours) minutes += Math.round(parseFloat(hours[1].replace(",", ".")) * 60);
  else if (/(^|\s)שעה/.test(s) && !/שעתיים/.test(s)) minutes += 60;
  const mins = s.match(/(\d+)\s*(?:דקות|דקה|דק)/);
  if (mins) minutes += parseInt(mins[1], 10);
  else if (!hours && !/שעה|שעתיים/.test(s)) {
    const bare = s.match(/(\d+)/);
    if (bare) minutes += parseInt(bare[1], 10);
  }
  return minutes > 0 ? minutes : null;
}

export function timeLabel(minutes) {
  if (!minutes) return "";
  if (minutes < 60) return `${minutes} דק׳`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} ש׳ ${m} דק׳` : `${h} ש׳`;
}

export function recipeTimeLabel(recipe) {
  const m = parseMinutes(recipe?.totalTime);
  return m ? timeLabel(m) : "";
}

export function parseIngredients(raw) {
  try {
    let v = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (typeof v === "string") v = JSON.parse(v);
    return Array.isArray(v) ? v : [];
  } catch (e) {
    return [];
  }
}

// A stored step is its text, or { text, group } when it belongs to a part of the dish.
const stepEntry = (s) =>
  s && typeof s === "object" ? { text: String(s.text ?? ""), group: groupOf(s) } : { text: String(s), group: null };

// Instructions are stored as {"1": step, "2": step}; returns [{ text, group }] in order.
function stepEntries(raw) {
  try {
    let v = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (typeof v === "string") v = JSON.parse(v);
    if (v && typeof v === "object") {
      const list = Array.isArray(v)
        ? v
        : Object.keys(v)
            .sort((a, b) => Number(a) - Number(b))
            .map((k) => v[k]);
      return list.map(stepEntry).filter((s) => s.text);
    }
  } catch (e) {
    if (typeof raw === "string" && raw.trim()) {
      return raw.split("\n").filter((l) => l.trim()).map(stepEntry);
    }
  }
  return [];
}

/** The steps' texts, in order. */
export const parseSteps = (raw) => stepEntries(raw).map((s) => s.text);

/** The part of the dish ("לקרם") each step of parseSteps is in, or null. */
export const parseStepGroups = (raw) => stepEntries(raw).map((s) => s.group);

/** The part's name where it starts, so it is shown once above its steps; else null. */
export const stepHeading = (groups, i) => (groups?.[i] && groups[i] !== groups[i - 1] ? groups[i] : null);

/** A step's number as shown: it starts again at 1 in each part of the dish. */
export function stepNumber(groups, i) {
  let n = 1;
  for (let k = i; k > 0 && !stepHeading(groups, k); k--) n++;
  return n;
}

/** Steps as they are stored. groups: the part of each step, same order (optional). */
export function stepsToObject(steps, groups) {
  const out = {};
  steps.forEach((text, i) => {
    out[i + 1] = groups?.[i] ? { text, group: groups[i] } : text;
  });
  return out;
}

export const UNIT_MAP = {
  גרם: "גרם",
  גר: "גרם",
  'ק"ג': 'ק"ג',
  קילו: 'ק"ג',
  קילוגרם: 'ק"ג',
  ליטר: "ליטר",
  'מ"ל': 'מ"ל',
  כוס: "כוס",
  כוסות: "כוס",
  כף: "כף",
  כפות: "כף",
  כפית: "כפית",
  כפיות: "כפית",
  יחידה: "יחידה",
  יחידות: "יחידה",
  קורט: "קורט",
  שן: "שן",
  שיני: "שן",
  צרור: "צרור",
  צרורות: "צרור",
  חבילה: "חבילה",
  חבילות: "חבילה",
  קופסה: "קופסה",
  קופסאות: "קופסה",
  פחית: "קופסה",
  פחיות: "קופסה",
  פרוסה: "פרוסה",
  פרוסות: "פרוסה",
};

const KEYWORDS = [
  ["תבלינים", ["מלח", "כמון", "פפריקה", "כורכום", "קינמון", "פלפל שחור", "זעתר", "אורגנו", "הל"]],
  ["מוצרי חלב וביצים", ["חלב", "גבינ", "יוגורט", "ביצ", "חמאה", "שמנת", "פרמזן", "פטה", "לבנה", "קוטג"]],
  ["בשר ועוף", ["עוף", "בקר", "בשר", "הודו", "כרעיים", "שניצל", "טחון", "ירכיים"]],
  ["דגים", ["דג", "סלמון", "לברק", "טונה", "דניס", "בורי"]],
  ["לחם", ["לחם", "פית", "חלה", "לחמני", "בגט"]],
  // before "ממתקים" so sugar and cocoa land with the baking staples
  ["יבשים ואפייה", ["קמח", "סוכר", "אורז", "פסטה", "ספגטי", "קוסקוס", "בורגול", "סולת", "שיבולת", "עדשים", "אגוז", "שקד", "פיסטוק", "שמרים", "אבקת אפייה", "סודה לשתייה", "קקאו", "עמילן", "צימוקים"]],
  ["ממתקים", ["שוקולד", "עוגיות"]],
  ["קפה ותה", ["קפה", "תה"]],
  ["אלכוהול", ["יין", "בירה", "וודקה", "ערק"]],
  ["שימורים", ["שימור", "רסק", "קופסה", "חומוס", "תירס", "זיתים", "מלפפונים חמוצים"]],
  ["שמנים ורטבים", ["שמן", "חומץ", "סויה", "רוטב", "מיונז", "חרדל", "קטשופ"]],
  ["ממרחים", ["טחינה", "ריבה", "דבש", "שוקולד השחר", "חמאת בוטנים"]],
  ["פירות וירקות", ["עגבני", "מלפפ", "בצל", "שום", "תפוח", "לימון", "בננ", "תרד", "פטרוזיליה", "כוסברה", "גזר", "אבוקדו", "בזיליקום", "פלפל", "חסה", "קישוא", "חציל", "תות", "ענב", "נענע", "שמיר"]],
];

// Keyword-based guess; spices are checked first so "פלפל שחור" is not produce.
export function guessDepartment(name) {
  const n = name || "";
  for (const [dept, words] of KEYWORDS) {
    if (words.some((w) => n.includes(w))) return dept;
  }
  return "אחר";
}

const GLYPHS = { "¼": 0.25, "½": 0.5, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125 };
const FRACTION = /^(\d+)?([¼½¾⅓⅔⅛])$|^(\d+)\/(\d+)$/;

// "½", "1½", "1/2" -> number, else null (a plain number is handled by the caller)
function fractionToken(w) {
  const m = w.match(FRACTION);
  if (!m) return null;
  if (m[2]) return (m[1] ? parseInt(m[1], 10) : 0) + GLYPHS[m[2]];
  return parseInt(m[4], 10) ? parseInt(m[3], 10) / parseInt(m[4], 10) : null;
}

// "חלב 2 ליטר" -> { name, quantity, unit, department }
// The amount may be 2, 1.5, ½, 1½, 1/2 or "1 1/2".
export function parseIngredientLine(line) {
  const tokens = String(line)
    .trim()
    .replace(/״/g, '"')
    .split(/\s+/)
    .filter(Boolean);
  let quantity = null;
  let unit = null;
  const rest = [];
  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];
    if (quantity === null) {
      const frac = fractionToken(w);
      if (frac !== null) {
        quantity = frac;
        continue;
      }
      if (/^\d+$/.test(w) && tokens[i + 1] && /^(\d+\/\d+|[¼½¾⅓⅔⅛])$/.test(tokens[i + 1])) {
        quantity = parseInt(w, 10) + fractionToken(tokens[i + 1]);
        i += 1;
        continue;
      }
      if (/^\d+([.,]\d+)?$/.test(w)) {
        quantity = parseFloat(w.replace(",", "."));
        continue;
      }
    }
    if (!unit && UNIT_MAP[w]) {
      unit = UNIT_MAP[w];
      continue;
    }
    rest.push(w);
  }
  const name = rest.join(" ");
  return {
    name,
    quantity: quantity || 1,
    unit: unit || "יחידה",
    department: guessDepartment(name),
  };
}

/**
 * For saving an edited ingredient list: returns `line => ingredient`. A line that
 * reads exactly as a stored ingredient gives that ingredient back untouched; a
 * line with the same name but another amount keeps its optional flag and
 * department. Each stored ingredient is used once, so repeated names stay apart.
 * `resolver.untouched` lists, per resolved ingredient with a name, the stored index
 * it kept unchanged (else -1): this is what remaps the estimated-amount markers.
 */
export function ingredientResolver(originals, toLine) {
  const used = new Set();
  const take = (test) => {
    const i = originals.findIndex((o, k) => !used.has(k) && test(o));
    if (i >= 0) used.add(i);
    return i;
  };
  const resolve = (line) => {
    const same = take((o) => toLine(o) === line);
    if (same >= 0) {
      resolve.untouched.push(same);
      return originals[same];
    }
    const parsed = parseIngredientLine(line);
    const k = take((o) => o.name === parsed.name);
    if (parsed.name) resolve.untouched.push(-1);
    if (k < 0) return parsed;
    const { quantity: _q, unit: _u, ...kept } = originals[k];
    return { ...kept, ...parsed, department: originals[k].department || parsed.department };
  };
  resolve.untouched = [];
  return resolve;
}

const GREETING_HOURS = [
  [5, "לילה טוב"],
  [12, "בוקר טוב"],
  [17, "צהריים טובים"],
  [22, "ערב טוב"],
];
export function greeting(date = new Date()) {
  const h = date.getHours();
  for (const [limit, text] of GREETING_HOURS) {
    if (h < limit) return text;
  }
  return "לילה טוב";
}

const MONTHS = [
  "בינואר",
  "בפברואר",
  "במרץ",
  "באפריל",
  "במאי",
  "ביוני",
  "ביולי",
  "באוגוסט",
  "בספטמבר",
  "באוקטובר",
  "בנובמבר",
  "בדצמבר",
];
const DAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];

export const dayName = (date) => `יום ${DAY_NAMES[date.getDay()]}`;
export const longDate = (date) =>
  `${dayName(date)}, ${date.getDate()} ${MONTHS[date.getMonth()]}`;
export const shortDate = (date) => `${date.getDate()}.${date.getMonth() + 1}`;

export function dateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** "היום", "מחר" or "יום X": how a day reads relative to `now`. */
export function relativeDay(date, now = new Date()) {
  const days = Math.round(
    (new Date(date.getFullYear(), date.getMonth(), date.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000
  );
  return days === 0 ? "היום" : days === 1 ? "מחר" : dayName(date);
}

export function nextDays(count = 7, from = new Date()) {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
    return d;
  });
}

// Stable pastel tint for recipes without a photo.
export function tintFor(id, title = "") {
  let h = Number(id) || 0;
  for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) % 360;
  return `hsl(${(h * 47) % 360}, 32%, 83%)`;
}

export function hasPhoto(image) {
  return typeof image === "string" && image.startsWith("file");
}

// Category names are joined with the unit separator, so a name may hold a comma.
export function categoryNamesOf(recipe) {
  return recipe?.categoryNames ? String(recipe.categoryNames).split("\u001f") : [];
}

export function categoryList(recipe) {
  return categoryNamesOf(recipe);
}

const PLURAL_UNITS = {
  כוס: "כוסות",
  כף: "כפות",
  כפית: "כפיות",
  ליטר: "ליטרים",
  שן: "שיני", // "2 שיני שום"
  צרור: "צרורות",
  חבילה: "חבילות",
  קופסה: "קופסאות",
  פרוסה: "פרוסות",
};

// The unit as shown next to a quantity: abbreviations stay ("ק"ג"), spoons and
// cups go plural, and a plain "יחידה" is dropped. Written before a noun ("2 שיני
// שום") a clove is in the construct form; shown on its own (a quantity pill beside
// the name) it is "2 שיניים", so pass `standalone` there.
export function displayUnit(quantity, unit, standalone = false) {
  const u = singularUnits[unit] || unit || "";
  if (u === "יחידה") return "";
  if (quantity <= 1) return u;
  if (standalone && u === "שן") return "שיניים";
  return PLURAL_UNITS[u] || u;
}

// How much one tap on + or - changes a quantity, by unit.
const QTY_STEPS = { גרם: 50, 'מ"ל': 50, 'מ"ג': 50, 'ק"ג': 0.5, ליטר: 0.5, כוס: 0.25, כף: 0.5, כפית: 0.5 };
export const quantityStep = (unit) => QTY_STEPS[singularUnits[unit] || unit] ?? 1;

/**
 * One tap on + (direction 1) or - (-1). A value between two steps first snaps to
 * the next step in that direction (7.5 eggs -> 8 or 7); otherwise it moves by one.
 * Can return 0 or less: callers decide whether that means "remove".
 */
export function stepQuantity(quantity, unit, direction) {
  const step = quantityStep(unit);
  const ratio = quantity / step;
  const onGrid = Math.abs(ratio - Math.round(ratio)) < 1e-6;
  const next =
    direction > 0
      ? (onGrid ? Math.round(ratio) + 1 : Math.ceil(ratio)) * step
      : (onGrid ? Math.round(ratio) - 1 : Math.floor(ratio)) * step;
  return Math.round(next * 1000) / 1000;
}

export function parseJsonList(raw) {
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(v) ? v : [];
  } catch (e) {
    return [];
  }
}

const FRIDGE_RULES = [
  [/סלט|חסה|טרי|אבוקדו/, 1],
  [/דג|לברק|סלמון|דניס|פנקייק|טוסט/, 2],
  [/מרק|תבשיל|קדרה|בשר|עוף|פסטה|אורז|מג.דרה|קציצ|לזניה|פשטידה/, 4],
];

// Days a finished dish keeps in the fridge: the stored (model-estimated) value,
// else a keyword guess, else 3.
export function fridgeDays(recipe) {
  if (recipe.fridge_days !== null && recipe.fridge_days !== undefined) {
    return recipe.fridge_days;
  }
  for (const [re, days] of FRIDGE_RULES) {
    if (re.test(recipe.title || "")) return days;
  }
  return 3;
}

// A DB row -> the shape the planner and lists work with.
export function normalizeRecipe(row) {
  return {
    id: row.id,
    title: row.title,
    image: row.image,
    cat: categoryList(row),
    tags: parseJsonList(row.tags),
    time: parseMinutes(row.totalTime) || 0,
    servings: row.servings || 4,
    fridge: fridgeDays(row),
    steps: parseSteps(row.instructions),
    stepGroups: parseStepGroups(row.instructions),
    row,
  };
}

const SOURCES = [
  [/(^|\.)instagram\.com$/, "אינסטגרם", "logo-instagram"],
  [/(^|\.)tiktok\.com$/, "טיקטוק", "logo-tiktok"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "יוטיוב", "logo-youtube"],
  [/(^|\.)(facebook\.com|fb\.watch)$/, "פייסבוק", "logo-facebook"],
];

// Where a recipe was imported from, for the "open original" button.
// Returns null when there is no usable http(s) link.
export function sourceInfo(url) {
  const link = String(url || "").trim();
  const host = link.match(/^https?:\/\/(?:[^@/?#]*@)?([^/?#:]+)/i)?.[1]?.toLowerCase();
  if (!host) return null;
  const known = SOURCES.find(([re]) => re.test(host));
  if (known) return { url: link, label: known[1], icon: known[2] };
  return { url: link, label: host.replace(/^www\./, ""), icon: "link-outline" };
}

// ---- Parts of a dish ("לבצק", "לציפוי") ------------------------------------
// An ingredient may carry `group`: the part of the dish it is for. The same
// ingredient can appear in several parts, each with its own amount; only the
// shopping list adds them up.

export const groupOf = (ing) => {
  const g = String(ing?.group ?? "").trim();
  return g || null;
};

/**
 * The ingredients in their parts, in order: [{ name, items: [{ ing, index }] }].
 * A recipe without parts gives one entry whose name is null.
 */
export function ingredientGroups(ingredients) {
  const out = [];
  (ingredients || []).forEach((ing, index) => {
    const name = groupOf(ing);
    let g = out.find((x) => x.name === name);
    if (!g) {
      g = { name, items: [] };
      out.push(g);
    }
    g.items.push({ ing, index });
  });
  // Ingredients without a part always come first: written as text they would
  // otherwise land under the last heading and move into that part on re-read.
  out.sort((a, b) => (b.name === null) - (a.name === null));
  return out;
}

const HEADING = /[:׃]\s*$/;

/** Ingredients as editable text: a part's heading on its own line ends with ":". */
export function ingredientsToText(ingredients, line) {
  return ingredientGroups(ingredients)
    .map((g) => [...(g.name ? [`${g.name}:`] : []), ...g.items.map((x) => line(x.ing))].join("\n"))
    .join("\n");
}

/**
 * Back from text: a line ending with ":" starts a part, the lines under it
 * belong to it. `parse(line)` turns one ingredient line into an ingredient.
 */
export function textToIngredients(text, parse) {
  let group = null;
  const out = [];
  for (const raw of String(text || "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (HEADING.test(line)) {
      group = line.replace(HEADING, "").trim() || null;
      continue;
    }
    const ing = parse(line);
    if (!ing || !ing.name) continue;
    const { group: _old, ...rest } = ing;
    out.push(group ? { ...rest, group } : rest);
  }
  return out;
}

const MAX_HEADING = 40; // a longer line ending with ":" is a step ("מערבבים בקערה גדולה את כל אלה:")

/** Steps as editable text, one per line: a part's heading on its own line ends with ":". */
export function stepsToText(raw) {
  const groups = parseStepGroups(raw);
  return parseSteps(raw)
    .flatMap((text, i) => [...(stepHeading(groups, i) ? [`${groups[i]}:`] : []), text])
    .join("\n");
}

/**
 * Back from text: { steps, groups }. A short line ending with ":" starts a part, unless it
 * is one of `original` (a step the recipe already had) or no step follows it: then it is a
 * step like any other, so editing a recipe never turns its steps into headings.
 */
export function textToSteps(text, original = []) {
  const lines = String(text || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const kept = new Set(original.map((s) => s.trim()));
  const nameOf = (l) => l.replace(HEADING, "").trim();
  const isHeading = (l) => !!l && HEADING.test(l) && !!nameOf(l) && nameOf(l).length <= MAX_HEADING && !kept.has(l);
  const steps = [];
  const groups = [];
  let group = null;
  lines.forEach((line, i) => {
    if (isHeading(line) && lines[i + 1] && !isHeading(lines[i + 1])) {
      group = nameOf(line);
      return;
    }
    steps.push(line);
    groups.push(group);
  });
  return { steps, groups };
}
