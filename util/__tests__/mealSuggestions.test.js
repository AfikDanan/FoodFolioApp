import { mealForTime, suggestForMeal, mealHeading, mealShort } from "../mealSuggestions";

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

  it("tops up with other recipes, fitting first", () => {
    const out = suggestForMeal([...other, mains[0]], "ערב", { date: at(19) });
    expect(out).toHaveLength(3);
    expect(out[0].id).toBe(1);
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
