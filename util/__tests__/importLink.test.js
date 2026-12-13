jest.mock("../importRecipe", () => ({ importFromText: jest.fn(async () => "from-text"), importFromUrl: jest.fn(async () => "from-url") }));
jest.mock("../captionReading", () => ({ readCaption: jest.fn() }));
jest.mock("../database", () => ({ insertRecipeWithCategories: jest.fn(async () => 42) }));

import { importLink, saveImportedRecipe } from "../importLink";
import { importFromText, importFromUrl } from "../importRecipe";
import { readCaption } from "../captionReading";
import { insertRecipeWithCategories } from "../database";

beforeEach(() => jest.clearAllMocks());

it("imports an Instagram post from its caption when the caption could be read", async () => {
  readCaption.mockResolvedValue("a long caption");
  await expect(importLink("https://www.instagram.com/p/x/", ["עיקריות"], "t")).resolves.toBe("from-text");
  expect(importFromText).toHaveBeenCalledWith("a long caption", ["עיקריות"], {});
});

it("falls back to the link when the caption could not be read, and never reads other sites", async () => {
  readCaption.mockResolvedValue(null);
  await expect(importLink("https://www.instagram.com/p/x/", [], "t")).resolves.toBe("from-url");
  expect(importFromUrl).toHaveBeenCalledWith("https://www.instagram.com/p/x/", [], "t", {});
  readCaption.mockClear();
  await importLink("https://example.com/cake", [], "");
  await importLink("https://www.tiktok.com/@a/video/1", [], "");
  expect(readCaption).not.toHaveBeenCalled();
});

it("saves an imported draft with its suggested category", async () => {
  const draft = { title: "  עוגה ", ingredients: [{ name: "קמח" }], steps: ["א", "ב"], totalTime: "30", servings: 4, tags: [], suggestedCategory: "קינוחים" };
  const res = await saveImportedRecipe(draft, { sourceUrl: "https://a.com/x", categories: [{ id: 3, name: "קינוחים" }] });
  expect(res).toEqual({ id: 42, title: "עוגה" });
  expect(insertRecipeWithCategories).toHaveBeenCalledWith(
    expect.objectContaining({ title: "עוגה", instructions: { 1: "א", 2: "ב" }, sourceUrl: "https://a.com/x", categoryIds: [3] })
  );
  await saveImportedRecipe({ ...draft, suggestedCategory: "אין" }, { categories: [] });
  expect(insertRecipeWithCategories).toHaveBeenLastCalledWith(expect.objectContaining({ categoryIds: [] }));
});
