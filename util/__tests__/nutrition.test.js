import { nutritionKey, readCached, scaleTotal, formatLine, formatValue, fetchNutrition } from "../nutrition";
import { apiPost } from "../api";
import { saveRecipeNutrition } from "../database";

jest.mock("../api", () => ({ apiPost: jest.fn() }));
jest.mock("../database", () => ({ saveRecipeNutrition: jest.fn(async () => {}) }));

const ings = [{ name: "ספגטי", quantity: 500, unit: "גרם" }, { name: "שום", quantity: "1/2", unit: "שן" }];
const per = { calories: 600, protein_g: 22.4, carbs_g: 101, fat_g: 12, fiber_g: 6, sugar_g: 8, sat_fat_g: 4, sodium_mg: 420 };

describe("nutritionKey", () => {
  it("is stable and changes with ingredients or servings", () => {
    expect(nutritionKey(ings, 4)).toBe(nutritionKey([...ings], 4));
    expect(nutritionKey(ings, 4)).not.toBe(nutritionKey(ings, 5));
    expect(nutritionKey(ings, 4)).not.toBe(nutritionKey([ings[0]], 4));
  });
});

describe("readCached", () => {
  const recipe = { id: 1, servings: 4, ingredients: JSON.stringify(ings) };
  it("returns the value when the key matches", () => {
    const v = { key: nutritionKey(ings, 4), servings: 4, total: per, per_serving: per };
    expect(readCached({ ...recipe, nutrition: JSON.stringify(v) }).per_serving).toEqual(per);
  });
  it("returns null when stale, missing or junk", () => {
    const v = { key: "old", per_serving: per };
    expect(readCached({ ...recipe, nutrition: JSON.stringify(v) })).toBeNull();
    expect(readCached(recipe)).toBeNull();
    expect(readCached({ ...recipe, nutrition: "{" })).toBeNull();
  });
});

describe("formatting", () => {
  it("scales per serving", () => {
    expect(scaleTotal(per, 3).calories).toBe(1800);
  });
  it("formats values", () => {
    expect(formatValue("calories", 599.6)).toBe("600");
    expect(formatValue("protein_g", 22.4)).toBe("22");
    expect(formatValue("fiber_g", 6.04)).toBe("6");
    expect(formatValue("fiber_g", 6.46)).toBe("6.5");
    expect(formatValue("sodium_mg", 420.2)).toBe("420");
  });
  it("builds the header line", () => {
    expect(formatLine(per)).toBe("600 קלוריות · 22 ג׳ חלבון · 101 ג׳ פחמ׳ · 12 ג׳ שומן");
  });
});

describe("fetchNutrition", () => {
  it("posts the recipe, saves and returns the keyed value", async () => {
    apiPost.mockResolvedValue({ nutrition: { servings: 4, total: per, per_serving: per } });
    const recipe = { id: 9, title: "פסטה", servings: 4, ingredients: JSON.stringify(ings) };
    const v = await fetchNutrition(recipe);
    expect(apiPost).toHaveBeenCalledWith("/nutrition", {
      recipe_title: "פסטה",
      servings: 4,
      ingredients: [
        { name: "ספגטי", quantity: 500, unit: "גרם" },
        { name: "שום", quantity: 0.5, unit: "שן" },
      ],
    });
    expect(saveRecipeNutrition).toHaveBeenCalledWith(9, JSON.stringify(v));
    expect(v.key).toBe(nutritionKey(ings, 4));
  });
});
