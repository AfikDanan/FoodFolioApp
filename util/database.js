import { Platform } from "react-native";
import * as SQLite from "expo-sqlite";

const DEFAULT_CATEGORY_IMAGE = "../images/category_placeholder.jpg";
const DEFAULT_RECIPE_IMAGE = "../images/recipe_placeholder.jpg";
// The design's starter categories; the planner and batch cooking key off them.
const DEFAULT_CATEGORIES = ["ארוחות בוקר", "עיקריות", "תוספות", "סלטים", "מאפים", "קינוחים"];
// Joins category names in one column; a name may contain a comma. See categoryNamesOf in recipeUtils.
const NAMES = "GROUP_CONCAT(c.name, char(31)) AS categoryNames";
let db;
let dbPromise;

// One connection for the whole app; reopening per query is slow and fails on web.
function getDb() {
  // The web preview has no persistent file storage in dev, so it uses memory.
  dbPromise ??= SQLite.openDatabaseAsync(Platform.OS === "web" ? ":memory:" : "recipes.db").catch((e) => {
    dbPromise = undefined; // so the next call can try again
    throw e;
  });
  return dbPromise;
}

let lastWrite = Promise.resolve();

// Runs a write as one unit: all of it is saved or none of it. Writes wait for each other, because they share one
// connection and SQLite cannot open a transaction inside another. Never call write() inside a write() task.
function write(task) {
  const run = async () => {
    db = await getDb();
    let result;
    await db.withTransactionAsync(async () => {
      result = await task(db);
    });
    return result;
  };
  const done = lastWrite.then(run, run);
  lastWrite = done.catch(() => {});
  return done;
}

/** Creates or updates the tables. Throws when the database cannot be used; calling it again retries. */
async function initDB() {
  db = await getDb();
  // WAL needs shared memory, which the browser build of SQLite does not have.
  if (Platform.OS !== "web") await db.runAsync("PRAGMA journal_mode = WAL;");
  await write(async () => {
    await createTables();
    await migrateSchema();
    await removeOrphans();
    for (const name of [...DEFAULT_CATEGORIES, "מועדפים"]) {
      await db.runAsync("INSERT OR IGNORE INTO categories (name) VALUES (?);", [name]);
    }
  });
}

async function createTables() {
  await db.runAsync(`
    CREATE TABLE IF NOT EXISTS recipes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      ingredients TEXT NOT NULL,
      instructions TEXT NOT NULL,
      image TEXT DEFAULT '${DEFAULT_RECIPE_IMAGE}',
      totalTime TEXT
    );
  `);
  await db.runAsync(`
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY NOT NULL,
      name TEXT NOT NULL UNIQUE,
      image TEXT DEFAULT '${DEFAULT_CATEGORY_IMAGE}'
    );
  `);
  await db.runAsync(`
    CREATE TABLE IF NOT EXISTS recipe_categories (
      recipeId INTEGER,
      categoryId INTEGER,
      PRIMARY KEY (recipeId, categoryId),
      FOREIGN KEY (recipeId) REFERENCES recipes(id) ON DELETE CASCADE,
      FOREIGN KEY (categoryId) REFERENCES categories(id) ON DELETE CASCADE
    );
  `);
  await db.runAsync(`
    CREATE TABLE IF NOT EXISTS shopping_list (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      department TEXT DEFAULT 'אחר'
    );
  `);
  await db.runAsync(`
    CREATE TABLE IF NOT EXISTS meal_plan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      day TEXT NOT NULL,
      meal_type TEXT NOT NULL,
      recipe_id INTEGER NOT NULL,
      FOREIGN KEY (recipe_id) REFERENCES recipes (id)
    );
  `);
}

// SQLite leaves foreign keys off, so the CASCADE above does nothing on the phone: deletes remove the linked rows
// themselves, and this clears what older versions left. A leftover link is not harmless, since a new category can
// get a deleted one's id and would show its recipes.
async function removeOrphans() {
  await db.runAsync(
    "DELETE FROM recipe_categories WHERE recipeId NOT IN (SELECT id FROM recipes) OR categoryId NOT IN (SELECT id FROM categories);"
  );
  await db.runAsync("DELETE FROM meal_plan WHERE recipe_id NOT IN (SELECT id FROM recipes);");
}

async function addColumnIfMissing(table, column, definition) {
  const cols = await db.getAllAsync(`PRAGMA table_info(${table});`);
  if (!cols.some((c) => c.name === column)) {
    await db.runAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

async function migrateSchema() {
  await addColumnIfMissing("recipes", "servings", "INTEGER DEFAULT 4");
  await addColumnIfMissing("shopping_list", "checked", "INTEGER DEFAULT 0");
  await addColumnIfMissing("shopping_list", "from_recipes", "TEXT");
  await addColumnIfMissing("meal_plan", "prep_state", "TEXT");
  await addColumnIfMissing("recipes", "tags", "TEXT");
  await addColumnIfMissing("recipes", "fridge_days", "INTEGER");
  await addColumnIfMissing("recipes", "est_idx", "TEXT");
  await addColumnIfMissing("recipes", "source_url", "TEXT");
  await addColumnIfMissing("recipes", "nutrition", "TEXT");
  await db.runAsync("CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);");
  // Links shared into the app and imported in the background (util/importQueue.js).
  await db.runAsync(
    "CREATE TABLE IF NOT EXISTS import_queue (id INTEGER PRIMARY KEY AUTOINCREMENT, url TEXT NOT NULL, text TEXT, status TEXT NOT NULL, error TEXT, attempts INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);"
  );
}

// Random per-install id, sent to the import API so it can rate-limit abuse.
async function getInstallId() {
  const id = Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10).padEnd(8, "0")).join("");
  // two requests may ask at once: the first one's id stays
  await write(() => db.runAsync("INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?);", ["install_id", id]));
  return getMeta("install_id");
}

async function fetchAllRecipes() {
  try {
    db = await getDb();
    const rows = await db.getAllAsync("SELECT * FROM recipes;");
    return rows;
  } catch (error) {
    console.error("Error fetching recipes:", error);
  }
}

async function fetchRecipeById(id) {
  try {
    db = await getDb();
    const row = await db.getFirstAsync(
      `
      SELECT r.*, ${NAMES} 
      FROM recipes r
      LEFT JOIN recipe_categories rc ON r.id = rc.recipeId
      LEFT JOIN categories c ON rc.categoryId = c.id
      WHERE r.id = ?
      GROUP BY r.id;
    `,
      [id]
    );
    return row;
  } catch (error) {
    console.error("Error fetching recipe with ID:", id, error);
  }
}

// Cache the nutrition estimate (a JSON string) on the recipe.
async function saveRecipeNutrition(id, json) {
  await write(() => db.runAsync("UPDATE recipes SET nutrition = ? WHERE id = ?;", [json, id]));
}

/** Deletes a recipe with its categories and planned meals. Throws when it fails. */
async function deleteRecipeById(id) {
  await write(async () => {
    await db.runAsync("DELETE FROM recipe_categories WHERE recipeId = ?;", [id]);
    await db.runAsync("DELETE FROM meal_plan WHERE recipe_id = ?;", [id]);
    await db.runAsync("DELETE FROM recipes WHERE id = ?;", [id]);
  });
}

async function fetchAllCategories() {
  try {
    db = await getDb();
    const rows = await db.getAllAsync(
      "SELECT id, name, image FROM categories;"
    );
    return rows;
  } catch (error) {
    console.error("Failed to fetch categories", error);
  }
}

async function insertCategory(name, image = DEFAULT_CATEGORY_IMAGE) {
  try {
    const id = await write(async () => {
      const existing = await db.getFirstAsync("SELECT id FROM categories WHERE name = ?", [name]);
      if (existing) return existing.id;
      return (await db.runAsync("INSERT INTO categories (name, image) VALUES (?, ?);", [name, image])).lastInsertRowId;
    });
    return { success: true, id };
  } catch (error) {
    console.error("Error inserting new category:", error);
    return { success: false, id: null };
  }
}

/** Deletes a category; its recipes stay. Throws when it fails. */
async function deleteCategoryById(categoryId) {
  await write(async () => {
    await db.runAsync("DELETE FROM recipe_categories WHERE categoryId = ?;", [categoryId]);
    await db.runAsync("DELETE FROM categories WHERE id = ?;", [categoryId]);
  });
}

async function linkCategories(recipeId, categoryIds) {
  for (const categoryId of new Set(categoryIds || [])) {
    await db.runAsync("INSERT INTO recipe_categories (recipeId, categoryId) VALUES (?, ?);", [recipeId, categoryId]);
  }
}

/** Saves a new recipe and returns its id. Throws when it fails. */
async function insertRecipeWithCategories(recipe) {
  return write(async () => {
    const { lastInsertRowId } = await db.runAsync(
      "INSERT INTO recipes (title, ingredients, instructions, image, totalTime, servings, tags, fridge_days, est_idx, source_url, nutrition) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);",
      [
        recipe.title,
        JSON.stringify(recipe.ingredients),
        JSON.stringify(recipe.instructions),
        recipe.image || null, // no photo: the UI draws a tinted placeholder
        recipe.totalTime,
        recipe.servings || 4,
        JSON.stringify(recipe.tags || []),
        recipe.fridgeDays ?? null,
        JSON.stringify(recipe.estimatedIdx || []),
        recipe.sourceUrl || null,
        recipe.nutrition ? JSON.stringify(recipe.nutrition) : null,
      ]
    );
    await linkCategories(lastInsertRowId, recipe.categoryIds);
    return lastInsertRowId;
  });
}

async function fetchAllRecipesWithCategories() {
  try {
    db = await getDb();
    const rows = await db.getAllAsync(`
      SELECT r.id, r.title, r.ingredients, r.instructions, r.image, r.totalTime, r.servings, r.tags, r.fridge_days, r.est_idx, r.source_url, ${NAMES}
      FROM recipes r
      LEFT JOIN recipe_categories rc ON r.id = rc.recipeId
      LEFT JOIN categories c ON rc.categoryId = c.id
      GROUP BY r.id;
    `);
    return rows;
  } catch (error) {
    console.error("Error fetching recipes with categories", error);
    throw error;
  }
}

/** Returns whether it was saved. `recipe.estimatedIdx` is kept as stored when it is not given. */
async function updateRecipeWithCategories(id, recipe, categoryIds) {
  try {
    await write(async () => {
      await db.runAsync(
        "UPDATE recipes SET title = ?, ingredients = ?, instructions = ?, image = ?, totalTime = ?, servings = ?, source_url = ?, est_idx = COALESCE(?, est_idx) WHERE id = ?;",
        [
          recipe.title,
          recipe.ingredients,
          recipe.instructions,
          recipe.image,
          recipe.totalTime,
          recipe.servings || 4,
          recipe.sourceUrl || null,
          recipe.estimatedIdx ? JSON.stringify(recipe.estimatedIdx) : null,
          id,
        ]
      );
      await db.runAsync("DELETE FROM recipe_categories WHERE recipeId = ?;", [id]);
      await linkCategories(id, categoryIds);
    });
    return true;
  } catch (error) {
    console.error("Failed to update recipe:", error);
    return false;
  }
}

// Throws when it fails: an empty answer would be saved back over the real one.
async function fetchShoppingList() {
  db = await getDb();
  return db.getAllAsync("SELECT * FROM shopping_list;");
}

/** Replaces the whole list. Throws when it fails, and the saved list stays as it was. */
async function saveShoppingList(list) {
  await write(async () => {
    await db.runAsync("DELETE FROM shopping_list;");
    for (const item of list) {
      await db.runAsync(
        "INSERT INTO shopping_list (name, quantity, unit, department, checked, from_recipes) VALUES (?, ?, ?, ?, ?, ?);",
        [
          item.name,
          item.quantity,
          item.unit,
          item.department || "אחר",
          item.checked ? 1 : 0,
          JSON.stringify(item.from || []),
        ]
      );
    }
  });
}

// Throws when it fails: an empty answer would be saved back over the real one.
async function fetchMealPlan() {
  db = await getDb();
  return db.getAllAsync("SELECT * FROM meal_plan;");
}

// Writes a whole plan snapshot: { "YYYY-MM-DD|meal": { id, prep } }. Throws when it fails, and the saved plan stays.
async function replaceMealPlan(plan) {
  await write(async () => {
    await db.runAsync("DELETE FROM meal_plan;");
    for (const [key, slot] of Object.entries(plan)) {
      const [day, meal] = key.split("|");
      await db.runAsync("INSERT INTO meal_plan (day, meal_type, recipe_id, prep_state) VALUES (?, ?, ?, ?);", [
        day,
        meal,
        slot.id,
        slot.prep || null,
      ]);
    }
  });
}

async function getMeta(key) {
  db = await getDb();
  const row = await db.getFirstAsync("SELECT value FROM app_meta WHERE key = ?;", [key]);
  return row ? row.value : null;
}

async function setMeta(key, value) {
  await write(() => db.runAsync("INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?);", [key, String(value)]));
}

/** Adds a pending background import and returns its id. */
async function addImportJob({ url, text }) {
  return write(
    async () =>
      (
        await db.runAsync(
          "INSERT INTO import_queue (url, text, status, attempts, created_at) VALUES (?, ?, 'pending', 0, ?);",
          [url, text || null, Date.now()]
        )
      ).lastInsertRowId
  );
}

/** Every background import, newest first. */
async function fetchImportJobs() {
  db = await getDb();
  return db.getAllAsync("SELECT * FROM import_queue ORDER BY created_at DESC, id DESC;");
}

const JOB_COLUMNS = ["status", "error", "attempts", "text", "url"];

/** Changes some of a job's fields: { status, error, attempts }. */
async function updateImportJob(id, patch) {
  const keys = Object.keys(patch).filter((k) => JOB_COLUMNS.includes(k));
  if (!keys.length) return;
  await write(() =>
    db.runAsync(`UPDATE import_queue SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?;`, [
      ...keys.map((k) => patch[k] ?? null),
      id,
    ])
  );
}

async function deleteImportJob(id) {
  await write(() => db.runAsync("DELETE FROM import_queue WHERE id = ?;", [id]));
}

export {
  addImportJob,
  fetchImportJobs,
  updateImportJob,
  deleteImportJob,
  initDB,
  getInstallId,
  getMeta,
  setMeta,
  replaceMealPlan,
  fetchRecipeById,
  saveRecipeNutrition,
  fetchAllRecipes,
  deleteRecipeById,
  fetchAllCategories,
  insertCategory,
  deleteCategoryById,
  insertRecipeWithCategories,
  fetchAllRecipesWithCategories,
  updateRecipeWithCategories,
  fetchShoppingList,
  saveShoppingList,
  fetchMealPlan,
};
