import { importFromText, importFromUrl } from "./importRecipe";
import { readCaption } from "./captionReading";
import { insertRecipeWithCategories } from "./database";
import { stepsToObject } from "./recipeUtils";
import { socialKind } from "./importErrors";

/**
 * Imports one link: an Instagram post is read in the hidden WebView first (the server cannot see its caption);
 * anything else, or a post whose caption could not be read, goes to the API as a link.
 * Used by the Add Recipe screen and by the background queue.
 */
export async function importLink(link, names, text = "", opts = {}) {
  if (socialKind(link) === "instagram") {
    const caption = await readCaption(link, { signal: opts.signal });
    if (caption) return importFromText(caption, names, opts);
  }
  return importFromUrl(link, names, text, opts);
}

/**
 * Saves an imported draft as it came back (no review): the suggested category is used when it exists.
 * Resolves `{ id, title }` of the new recipe. Throws when saving fails.
 */
export async function saveImportedRecipe(draft, { sourceUrl = null, categories = [] } = {}) {
  const title = String(draft.title || "").trim();
  const category = categories.find((c) => c.name === draft.suggestedCategory);
  const id = await insertRecipeWithCategories({
    title,
    ingredients: draft.ingredients,
    instructions: stepsToObject(draft.steps || [], draft.stepGroups),
    totalTime: draft.totalTime,
    servings: draft.servings,
    tags: draft.tags,
    fridgeDays: draft.fridgeDays,
    estimatedIdx: draft.estimatedIdx,
    sourceUrl: sourceUrl || draft.sourceUrl || null,
    categoryIds: category ? [category.id] : [],
  });
  return { id, title };
}
