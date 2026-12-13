import { mealFit, mealForTime, suggestForMeal, mealHeading, mealShort } from "../mealSuggestions";

const at = (h, day = 12) => new Date(2026, 11, day, h, 0, 0);
const r = (id, ...cat) => ({ id, title: `r${id}`, cat });

describe("mealForTime", () => {
  it("covers the boundaries", () => {
    expect(mealForTime(at(3))).toBe("ערב");
    expect(mealForTime(at(4))).toBe("בוקר");
    expect(mealForTime(at(10))).toBe("בוקר");
    expect(mealForTime(at(11))).toBe("צהריים");
    expect(mealForTime(at(15))).toBe("צהריים");
    expect(mealForTime(at(16))).toBe("ערב");
    expect(mealForTime(at(0))).toBe("ערב");
  });
});

describe("suggestForMeal", () => {
  const mains = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => r(i, "עיקריות"));
  const other = [r(20, "קינוחים"), r(21, "מאפים")];

  it("returns only fitting recipes when there are enough, up to the limit", () => {
    const out = suggestForMeal([...other, ...mains], "ערב", { date: at(19) });
    expect(out).toHaveLength(6);
    expect(out.every((x) => x.cat.includes("עיקריות"))).toBe(true);
    expect(suggestForMeal([...other, ...mains], "ערב", { date: at(19), limit: 3 })).toHaveLength(3);
  });

  it("tops up only with neutral recipes, fitting first", () => {
    const out = suggestForMeal([...other, mains[0], r(30, "סלטים")], "ערב", { date: at(19) });
    expect(out[0].id).toBe(1);
    expect(out.map((x) => x.id)).not.toContain(20);
  });

  it("matches by any of the recipe categories", () => {
    const out = suggestForMeal([r(1, "קינוחים", "ארוחות בוקר"), r(2, "ארוחות בוקר"), r(3, "ארוחות בוקר")], "בוקר", { date: at(8) });
    expect(out.map((x) => x.id).sort()).toEqual([1, 2, 3]);
  });

  it("is stable within a day and changes between days", () => {
    const ids = (d) => suggestForMeal(mains, "ערב", { date: d, limit: 8 }).map((x) => x.id).join();
    expect(ids(at(18))).toBe(ids(at(21)));
    const days = new Set([12, 13, 14, 15, 16].map((d) => ids(at(18, d))));
    expect(days.size).toBeGreaterThan(1);
  });

  it("handles no recipes", () => {
    expect(suggestForMeal([], "ערב")).toEqual([]);
  });
});

it("headings", () => {
  expect(mealHeading("ערב")).toBe("מתאים לארוחת ערב");
  expect(mealShort("צהריים")).toBe("מוצע לצהריים");
  expect(mealShort("בוקר")).toBe("מוצע לבוקר");
});

const t = (id, title, cat = [], tags = []) => ({ id, title, cat, tags });

describe("mealFit", () => {
  it("never suggests chicken, steak, rice or soup at breakfast", () => {
    for (const [i, title, cat] of [
      [1, "עוף בבצל וערמונים", ["עיקריות"]],
      [2, "סטייק פרגית על ירקות בתנור", ["עיקריות"]],
      [3, "פרגיות עם אטריות ואורז", ["עיקריות"]],
      [4, "מרק כתומים", ["מרקים"]],
      [5, "עוף בתנור", ["ארוחות בוקר"]], // even a wrong category does not rescue meat in the title
    ]) {
      expect(mealFit(t(i, title, cat), "בוקר")).toBe(-Infinity);
    }
  });

  it("likes crepes, pancakes and shakshuka at breakfast", () => {
    for (const title of ["קרפ שוקולד", "פנקייק בננה", "שקשוקה"]) {
      expect(mealFit(t(1, title, ["ארוחות בוקר"]), "בוקר")).toBeGreaterThan(0);
      expect(mealFit(t(1, title), "בוקר")).toBeGreaterThan(0); // by title alone
    }
    expect(mealFit(t(1, "קערת דגנים", ["ארוחות בוקר"]), "בוקר")).toBeGreaterThan(0);
    expect(mealFit(t(1, "מאפה גבינה", ["מאפים"]), "בוקר")).toBeGreaterThan(0);
  });

  it("never suggests a recipe tagged בשרי at breakfast", () => {
    expect(mealFit(t(1, "משהו טעים", ["ארוחות בוקר"], ["בשרי"]), "בוקר")).toBe(-Infinity);
  });

  it("allows a main that is also a breakfast dish", () => {
    expect(mealFit(t(1, "חביתה גדולה", ["עיקריות", "ארוחות בוקר"]), "בוקר")).toBeGreaterThan(0);
  });

  it("never suggests desserts, sweets or breakfast-only dishes for lunch or dinner", () => {
    for (const meal of ["צהריים", "ערב"]) {
      expect(mealFit(t(1, "מוס שוקולד", ["קינוחים"]), meal)).toBe(-Infinity);
      expect(mealFit(t(2, "עוגת גבינה", ["עיקריות"]), meal)).toBe(-Infinity);
      expect(mealFit(t(3, "משהו", ["עיקריות"], ["מתוק"]), meal)).toBe(-Infinity);
      expect(mealFit(t(4, "קרפ גבינה", ["ארוחות בוקר"]), meal)).toBe(-Infinity);
      expect(mealFit(t(5, "חביתה", ["עיקריות", "ארוחות בוקר"]), meal)).toBeGreaterThan(0);
      expect(mealFit(t(6, "עוף בתנור", ["עיקריות"]), meal)).toBeGreaterThan(mealFit(t(7, "סלט", ["סלטים"]), meal));
    }
  });

  it("likes soup in the evening", () => {
    expect(mealFit(t(1, "מרק כתומים", ["מרקים"]), "ערב")).toBeGreaterThan(0);
  });
});

describe("suggestForMeal by meal fit", () => {
  const day = at(8);
  const dishes = [
    t(1, "עוף בבצל וערמונים", ["עיקריות"]),
    t(2, "סטייק פרגית על ירקות בתנור", ["עיקריות"]),
    t(3, "פרגיות עם אטריות ואורז", ["עיקריות"]),
    t(4, "מרק כתומים", ["מרקים"]),
    t(5, "קרפ", ["ארוחות בוקר"]),
    t(6, "פנקייק", ["ארוחות בוקר"]),
    t(7, "שקשוקה", ["ארוחות בוקר"]),
  ];

  it("suggests breakfast dishes in the morning and no meat", () => {
    const ids = suggestForMeal(dishes, "בוקר", { date: day }).map((x) => x.id).sort();
    expect(ids).toEqual([5, 6, 7]);
  });

  it("does not top up with excluded dishes, and may return nothing", () => {
    expect(suggestForMeal(dishes.slice(0, 4), "בוקר", { date: day })).toEqual([]);
    expect(suggestForMeal([t(1, "קרפ", ["ארוחות בוקר"]), ...dishes.slice(0, 4)], "בוקר", { date: day }).map((x) => x.id)).toEqual([1]);
  });

  it("never suggests desserts in the evening", () => {
    const out = suggestForMeal([t(1, "טירמיסו", ["קינוחים"]), t(2, "עוגיות", ["קינוחים"]), t(3, "עוף", ["עיקריות"])], "ערב", { date: at(19) });
    expect(out.map((x) => x.id)).toEqual([3]);
  });

  it("puts the higher score first, then orders by day stably", () => {
    const list = [t(1, "סלט", ["סלטים"]), t(2, "עוף", ["עיקריות"]), t(3, "עוד עוף", ["עיקריות"]), t(4, "תוספת", ["תוספות"])];
    const a = suggestForMeal(list, "ערב", { date: at(19) }).map((x) => x.id);
    expect(a.slice(0, 2).sort()).toEqual([2, 3]);
    expect(suggestForMeal(list, "ערב", { date: at(21) }).map((x) => x.id)).toEqual(a);
  });
});
