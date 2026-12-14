// Cooking several recipes at once, for one cook. Pure logic: reading a step
// (does it need hands, or does it cook by itself, and for how long), putting the
// steps of all recipes in a sensible order, and the state of a live session.
// No React and no database, so it can be tested on its own.
import { G } from "../constants/theme";
import { parseIngredients } from "./recipeUtils";
import { stepIngredientsFor, stepStages } from "./stepQuantities";
import { DEFAULT_KITCHEN, dishOvenUnits, heatsOven, stepResource, stepTemp, tempsFit } from "./kitchen";

// One color per recipe, readable on the dark cooking background.
export const TRACK_COLORS = G.lanes;

// Hands-on minutes to get a passive step going (pan into the oven, lid on).
const SETUP = 2;
// A longer wait that is not on the heat (soaking, the fridge) is not part of today's cooking.
const MAX_TODAY = 8 * 60;

const NUM = "(\\d+(?:[.,]\\d+)?)";

/** Minutes a step asks for, or null. "כשעה" 60, "10-12 דקות" 10, "שעה וחצי" 90. */
export function stepMinutes(text) {
  const s = String(text || "");
  let total = 0;
  if (/שעתיים/.test(s)) total += 120;
  else {
    const hours = s.match(new RegExp(`${NUM}\\s*שעות`));
    if (hours) total += Math.round(parseFloat(hours[1].replace(",", ".")) * 60);
    else if (/חצי שעה/.test(s)) total += 30;
    else if (/רבע שעה/.test(s)) total += 15;
    else if (/שלושת רבעי שעה/.test(s)) total += 45;
    else if (/(^|[^א-ת])[כל]?שעה/.test(s)) total += 60;
  }
  if (/שעה וחצי|שעתיים וחצי/.test(s)) total += 30;
  if (/שעה ורבע/.test(s)) total += 15;
  // All "N דקות" mentions: the longest one is the step's main wait.
  // "15-20 דקות" counts as the upper bound. (\\b does not work next to Hebrew letters.)
  const re = new RegExp(`${NUM}(?:\\s*[-–]\\s*${NUM})?\\s*(?:דקות|דק׳|דק'|דק(?![\\u05D0-\\u05EA]))`, "g");
  let m;
  let minutes = 0;
  while ((m = re.exec(s))) {
    const hi = m[2] ? parseFloat(m[2].replace(",", ".")) : 0;
    minutes = Math.max(minutes, Math.round(Math.max(hi, parseFloat(m[1].replace(",", ".")))));
  }
  if (!minutes && /כמה דקות|מספר דקות/.test(s)) minutes = 3;
  if (!minutes && /דקה[- ]שתיים|כדקה|דקה אחת/.test(s)) minutes = 1;
  total += minutes;
  return total > 0 ? total : null;
}

const PASSIVE_WORDS =
  /אופים|לאפות|צולים|לצלות|מבשלים|לבשל|מכסים|מצננים|מקררים|לקרר|מתפיחים|להתפיח|התפחה|משרים|להשרות|לנוח|מרתיחים|מצמצמים|בתנור|לתנור|על אש (?:נמוכה|קטנה|בינונית)|מבעבע|מאדים|במקרר|במקפיא|מקפיאים|ממתינים|מחכים|משהים|מניחים בצד|להצטנן|להתייצב|לספוג/;
const HANDS_ON_WORDS =
  /תוך (?:כדי )?ערבוב|מערבבים כל הזמן|בלי להפסיק|ללא הפסקה|מטגנים|מקפיצים|משחימים|צורבים|טורפים|מקציפים|לשים|קולים|מזהיבים|מאדים בצל/;
// Knife and counter work. Only when the step has no wait of its own ("קוצצים ומבשלים 20 דקות" is a wait).
const PREP_WORDS = /חותכים|קוצצים|פורסים|מקלפים|מגררים|מערבבים|בוחשים|ממלאים|מגלגלים|מרדדים|יוצרים|מסדרים|שוטפים|מנקים|טוחנים/;

/**
 * { kind, minutes }: "passive" steps cook by themselves for `minutes` (a timer),
 * "active" ones keep the cook busy. Active steps without a stated time get a
 * rough guess from their length; buildTracks then fits the guesses to the
 * recipe's total time.
 */
export function classifyStep(text) {
  // What the step holds in the kitchen (oven, a burner) and at what heat.
  return { ...stepTiming(text), resource: stepResource(text), temp: stepTemp(text), heatsOven: heatsOven(text) };
}

function stepTiming(text) {
  const s = String(text || "");
  // Overnight waits (soaking, chilling) happen outside today's cooking: only the
  // few minutes of setting them up count.
  if (/לילה/.test(s) && /משרים|להשרות|מקררים|במקרר|מתפיחים|מרינד|מעמידים|משהים/.test(s)) {
    return { kind: "active", minutes: 3, stated: true, overnight: true };
  }
  const minutes = stepMinutes(s);
  if (minutes !== null) {
    const stirring = /תוך (?:כדי )?ערבוב|מערבבים כל הזמן|בלי להפסיק|ללא הפסקה/.test(s);
    const cooksAlone = PASSIVE_WORDS.test(s);
    const handsOn = HANDS_ON_WORDS.test(s) || (!cooksAlone && PREP_WORDS.test(s));
    // Nobody kneads or fries for half an hour straight: that long, the time is the wait.
    const passive =
      !stirring && (minutes >= 30 || (minutes >= 10 && (cooksAlone || !handsOn)) || (minutes >= 5 && cooksAlone && !handsOn));
    if (passive && minutes > MAX_TODAY && !stepResource(s)) {
      return { kind: "active", minutes: 3, stated: true, overnight: true };
    }
    if (passive) return { kind: "passive", minutes, stated: true };
    return { kind: "active", minutes: Math.max(1, minutes), stated: true };
  }
  // No time given: an oven, a pot or a rise still cooks by itself. Warming the
  // oven up is quick hands-on work.
  if (PASSIVE_WORDS.test(s) && !HANDS_ON_WORDS.test(s) && !/מחממים|מחמם|חימום|מניחים בצד/.test(s)) {
    return { kind: "passive", minutes: 20, stated: true };
  }
  return { kind: "active", minutes: Math.min(6, Math.max(2, Math.round(s.length / 30) + 1)), stated: false };
}

const firstWords = (title, n) => String(title || "").trim().split(/\s+/).slice(0, n).join(" ");

/**
 * items: [{ r, factor }] with r a normalized recipe (id, title, time, steps, row)
 * and factor the amount multiplier. Returns one track per recipe:
 * { id, n, title, short, color, factor, servings, steps: [{ text, kind, minutes, part? }],
 *   ingredients, stages } where stages[i] is the part of the dish step i is in.
 */
export function buildTracks(items) {
  const usable = items.filter((x) => x.r && x.r.steps && x.r.steps.length);
  const heads = usable.map((x) => firstWords(x.r.title, 1));
  return usable.map((x, index) => {
    const steps = x.r.steps.map((text, i) => ({ text, part: x.r.stepGroups?.[i], ...classifyStep(text) }));
    // Oven slots the dish takes, and the heat set when the oven was warmed up
    // carries on to the baking steps that do not repeat it.
    const units = dishOvenUnits(x.r.steps, x.factor || 1);
    let heat = null;
    for (const s of steps) {
      if (s.overnight) s.resource = null;
      if (s.temp && /תנור/.test(s.text)) heat = s.temp;
      if (s.resource === "oven" && s.temp == null) s.temp = heat;
      s.units = s.resource === "oven" ? units : s.resource === "stove" ? 1 : 0;
    }
    // Fit the guessed hands-on minutes to what the recipe says it takes in total.
    const guessed = steps.filter((s) => !s.stated);
    const fixed = steps.filter((s) => s.stated).reduce((a, s) => a + s.minutes, 0);
    const guessSum = guessed.reduce((a, s) => a + s.minutes, 0);
    if (x.r.time > 0 && guessed.length) {
      const budget = Math.max(guessed.length, x.r.time - fixed);
      const ratio = budget / guessSum;
      for (const s of guessed) s.minutes = Math.min(15, Math.max(1, Math.round(s.minutes * ratio)));
    }
    const shared = heads.filter((h) => h === heads[index]).length > 1;
    const ingredients = stepIngredientsFor(parseIngredients(x.r.row?.ingredients), x.factor || 1);
    return {
      id: x.r.id,
      n: index + 1,
      title: x.r.title,
      short: firstWords(x.r.title, shared ? 2 : 1),
      color: TRACK_COLORS[index % TRACK_COLORS.length],
      factor: x.factor || 1,
      servings: Math.round((x.r.servings || 4) * (x.factor || 1)),
      steps: steps.map(({ text, part, kind, minutes, resource, temp, units: u, heatsOven: heats }) => ({
        text,
        ...(part ? { part } : null),
        kind,
        minutes,
        resource,
        temp,
        units: u,
        heatsOven: heats,
      })),
      ingredients,
      stages: stepStages(x.r.steps, ingredients, x.r.stepGroups),
    };
  });
}

/**
 * The plan's order as blocks of work: consecutive steps of the same recipe
 * become one block, ending where the recipe starts cooking by itself (`wait`
 * minutes) or where it is done. [{ at, ti, from, to, wait, last }].
 */
export function workBlocks(tracks, order) {
  const blocks = [];
  for (const o of order) {
    const prev = blocks[blocks.length - 1];
    if (prev && prev.ti === o.ti && !prev.wait) {
      prev.to = o.si;
    } else {
      blocks.push({ at: o.at, ti: o.ti, from: o.si, to: o.si, wait: 0 });
    }
    const b = blocks[blocks.length - 1];
    if (o.kind === "passive") b.wait = o.minutes;
    b.last = b.to === tracks[o.ti].steps.length - 1;
  }
  return blocks;
}

const remaining = (track, i) =>
  track.steps.slice(i).reduce((a, s) => a + s.minutes + (s.kind === "passive" ? SETUP : 0), 0);

/**
 * Which recipe the cook should turn to now, among those that are ready.
 * The rule: stay with one recipe until it reaches a wait (a timer) or ends.
 *  1. A recipe whose timer just ended comes first (it is hot and waiting).
 *  2. Otherwise keep going with `last`, the recipe the cook just worked on.
 *  3. Otherwise the recipe with the longest road ahead, so long dishes start early.
 * ready: [{ ti, i, fromTimer, since }]. Returns the track index, or -1.
 */
export function chooseNext(tracks, ready, last = null) {
  if (!ready.length) return -1;
  const hot = ready.filter((x) => x.fromTimer);
  if (!hot.length && last !== null && ready.some((x) => x.ti === last)) return last;
  const sorted = ready.slice().sort((a, b) => {
    if (!!a.fromTimer !== !!b.fromTimer) return a.fromTimer ? -1 : 1;
    if (a.fromTimer && b.fromTimer && a.since !== b.since) return a.since - b.since;
    const diff = remaining(tracks[b.ti], b.i) - remaining(tracks[a.ti], a.i);
    return diff || a.ti - b.ti;
  });
  return sorted[0].ti;
}

/**
 * The recipe the cook last finished a hands-on step of, if it is still waiting
 * for them: the one to keep going with. null when there is none.
 */
export function lastWorked(run) {
  let best = null;
  run.forEach((s, ti) => {
    if (s.phase === "ready" && !s.fromTimer && s.since > 0 && (best === null || s.since > run[best].since)) {
      best = ti;
    }
  });
  return best;
}

/**
 * Can `step` start while `holds` ([{ resource, units, temp }]) are in use?
 * The oven fits dishes up to its slots, at temperatures within 15° of each
 * other; a dish bigger than the oven takes the whole oven. One burner per pot.
 * Heating the oven takes no slot, but not while a dish bakes at another heat.
 */
function fits(step, holds, kitchen) {
  if (step?.heatsOven) return holds.every((h) => h.resource !== "oven" || tempsFit(h.temp, step.temp));
  if (!step || !step.resource) return true;
  const same = holds.filter((h) => h.resource === step.resource);
  if (step.resource === "oven") {
    const used = same.reduce((a, h) => a + Math.min(h.units || 1, kitchen.ovenSlots), 0);
    const need = Math.min(step.units || 1, kitchen.ovenSlots);
    return used + need <= kitchen.ovenSlots && same.every((h) => tempsFit(h.temp, step.temp));
  }
  return same.length + 1 <= kitchen.burners;
}

// What a step that does not fit is waiting for.
const neededBy = (step) => (step.heatsOven ? "oven" : step.resource);

// Unlike simulate (oven held from setup, active stove steps hold a burner), only
// running/paused timers hold here: with one cook the active step is the cook's
// current step, so only timers can block another step.
/** What running timers hold right now in a live session. */
function liveHolds(tracks, run, except = -1) {
  const holds = [];
  run.forEach((s, ti) => {
    if (ti === except || (s.phase !== "waiting" && s.phase !== "paused")) return;
    const step = tracks[ti].steps[s.i];
    if (step?.resource) holds.push({ resource: step.resource, units: step.units, temp: step.temp });
  });
  return holds;
}

/**
 * Why the current step of track ti cannot start yet: "oven" or "stove" when a
 * running timer holds what it needs, else null.
 */
export function blockedBy(tracks, run, ti, kitchen = DEFAULT_KITCHEN) {
  const s = run[ti];
  if (!s || s.phase !== "ready") return null;
  const step = tracks[ti].steps[s.i];
  return fits(step, liveHolds(tracks, run, ti), kitchen) ? null : neededBy(step);
}

/**
 * Play the whole session forward for one cook.
 * init (optional): [{ i, freeIn, fromTimer }] per track, in minutes from now.
 * last (optional): the track the cook is in the middle of.
 * kitchen: { ovenSlots, burners }; init[ti].hold: { resource, units, temp } that a
 * running timer holds until freeIn.
 * Returns { total, lanes: [[{ start, end, kind }]], order: [{ at, ti, si, kind, minutes, resource }],
 *   waits: [{ at, ti, si, resource, minutes }] } where waits are steps that had
 * to wait for the oven or a burner.
 */
export function simulate(tracks, init, last = null, kitchen = DEFAULT_KITCHEN) {
  const st = tracks.map((_, ti) => ({
    i: init?.[ti]?.i ?? 0,
    freeAt: init?.[ti]?.freeIn ?? 0,
    fromTimer: !!init?.[ti]?.fromTimer,
  }));
  const lanes = tracks.map(() => []);
  const order = [];
  const waits = [];
  const blockedSince = {}; // "ti:si" -> { at, resource }
  // What the oven and the burners are busy with: [{ resource, units, temp, until }].
  let holds = [];
  tracks.forEach((_, ti) => {
    const h = init?.[ti]?.hold;
    if (h?.resource && st[ti].freeAt > 0) holds.push({ ...h, until: st[ti].freeAt });
  });
  // A timer already running when the simulation starts shows as a passive block.
  st.forEach((s, ti) => {
    if (s.freeAt > 0) lanes[ti].push({ start: 0, end: s.freeAt, kind: "passive" });
  });
  let t = 0;
  let guard = 0;
  let cur = last;
  const open = () => st.some((s, ti) => s.i < tracks[ti].steps.length);
  while (open() && guard++ < 2000) {
    holds = holds.filter((h) => h.until > t);
    const free = st
      .map((s, ti) => ({ ti, i: s.i, fromTimer: s.fromTimer, since: s.freeAt }))
      .filter((x) => x.i < tracks[x.ti].steps.length && st[x.ti].freeAt <= t);
    // Ready for the cook, and the oven or burner it needs is free.
    const ready = free.filter((x) => {
      const step = tracks[x.ti].steps[x.i];
      if (fits(step, holds, kitchen)) return true;
      const key = `${x.ti}:${x.i}`;
      if (!blockedSince[key]) blockedSince[key] = { at: t, resource: neededBy(step) };
      return false;
    });
    if (!ready.length) {
      // Jump to the next moment a recipe is free or the oven or a burner frees up.
      const times = [
        ...st.filter((s, ti) => s.i < tracks[ti].steps.length && s.freeAt > t).map((s) => s.freeAt),
        ...holds.map((h) => h.until),
      ];
      t = Math.min(...times);
      continue;
    }
    const ti = chooseNext(tracks, ready, cur);
    const s = st[ti];
    const step = tracks[ti].steps[s.i];
    order.push({ at: t, ti, si: s.i, kind: step.kind, minutes: step.minutes, resource: step.resource || null });
    const waited = blockedSince[`${ti}:${s.i}`];
    if (waited) waits.push({ at: waited.at, ti, si: s.i, resource: waited.resource, minutes: t - waited.at });
    if (step.resource) {
      const until = t + step.minutes + (step.kind === "passive" ? SETUP : 0);
      holds.push({ resource: step.resource, units: step.units, temp: step.temp, until });
    }
    if (step.kind === "passive") {
      lanes[ti].push({ start: t, end: t + SETUP, kind: "active" });
      lanes[ti].push({ start: t + SETUP, end: t + SETUP + step.minutes, kind: "passive" });
      t += SETUP;
      s.freeAt = t + step.minutes;
      s.fromTimer = true;
      cur = null; // it cooks by itself now: time to switch
    } else {
      lanes[ti].push({ start: t, end: t + step.minutes, kind: "active" });
      t += step.minutes;
      s.freeAt = t;
      s.fromTimer = false;
      cur = ti;
    }
    s.i += 1;
  }
  const total = Math.max(0, ...lanes.flat().map((seg) => seg.end));
  return { total, lanes, order, waits };
}

// ---- A live session -------------------------------------------------------
// One entry per track: { i, phase, endsAt, left, fromTimer, since }.
// phase: "ready" (waiting for the cook), "waiting" (timer running until endsAt),
// "paused" (timer stopped with `left` ms to go), "done".

export const startRun = (tracks) =>
  tracks.map((t) => ({
    i: 0,
    phase: t.steps.length ? "ready" : "done",
    endsAt: null,
    left: null,
    fromTimer: false,
    since: 0,
  }));

const advance = (track, s, now, fromTimer) => {
  const i = s.i + 1;
  return {
    i,
    phase: i >= track.steps.length ? "done" : "ready",
    endsAt: null,
    left: null,
    fromTimer,
    since: now,
  };
};

/** The cook finished (or, for a passive step, started) the current step of track ti. */
export function completeStep(tracks, run, ti, now) {
  const s = run[ti];
  if (!s || s.phase !== "ready") return run;
  const step = tracks[ti].steps[s.i];
  const next = run.slice();
  next[ti] =
    step.kind === "passive"
      ? { ...s, phase: "waiting", endsAt: now + step.minutes * 60000, left: null, fromTimer: false }
      : advance(tracks[ti], s, now, false);
  return next;
}

/** Timers that ran out move their recipe on. Returns { run, finished: [ti] }. */
export function tickRun(tracks, run, now) {
  const finished = [];
  const next = run.map((s, ti) => {
    if (s.phase === "waiting" && s.endsAt <= now) {
      finished.push(ti);
      return advance(tracks[ti], s, now, true);
    }
    return s;
  });
  return finished.length ? { run: next, finished } : { run, finished };
}

/** "It is ready already": end a timer early. */
export function skipTimer(tracks, run, ti, now) {
  const s = run[ti];
  if (!s || (s.phase !== "waiting" && s.phase !== "paused")) return run;
  const next = run.slice();
  next[ti] = advance(tracks[ti], s, now, true);
  return next;
}

export function toggleTimer(run, ti, now) {
  const s = run[ti];
  if (!s) return run;
  const next = run.slice();
  if (s.phase === "waiting") next[ti] = { ...s, phase: "paused", left: Math.max(0, s.endsAt - now), endsAt: null };
  else if (s.phase === "paused") next[ti] = { ...s, phase: "waiting", endsAt: now + s.left, left: null };
  else return run;
  return next;
}

/** Milliseconds left on a track's timer, or null when it has none. */
export const timerLeft = (s, now) =>
  s.phase === "waiting" ? Math.max(0, s.endsAt - now) : s.phase === "paused" ? s.left : null;

/**
 * The track the guided view shows now: the cook's own pick if still ready, else
 * by the rule in chooseNext (stay with the recipe in hand until it waits).
 */
export function currentTrack(tracks, run, preferred, kitchen = DEFAULT_KITCHEN) {
  if (preferred !== null && preferred !== undefined && run[preferred]?.phase === "ready" && !blockedBy(tracks, run, preferred, kitchen)) {
    return preferred;
  }
  // A step whose oven or burner is busy waits; -1 when every ready one does.
  const ready = run
    .map((s, ti) => ({ ti, i: s.i, fromTimer: s.fromTimer, since: s.since, phase: s.phase }))
    .filter((x) => x.phase === "ready" && !blockedBy(tracks, run, x.ti, kitchen));
  return chooseNext(tracks, ready, lastWorked(run));
}

export const allDone = (run) => run.length > 0 && run.every((s) => s.phase === "done");

/**
 * What comes after the current step, soonest first:
 * [{ ti, si, when: "next" | "timer", ms }]. "next" can be done right away,
 * "timer" opens when the timer of that recipe ends (ms from now; for a passive
 * step not started yet, its full length).
 */
export function upcoming(tracks, run, current, now, limit = 3) {
  const soon = [];
  const later = [];
  run.forEach((s, ti) => {
    const track = tracks[ti];
    if (s.phase === "done") return;
    if (ti === current) {
      const step = track.steps[s.i];
      if (s.i + 1 >= track.steps.length) return;
      if (step.kind === "passive") later.push({ ti, si: s.i + 1, when: "timer", ms: step.minutes * 60000 });
      else soon.push({ ti, si: s.i + 1, when: "next", rank: -1 });
    } else if (s.phase === "ready") {
      soon.push({ ti, si: s.i, when: "next", rank: s.fromTimer ? 0 : 1 });
    } else if (s.i + 1 < track.steps.length) {
      later.push({ ti, si: s.i + 1, when: "timer", ms: timerLeft(s, now) });
    }
  });
  // Ready recipes in the order the cook will be sent to them.
  const ready = soon.filter((x) => x.rank >= 0);
  const orderedReady = [];
  let pool = ready.map((x) => ({ ti: x.ti, i: x.si, fromTimer: x.rank === 0, since: run[x.ti].since }));
  while (pool.length) {
    const ti = chooseNext(tracks, pool);
    orderedReady.push(ready.find((x) => x.ti === ti));
    pool = pool.filter((x) => x.ti !== ti);
  }
  const own = soon.filter((x) => x.rank < 0);
  // A hot dish whose timer ended jumps ahead of continuing the same recipe.
  const hot = orderedReady.filter((x) => x.rank === 0);
  const rest = orderedReady.filter((x) => x.rank !== 0);
  later.sort((a, b) => a.ms - b.ms);
  return [...hot, ...own, ...rest, ...later]
    .slice(0, limit)
    .map(({ ti, si, when, ms }) => ({ ti, si, when, ms: ms ?? 0 }));
}

/** Minutes still ahead from the live state (for "ready by" and the header). */
export function minutesLeft(tracks, run, now, kitchen = DEFAULT_KITCHEN) {
  const init = run.map((s, ti) => ({
    i: s.phase === "done" ? Infinity : s.phase === "ready" ? s.i : s.i + 1,
    freeIn: s.phase === "waiting" || s.phase === "paused" ? Math.ceil(timerLeft(s, now) / 60000) : 0,
    fromTimer: s.fromTimer || s.phase === "waiting" || s.phase === "paused",
    // A running oven or pot timer keeps holding the oven or the burner.
    hold: s.phase === "waiting" || s.phase === "paused" ? tracks[ti].steps[s.i] : null,
  }));
  return simulate(tracks, init, lastWorked(run), kitchen).total;
}

/** Minutes in the kitchen for these tracks: the one number every screen shows. */
export const kitchenTotal = (tracks, kitchen = DEFAULT_KITCHEN) =>
  tracks.length ? Math.round(simulate(tracks, undefined, null, kitchen).total) : 0;

/** "1:05" from seconds or "2:10" from minutes, for timers and totals. */
export const mmss = (ms) => {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
};
export const hmm = (minutes) => {
  const m = Math.max(0, Math.round(minutes));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
};
