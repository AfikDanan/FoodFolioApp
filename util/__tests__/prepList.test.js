import { SEED_RECIPES } from "../devSeed";
import { normalizeRecipe, stepsToObject } from "../recipeUtils";
import { buildTracks } from "../cookSession";
import { applyPrep, buildPrepList, planTracks, prepCoverage, readyWord, runTracks, sessionMinutes } from "../prepList";
import { kitchenTotal } from "../cookSession";

jest.mock("../database", () => ({}));

// A seeded recipe as the cooking screen sees it.
const row = (title, i) => {
  const [, , minutes, servings, tags, , ingredients, steps] = SEED_RECIPES.find((r) => r[0] === title);
  return {
    id: i + 1, title, servings, totalTime: `${minutes} דקות`, categoryNames: "", tags: JSON.stringify(tags),
    ingredients: JSON.stringify(ingredients), instructions: JSON.stringify(stepsToObject(steps)), est_idx: "[]",
  };
};
const tracksOf = (...titles) => buildTracks(titles.map((t, i) => ({ r: normalizeRecipe(row(t, i)), factor: 1 })));
const CHICKEN = "עוף בתנור עם לימון ותפוחי אדמה";
const trio = () => tracksOf(CHICKEN, "מג׳דרה", "שקשוקה ירוקה");

describe("buildPrepList", () => {
  const list = buildPrepList(trio());
  const entry = (name) => [...list.cut, ...list.measure].find((e) => e.name === name);

  it("merges the same ingredient across dishes and adds the amounts", () => {
    const garlic = entry("שום");
    expect(garlic.total).toBe("8 שיניים");
    expect(garlic.uses.map((u) => [u.short, u.track])).toEqual([["עוף", 1], ["שקשוקה", 3]]);
    expect(garlic.uses[0].text).toBe("6 פרוסות דק");
    expect(garlic.uses[1].text).toBe("2 קצוצות");
  });

  it("gives each dish its lane color", () => {
    const tracks = trio();
    expect(entry("שום").uses[0].color).toBe(tracks[0].color);
    expect(entry("שום").uses[1].color).toBe(tracks[2].color);
  });

  it("keeps the shape word and the participle that follow the verb", () => {
    expect(entry("תפוחי אדמה").uses[0].text).toBe("6 חתוכים לרבעים");
    expect(entry("בצל").uses[0].text).toBe("3 קצוצים לקוביות");
    expect(entry("לימון").uses[0].text).toBe("2 סחוטים");
    expect(entry("בצל ירוק").uses[0].text).toBe("3 קצוצים");
  });

  it("measures what is rinsed, and spices, and skips salt and oil", () => {
    expect(list.measure.map((e) => e.name).sort()).toEqual(["אורז בסמטי", "כמון", "עדשים חומות", "פפריקה מתוקה"].sort());
    expect(entry("כמון").total).toBe("2 כפיות");
    expect(entry("עדשים חומות").uses[0].text).toBe("1 כוס שטוף");
    expect(list.measure.some((e) => /שמן/.test(e.name))).toBe(false);
  });

  it("counts minutes and rows", () => {
    expect(list.count).toBe(list.cut.length + list.measure.length);
    expect(list.minutes % 5).toBe(0);
    expect(list.minutes).toBeGreaterThanOrEqual(list.cut.length * 2 + list.measure.length);
  });

  it("has an empty list for recipes without prep", () => {
    const none = buildPrepList(tracksOf("עוגת שוקולד בחושה"));
    expect(none).toEqual({ cut: [], measure: [], minutes: 0, count: 0 });
  });

  it("shows only per-dish amounts when the units do not match", () => {
    const [a] = tracksOf("שקשוקה ירוקה");
    const b = JSON.parse(JSON.stringify(a));
    b.ingredients.forEach((i) => { if (i.name === "שום") { i.unit = "כף"; } });
    const merged = buildPrepList([a, { ...b, n: 2 }]);
    const garlic = merged.cut.find((e) => e.name === "שום");
    expect(garlic.total).toBe("");
    expect(garlic.uses).toHaveLength(2);
  });
});

describe("prepCoverage and applyPrep", () => {
  const tracks = trio();
  const list = buildPrepList(tracks);
  const cover = prepCoverage(tracks, list);

  it("marks steps that are only knife work as done", () => {
    expect(cover[0][1]).toMatchObject({ status: "done" }); // garlic
    expect(cover[1][1]).toMatchObject({ status: "done" }); // onion
  });

  it("tags steps that mix prep and cooking", () => {
    expect(cover[0][2]).toEqual({ status: "tagged", names: ["תפוחי אדמה"] });
    expect(cover[2][0].status).toBe("tagged");
    expect(cover[2][0].names).toEqual(["בצל ירוק", "שום"]);
    expect(cover[1][0].status).toBe("tagged"); // rinsing the lentils, then boiling 15 minutes
  });

  it("leaves steps without prep alone", () => {
    expect(cover[0][0]).toBeNull();
    expect(cover[1][4]).toBeNull();
  });

  it("drops the done steps and tags the rest, keeping stages in line", () => {
    const { tracks: after, removed } = applyPrep(tracks, list);
    expect(removed).toBe(2);
    expect(after[0].steps).toHaveLength(tracks[0].steps.length - 1);
    expect(after[0].stages).toHaveLength(after[0].steps.length);
    expect(after[0].steps.find((s) => /תפוחי אדמה/.test(s.text)).prepTag).toEqual(["תפוחי אדמה"]);
    expect(after[0].steps.some((s) => /מקלפים ופורסים/.test(s.text))).toBe(false);
    // the input is not changed
    expect(tracks[0].steps.some((s) => /מקלפים ופורסים/.test(s.text))).toBe(true);
  });
});

it("readyWord agrees with the names", () => {
  expect(readyWord(["שום"])).toBe("מוכן");
  expect(readyWord(["תפוחי אדמה"])).toBe("מוכנים");
  expect(readyWord(["עגבנייה"])).toBe("מוכנה");
  expect(readyWord(["בצל", "שום"])).toBe("מוכנים");
});

describe("runTracks, planTracks and sessionMinutes", () => {
  const base = tracksOf(CHICKEN);
  const list = buildPrepList(base);
  const applied = applyPrep(base, list);
  const steps = (tracks) => tracks.reduce((a, t) => a + t.steps.length, 0);

  it("runTracks gives the prep-applied tracks only when the prep is done", () => {
    expect(applied.removed).toBeGreaterThan(0);
    expect(runTracks(base, false)).toBe(base);
    expect(steps(runTracks(base, true))).toBe(steps(base) - applied.removed);
    const plain = tracksOf("עוגת שוקולד בחושה");
    expect(runTracks(plain, true)).toBe(plain);
  });

  it("with prep on the total is the applied total plus the prep minutes, less than the base total plus prep", () => {
    const expected = kitchenTotal(applied.tracks) + list.minutes;
    expect(sessionMinutes(base, undefined, true)).toBe(expected);
    expect(expected).toBeLessThan(kitchenTotal(base) + list.minutes);
  });

  it("with prep off the total is the base total", () => {
    expect(sessionMinutes(base, undefined, false)).toBe(kitchenTotal(base));
    expect(planTracks(base, false)).toEqual({ tracks: base, prepMin: 0, on: false });
  });

  it("nothing to prep keeps the base tracks even when prep is on", () => {
    const plain = tracksOf("עוגת שוקולד בחושה");
    expect(planTracks(plain, true)).toEqual({ tracks: plain, prepMin: 0, on: false });
  });
});
