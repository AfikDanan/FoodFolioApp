// One prep list for a whole cooking session: the cutting and measuring that the steps of all
// the dishes ask for, gathered once ("שום: 8 שיניים, 6 קלופות לעוף, 2 קצוצות לשקשוקה").
// Pure logic on the tracks from buildTracks: no React, no database.
import { amountLabel, ingredientKey, stepMentions } from "./stepQuantities";
import { formatQty } from "./recipeUtils";
import { singularUnits } from "./unitConversion";
import { kitchenTotal, stepMinutes } from "./cookSession";

const HEB = "א-ת";

// Knife work: [verb forms in a step, participle forms: masculine, masculine plural, feminine, feminine plural].
const CUT_VERBS = [
  [["קוצצים", "לקצוץ"], ["קצוץ", "קצוצים", "קצוצה", "קצוצות"]],
  [["חותכים", "לחתוך"], ["חתוך", "חתוכים", "חתוכה", "חתוכות"]],
  [["פורסים", "לפרוס"], ["פרוס", "פרוסים", "פרוסה", "פרוסות"]],
  [["מקלפים", "קולפים", "לקלף"], ["קלוף", "קלופים", "קלופה", "קלופות"]],
  [["מגררים", "לגרר"], ["מגורר", "מגוררים", "מגוררת", "מגוררות"]],
  [["סוחטים", "לסחוט"], ["סחוט", "סחוטים", "סחוטה", "סחוטות"]],
  [["כותשים", "לכתוש"], ["כתוש", "כתושים", "כתושה", "כתושות"]],
  [["טוחנים", "לטחון"], ["טחון", "טחונים", "טחונה", "טחונות"]],
  [["מנקים", "לנקות"], ["נקי", "נקיים", "נקייה", "נקיות"]],
];
// Rinsing is set aside with the measuring: rice and lentils are washed, then left by the pot.
const WASH_VERBS = [[["שוטפים", "לשטוף"], ["שטוף", "שטופים", "שטופה", "שטופות"]]];
export const PREP_VERBS = [...CUT_VERBS, ...WASH_VERBS].flatMap(([words]) => words);

// Other things a step can ask for. They only mark where a prep clause ends
// ("חותכים תפוחי אדמה לרבעים ומסדרים בתבנית"): the work after them is not prep.
const OTHER_VERBS = [
  "מסדרים", "מערבבים", "בוחשים", "מטגנים", "מבשלים", "אופים", "מוסיפים", "מניחים", "מחממים", "מכסים", "מגישים",
  "מקפיצים", "מתבלים", "מוזגים", "שופכים", "מרתיחים", "מקררים", "מצננים", "מסננים", "ממליחים", "מזלפים", "יוצקים",
  "ממלאים", "מועכים", "שוברים", "מפוררים", "מורחים", "משמנים", "מעבירים", "שמים", "מחזירים", "מרסקים", "משחימים",
  "לשים", "קולים", "מקציפים", "מפזרים", "מתפיחים", "מרדדים", "מגלגלים", "קולעים", "חוצים", "משרים", "מקפיאים",
  "מזהיבים", "מצמצמים", "מביאים", "מתחילים", "מוציאים", "מרכיבים", "מחברים", "מבשלים",
];

// Not worth a row: always there, or measured by eye.
const SKIP = ["מלח", "פלפל", "שמן", "מים", "סוכר", "קמח"];
// Spices are measured out before cooking starts.
const SPICE_NAMES = [
  "כמון", "פפריקה", "כורכום", "קינמון", "אורגנו", "טימין", "זעתר", "סומק", "קרדמום", "הל", "אניס", "ג'ינג'ר",
  "גרם מסאלה", "פלפל חריף", "פלפל קאיין", "אבקת", "תערובת תבלינים", "תבלין", "וניל", "מרווה", "רוזמרין", "קורנפלור",
];

const SHAPES = [
  "לחצי טבעות", "לקוביות קטנות", "לטבעות", "לרבעים", "לקוביות", "לפרוסות", "לרצועות", "לחצאים", "לפלחים", "לעיגולים",
  "לחתיכות", "דק־דק", "דק מאוד", "דק", "גס",
];
const SHAPE_RE = new RegExp(`(?:^|[^${HEB}])(${SHAPES.join("|")})(?![${HEB}׳'’])`);

const verbRe = (words) => words.map((w) => `ו?${w}`).join("|");
const VERB_RE = new RegExp(
  `(^|[^${HEB}])(${verbRe([...PREP_VERBS, ...OTHER_VERBS])})(?![${HEB}])`,
  "g"
);
const FORMS = new Map();
for (const [words, forms] of [...CUT_VERBS, ...WASH_VERBS]) for (const w of words) FORMS.set(w, { forms, wash: WASH_VERBS.some(([ws]) => ws === words) });

/**
 * A step as clauses, each starting at a verb: [{ prep, verb, forms, wash, ings, shape }].
 * ings are the ingredients (the objects of track.ingredients) named inside the clause.
 */
function clausesOf(text, ingredients, stage) {
  const source = String(text || "");
  const starts = [];
  let m;
  VERB_RE.lastIndex = 0;
  while ((m = VERB_RE.exec(source))) {
    const at = m.index + m[1].length;
    const verb = m[2].replace(/^ו/, "");
    starts.push({ at, verb });
  }
  // A full stop ends the clause too.
  const mentions = stepMentions(source, ingredients, stage);
  return starts.map((s, i) => {
    const next = starts[i + 1]?.at ?? source.length;
    const stop = source.slice(s.at, next).search(/[.;!?]/);
    const end = stop >= 0 ? s.at + stop : next;
    const f = FORMS.get(s.verb);
    const inside = mentions.filter((x) => x.start >= s.at && x.start < end);
    const shapeAt = source.slice(s.at, end).match(SHAPE_RE);
    return {
      prep: !!f,
      verb: s.verb,
      forms: f?.forms || null,
      wash: !!f?.wash,
      ings: inside.map((x) => x.ing),
      shape: shapeAt ? shapeAt[1] : "",
    };
  });
}

// The names an entry can go by in a clause. Salt, oil and water are not listed.
const skipped = (ing) => SKIP.includes(ingredientKey(ing.name));
const isSpice = (ing) => ing.department === "תבלינים" || SPICE_NAMES.some((w) => String(ing.name || "").includes(w));

const COUNT_UNITS = ["", "יחידה", "שן"];
const unitOf = (u) => singularUnits[u] || u || "";
const isCount = (u) => COUNT_UNITS.includes(unitOf(u));

// Feminine and plural from the name and the amount, enough for "6 קלופות" and "פרוס".
const headOf = (name) => String(name || "").trim().split(/\s+/)[0].replace(/[֑-ׇ]/g, "");
const pluralName = (name) => /(?:ים|ות|י)$/.test(headOf(name));
const feminineName = (name, unit) => unitOf(unit) === "שן" || (!pluralName(name) && /[הת]$/.test(headOf(name)));

function participle(forms, ing) {
  const q = ing.qty;
  const countable = isCount(ing.unit) && q !== null && q !== undefined && q > 1;
  const fem = feminineName(ing.name, ing.unit);
  const plural = countable || (pluralName(ing.name) && !isCount(ing.unit)) ? 1 : 0;
  if (!countable && !isCount(ing.unit)) return forms[0]; // "200 גרם קצוץ"
  return forms[(fem ? 2 : 0) + plural] ?? forms[0];
}

// "6" for things counted, "200 גרם" for the rest, "" when the recipe has no amount.
// A clove keeps its unit in a total ("8 שיניים") but is just a count beside a verb ("6 קלופות").
function amountText(qty, unit, total = false) {
  if (qty === null || qty === undefined || !(qty > 0)) return "";
  const bare = total ? ["", "יחידה"].includes(unitOf(unit)) : isCount(unit);
  return bare ? formatQty(qty) : amountLabel(qty, unit);
}

// Add amounts of one ingredient across dishes; null when the units do not match.
function sumAmounts(list) {
  const known = list.filter((x) => x.qty > 0);
  if (!known.length || known.length < list.length) return null;
  const toBase = (x) => {
    const u = unitOf(x.unit);
    if (u === 'ק"ג') return { q: x.qty * 1000, u: "גרם" };
    if (u === "ליטר") return { q: x.qty * 1000, u: 'מ"ל' };
    return { q: x.qty, u };
  };
  const base = known.map(toBase);
  if (!base.every((b) => b.u === base[0].u)) return null;
  let q = base.reduce((a, b) => a + b.q, 0);
  let u = base[0].u;
  if (u === "גרם" && q >= 1000) { q /= 1000; u = 'ק"ג'; }
  if (u === 'מ"ל' && q >= 1000) { q /= 1000; u = "ליטר"; }
  return amountText(Math.round(q * 100) / 100, u, true);
}

const roundUp5 = (n) => (n > 0 ? Math.max(5, Math.ceil(n / 5) * 5) : 0);

function nameOf(uses) {
  return uses
    .map((u) => String(u.ing.name || "").replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim())
    .sort((a, b) => a.length - b.length)[0];
}

/**
 * The combined prep list of the tracks of buildTracks.
 * { cut: [entry], measure: [entry], minutes, count }; entry =
 * { key, name, total: "8 שיניים", uses: [{ track, color, short, text: "6 קלופות" }] }.
 */
export function buildPrepList(tracks) {
  const cut = new Map();
  const measure = new Map();
  const add = (map, section, ti, ing, text, shape) => {
    const key = `${section}:${ingredientKey(ing.name)}`;
    if (!map.has(key)) map.set(key, { key, ings: [], uses: [] });
    const e = map.get(key);
    // One use per dish, however many steps name it; the last verb is the state the cook wants it in.
    let u = e.uses.find((x) => x.ti === ti);
    if (!u) {
      u = { ti, ing };
      e.uses.push(u);
      e.ings.push(ing);
    }
    u.text = text;
    u.shape = shape || u.shape || "";
  };
  tracks.forEach((t, ti) => {
    t.steps.forEach((step, si) => {
      for (const c of clausesOf(step.text, t.ingredients, t.stages?.[si])) {
        if (!c.prep) continue;
        for (const ing of c.ings) {
          if (skipped(ing)) continue;
          const amount = amountText(ing.qty, ing.unit);
          const word = participle(c.forms, ing);
          // Washing is listed with the measuring ("1 כוס, שטופות").
          if (c.wash) add(measure, "measure", ti, ing, [amount, word].filter(Boolean).join(" "), "");
          else add(cut, "cut", ti, ing, [amount, word].filter(Boolean).join(" "), c.shape);
        }
      }
    });
    // Spices a dish uses are measured out before it starts.
    for (const ing of t.ingredients) {
      if (!isSpice(ing) || skipped(ing)) continue;
      if (cut.has(`cut:${ingredientKey(ing.name)}`)) continue;
      add(measure, "measure", ti, ing, amountText(ing.qty, ing.unit), "");
    }
  });
  const finish = (map) =>
    [...map.values()].map((e) => ({
      key: e.key,
      name: nameOf(e.uses),
      total: sumAmounts(e.uses.map((u) => u.ing)) || "",
      uses: e.uses.map((u) => ({
        track: tracks[u.ti].n,
        color: tracks[u.ti].color,
        short: tracks[u.ti].short,
        text: [u.text, u.shape].filter(Boolean).join(" "),
      })),
    }));
  const cutList = finish(cut);
  const measureList = finish(measure);
  const count = cutList.length + measureList.length;
  return { cut: cutList, measure: measureList, minutes: roundUp5(cutList.length * 2 + measureList.length), count };
}

/**
 * What the prep list covers of each step: per track, per step, null, or
 * { status: "done" | "tagged", names: [ingredients the prep already took care of] }.
 * "done": the step is only prep work and all of it is in the list. "tagged":
 * the step has prep and other work, so it stays, with a note.
 */
export function prepCoverage(tracks, list) {
  const keys = new Set([...list.cut, ...list.measure].map((e) => e.key.replace(/^[a-z]+:/, "")));
  return tracks.map((t) =>
    t.steps.map((step, si) => {
      const clauses = clausesOf(step.text, t.ingredients, t.stages?.[si]);
      const covered = (c) => c.prep && c.ings.some((i) => !skipped(i) && keys.has(ingredientKey(i.name)));
      const names = [];
      for (const c of clauses) {
        if (!covered(c)) continue;
        for (const i of c.ings) {
          if (skipped(i) || !keys.has(ingredientKey(i.name))) continue;
          const n = String(i.name || "").replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
          if (!names.includes(n)) names.push(n);
        }
      }
      if (!names.length) return null;
      // A verb with nothing after it still belongs to the next one ("מקלפים וקוצצים שום").
      const onlyPrep = clauses.every((c, i) => covered(c) || (c.prep && !c.ings.length && covered(clauses[i + 1] || {})));
      const timed = stepMinutes(step.text) !== null || step.kind === "passive";
      // Anything before the first verb ("השום: מקלפים") is not covered by this reading: keep the step.
      const lead = String(step.text || "").slice(0, clauses[0]?.verb ? String(step.text).indexOf(clauses[0].verb) : 0);
      const clean = !/[א-ת]{2,}/.test(lead.replace(/ו$/, ""));
      return { status: onlyPrep && !timed && clean ? "done" : "tagged", names };
    })
  );
}

/**
 * The tracks after the prep was done: steps that were only prep are gone (the
 * timings shrink with them), steps that mixed prep and cooking get `prepTag`
 * (the ingredient names). Returns { tracks, removed, minutes } (steps gone, and their minutes).
 */
export function applyPrep(tracks, list) {
  const cover = prepCoverage(tracks, list);
  let removed = 0;
  let minutes = 0;
  const out = tracks.map((t, ti) => {
    const keep = t.steps.map((_, si) => cover[ti][si]?.status !== "done");
    removed += keep.filter((k) => !k).length;
    minutes += t.steps.filter((_, si) => !keep[si]).reduce((a, x) => a + (x.minutes || 0), 0);
    return {
      ...t,
      steps: t.steps
        .map((s, si) => (cover[ti][si]?.status === "tagged" ? { ...s, prepTag: cover[ti][si].names } : s))
        .filter((_, si) => keep[si]),
      stages: (t.stages || []).filter((_, si) => keep[si]),
    };
  });
  return { tracks: out, removed, minutes: Math.round(minutes) };
}

/** "כבר מוכן מההכנה" with the right agreement for these names. */
export function readyWord(names) {
  if (names.length > 1) return "מוכנים";
  const n = names[0] || "";
  if (pluralName(n)) return /ות$/.test(headOf(n)) ? "מוכנות" : "מוכנים";
  return /[הת]$/.test(headOf(n)) ? "מוכנה" : "מוכן";
}

/** Minutes of prep left when `checked` (row keys) are done. */
export function prepMinutesLeft(list, checked = []) {
  const left = (rows, each) => rows.filter((e) => !checked.includes(e.key)).length * each;
  return roundUp5(left(list.cut, 2) + left(list.measure, 1));
}

/** Rows ticked off so far, counting only rows that are in the list. */
export const prepChecked = (list, checked = []) => [...list.cut, ...list.measure].filter((e) => checked.includes(e.key)).length;

/**
 * The tracks a run uses: with the prep done, the prep-only steps are gone (a saved run's step
 * indices refer to these). `list` is built from baseTracks when not given.
 */
export function runTracks(baseTracks, prepDone, list = null) {
  if (!prepDone || !baseTracks?.length) return baseTracks;
  const l = list || buildPrepList(baseTracks);
  return l.count > 0 ? applyPrep(baseTracks, l).tracks : baseTracks;
}

/**
 * The plan before cooking: with prep first (and something to prep) the tracks without the
 * prep-only steps and the prep minutes in front; otherwise the tracks as they are.
 * { tracks, prepMin, on }
 */
export function planTracks(baseTracks, prepFirst, list = null) {
  const l = list || (prepFirst && baseTracks?.length ? buildPrepList(baseTracks) : null);
  const on = !!prepFirst && !!l && l.count > 0;
  return { tracks: on ? runTracks(baseTracks, true, l) : baseTracks, prepMin: on ? l.minutes : 0, on };
}

/** Minutes from the first action to done: the kitchen time plus the prep when prep comes first. */
export function sessionMinutes(baseTracks, kitchen, prepFirst) {
  const p = planTracks(baseTracks, prepFirst);
  return kitchenTotal(p.tracks, kitchen) + p.prepMin;
}
