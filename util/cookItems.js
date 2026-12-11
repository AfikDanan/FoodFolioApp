// The dishes of one cooking: [{ id, servings }]. Pure helpers to build the list
// from where cooking started (a cooking day or "just cook") and to edit it on
// the plan screen. No React and no database.

const n = (v, fallback) => (Number(v) > 0 ? Math.round(Number(v)) : fallback);

/**
 * From route params: { dishes: [{ id, servings }] } (just cook) or
 * { picks: { recipeId: meals }, people } (a cooking day: meals × people servings).
 */
export function itemsFromParams(params, recipes = []) {
  const p = params || {};
  if (Array.isArray(p.dishes)) {
    return p.dishes.filter((d) => d && Number(d.id)).map((d) => ({ id: Number(d.id), servings: n(d.servings, 4) }));
  }
  const people = n(p.people, 2);
  return Object.entries(p.picks || {})
    .filter(([, k]) => Number(k) > 0)
    .map(([id, k]) => ({ id: Number(id), servings: Math.round(Number(k) * people) }));
}

/** [{ r, factor }] for buildTracks; dishes whose recipe was deleted are left out. */
export function resolveItems(items, recipes) {
  return items
    .map((it) => {
      const r = recipes.find((x) => x.id === it.id);
      return r ? { r, factor: it.servings / (r.servings || 4) } : null;
    })
    .filter(Boolean);
}

// Add servings to a row that is already there instead of listing a recipe twice.
const merge = (items, id, servings) =>
  items.some((x) => x.id === id)
    ? items.map((x) => (x.id === id ? { ...x, servings: x.servings + servings } : x))
    : [...items, { id, servings }];

/** Replace one recipe with another, keeping how many servings are made. */
export function swapItem(items, fromId, toId) {
  const from = items.find((x) => x.id === fromId);
  if (!from || fromId === toId) return items;
  const rest = items.filter((x) => x.id !== fromId);
  if (rest.some((x) => x.id === toId)) return merge(rest, toId, from.servings);
  return items.map((x) => (x.id === fromId ? { id: toId, servings: x.servings } : x));
}

export const removeItem = (items, id) => items.filter((x) => x.id !== id);

export const addItem = (items, recipe) => merge(items, recipe.id, n(recipe.servings, 4));

export const setServings = (items, id, servings) =>
  items.map((x) => (x.id === id ? { ...x, servings: Math.max(1, Math.round(servings) || 1) } : x));

/** Same dishes in any order give the same string (to resume a saved session). */
export const itemsSignature = (items) =>
  JSON.stringify(items.map((x) => [x.id, x.servings]).sort((a, b) => a[0] - b[0]));
