// The app's real SQL on a real SQLite.
import { openMemoryDb } from "../../testing/sqlite";

let mockDb;
jest.mock("expo-sqlite", () => ({ openDatabaseAsync: jest.fn(async () => mockDb) }));

let d;
let shopping;
beforeEach(async () => {
  jest.resetModules();
  mockDb = openMemoryDb();
  jest.spyOn(console, "error").mockImplementation(() => {});
  d = require("../database");
  shopping = require("../shopping");
  await d.initDB();
});
afterEach(() => jest.restoreAllMocks());

const recipe = (title, categoryIds = []) => ({
  title,
  ingredients: [{ name: "קמח", quantity: "1", unit: "כוס" }],
  instructions: { 1: "אופים" },
  totalTime: "30 דקות",
  categoryIds,
});
const all = (sql, ...p) => mockDb.raw.prepare(sql).all(...p);
// makes the next INSERT into `table` that matches fail, as a full disk would
const failOn = (table, when) => {
  const run = mockDb.runAsync;
  mockDb.runAsync = async (sql, params) => {
    if (sql.includes(`INTO ${table}`) && when(params)) throw new Error("disk full");
    return run(sql, params);
  };
};

it("sets up the tables and starter categories, and can run again on an existing database", async () => {
  await d.initDB();
  expect((await d.fetchAllCategories()).map((c) => c.name)).toEqual(
    expect.arrayContaining(["עיקריות", "קינוחים", "מועדפים"])
  );
});

it("tells the caller when the database cannot be opened, and can try again", async () => {
  jest.resetModules();
  const SQLite = require("expo-sqlite");
  SQLite.openDatabaseAsync.mockRejectedValueOnce(new Error("no"));
  const fresh = require("../database");
  await expect(fresh.initDB()).rejects.toThrow("no");
  await expect(fresh.initDB()).resolves.toBeUndefined();
});

it("saves a recipe with its categories, and a category name may have a comma", async () => {
  const { id: cat } = await d.insertCategory("פסטות, פיצות");
  const id = await d.insertRecipeWithCategories(recipe("לזניה", [cat]));
  const row = await d.fetchRecipeById(id);
  const { categoryNamesOf } = require("../recipeUtils");
  expect(categoryNamesOf(row)).toEqual(["פסטות, פיצות"]);
  expect(categoryNamesOf((await d.fetchAllRecipesWithCategories())[0])).toEqual(["פסטות, פיצות"]);
  expect(categoryNamesOf({ categoryNames: null })).toEqual([]);
});

it("deleting a recipe also removes its categories and its planned meals", async () => {
  const { id: cat } = await d.insertCategory("א");
  const id = await d.insertRecipeWithCategories(recipe("עוגה", [cat]));
  await d.replaceMealPlan({ "2026-12-13|ערב": { id } });
  await d.deleteRecipeById(id);
  expect(all("SELECT * FROM recipe_categories")).toEqual([]);
  expect(await d.fetchMealPlan()).toEqual([]);
});

it("a new category does not inherit the recipes of a deleted one", async () => {
  const { id: old } = await d.insertCategory("ישנה");
  await d.insertRecipeWithCategories(recipe("עוגה", [old]));
  await d.deleteCategoryById(old);
  const { id: fresh } = await d.insertCategory("חדשה");
  expect(fresh).toBe(old); // SQLite gives the id again, which is why the links must go
  expect(all("SELECT * FROM recipe_categories")).toEqual([]);
});

it("cleans links left by older versions at startup", async () => {
  mockDb.raw.exec("INSERT INTO recipe_categories VALUES (77, 88); INSERT INTO meal_plan (day, meal_type, recipe_id) VALUES ('2026-12-13','ערב',77)");
  await d.initDB();
  expect(all("SELECT * FROM recipe_categories")).toEqual([]);
  expect(await d.fetchMealPlan()).toEqual([]);
});

it("keeps the old plan, list and recipe whole when a save fails in the middle", async () => {
  const id = await d.insertRecipeWithCategories(recipe("עוגה"));
  await d.replaceMealPlan({ "2026-12-13|ערב": { id } });
  await d.saveShoppingList([{ name: "חלב", quantity: 1, unit: "ליטר" }]);
  failOn("meal_plan", (p) => p[0] === "2026-12-15");
  failOn("shopping_list", (p) => p[0] === "רע");
  failOn("recipe_categories", () => true);
  await expect(d.replaceMealPlan({ "2026-12-14|ערב": { id }, "2026-12-15|ערב": { id } })).rejects.toThrow("disk full");
  await expect(d.saveShoppingList([{ name: "ביצים", quantity: 1, unit: "" }, { name: "רע", quantity: 1, unit: "" }])).rejects.toThrow("disk full");
  await expect(d.insertRecipeWithCategories(recipe("חצי", [1]))).rejects.toThrow("disk full");
  expect((await d.fetchMealPlan()).map((r) => r.day)).toEqual(["2026-12-13"]);
  expect((await d.fetchShoppingList()).map((r) => r.name)).toEqual(["חלב"]);
  expect(all("SELECT title FROM recipes").map((r) => r.title)).toEqual(["עוגה"]);
});

it("two saves at once do not mix or fail", async () => {
  const id = await d.insertRecipeWithCategories(recipe("עוגה"));
  await Promise.all([
    d.replaceMealPlan({ "2026-12-13|ערב": { id }, "2026-12-14|ערב": { id } }),
    d.saveShoppingList([{ name: "חלב", quantity: 1, unit: "ליטר" }]),
    d.setMeta("k", "v"),
    d.replaceMealPlan({ "2026-12-16|ערב": { id } }),
  ]);
  expect((await d.fetchMealPlan()).map((r) => r.day)).toEqual(["2026-12-16"]);
  expect(await d.getMeta("k")).toBe("v");
});

it("adding to the shopping list from two places keeps both", async () => {
  await Promise.all([
    shopping.addToShoppingList([{ name: "חלב", quantity: 1, unit: "ליטר", department: "אחר" }]),
    shopping.addToShoppingList([{ name: "ביצים", quantity: 6, unit: "יחידה", department: "אחר" }]),
  ]);
  expect((await d.fetchShoppingList()).map((r) => r.name).sort()).toEqual(["ביצים", "חלב"]);
});

it("gives one install id even when two requests ask at once", async () => {
  const [a, b] = await Promise.all([d.getInstallId(), d.getInstallId()]);
  expect(a).toBe(b);
  expect(a).toHaveLength(32);
});

it("keeps the background import queue: add, list newest first, update, delete", async () => {
  const a = await d.addImportJob({ url: "https://a.com/1", text: "cap" });
  const b = await d.addImportJob({ url: "https://b.com/2" });
  let jobs = await d.fetchImportJobs();
  expect(jobs.map((j) => j.id)).toEqual([b, a]);
  expect(jobs[1]).toMatchObject({ url: "https://a.com/1", text: "cap", status: "pending", attempts: 0, error: null });
  await d.updateImportJob(a, { status: "failed", error: "network", attempts: 3 });
  jobs = await d.fetchImportJobs();
  expect(jobs.find((j) => j.id === a)).toMatchObject({ status: "failed", error: "network", attempts: 3 });
  await d.updateImportJob(a, { status: "pending", error: null });
  expect((await d.fetchImportJobs()).find((j) => j.id === a)).toMatchObject({ status: "pending", error: null, attempts: 3 });
  await d.deleteImportJob(a);
  expect((await d.fetchImportJobs()).map((j) => j.id)).toEqual([b]);
});
