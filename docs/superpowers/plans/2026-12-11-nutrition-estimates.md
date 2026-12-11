# Nutrition estimates (AFI-11)

Approved design: `foodfolio-screens/nutrition/nutrition-v5.png` (header, hidden mode) with option **B** from
`nutrition-v6-options.png` (one line inside the header glass panel). Approximate values are fine.

## Goal

Show estimated calories, protein, carbs, fat, fiber, sugar, saturated fat and sodium per serving and for the whole
recipe on the recipe page. The user chooses in Settings (and inside the card) between:

- **Always shown** (`nutritionMode: "inline"`, default): one line inside the recipe header's glass panel:
  `600 קלוריות · 22 ג׳ חלבון · 101 ג׳ פחמ׳ · 12 ג׳ שומן`. Tapping it opens the nutrition card.
- **Hidden** (`nutritionMode: "button"`): no line; a 64px light glass round button bottom-left (same size, place and
  feel as the add-recipe `+` in `components/MyTabs.js`). Tapping opens the nutrition card the way `AddMenu` opens
  (Modal, blurred scrim, glass card growing from the button's corner with SPRING.menu, ✕ glass button in its place,
  reduced-motion fade).

## Source of numbers

The existing backend LLM (same client as `/substitute`). The model returns, per ingredient, edible grams and the 8
nutrients; the backend sums them (deterministic) and divides by servings. Estimates are fetched **on demand** (first
tap) and cached on the recipe, keyed by a hash of the ingredient list + servings, so they are recomputed only when the
ingredients change. No automatic calls on page open (they would use the daily import quota).

## Backend (`Backend/src/foodfolio`)

1. `schemas.py`: `NutritionIngredient {name ≤80, quantity >0 <100000, unit ≤20}`; `NutritionRequest {recipe_title ≤120 = "",
   servings int 1..100, ingredients 1..60}`; `ModelNutritionItem {name, grams, calories, protein_g, carbs_g, fat_g,
   fiber_g, sugar_g, sat_fat_g, sodium_mg}`; `ModelNutrition {items}`; `Nutrients` (the 8 fields, floats) and
   `Nutrition {servings, total: Nutrients, per_serving: Nutrients}`.
2. `prompts.py`: `NUTRITION_PROMPT` + `build_nutrition_text(request)`. Data is untrusted. Estimate the edible weight in
   grams of each listed amount (Israeli units: כוס 240 ml, כף 15, כפית 5, קורט ≈ 0.5 g, יחידה = typical size), then
   standard food-composition values (USDA FoodData Central-like) for the ingredient as listed (raw unless stated). One
   item per input ingredient, same order. Frying oil: count what is absorbed, not the whole pan. Water/ice = 0.
3. `llm.py`: `estimate_nutrition(request) -> ModelNutrition` via `_parse`, `NUTRITION_MAX_OUTPUT_TOKENS = 2500`.
4. `service.py`: `nutrition(request) -> Nutrition`: sum items, drop non-finite/negative values (treat as 0), cap absurd
   per-item values (e.g. calories > 20000 → 0), round (calories and sodium to int, grams to 1 decimal),
   `per_serving = total / servings`. Raise `upstream_error` if the model returned no items.
5. `handler.py`: route `"/nutrition"` → `{"nutrition": result.model_dump()}`, same rate limits as the others; update the
   module docstring.
6. Tests (pytest, fakes like the existing ones): service sums/rounds/clamps/divides; handler routes `/nutrition`,
   rejects bad bodies (400); prompt builder escapes/limits input.

## App

1. `util/prefs.js`: `nutritionMode: "inline" | "button"` (default `"inline"`), normalized; test in `prefs.test.js`.
2. `util/database.js`: add `nutrition TEXT` column to `recipes` with the existing `ALTER TABLE ... ADD COLUMN` helper;
   `saveRecipeNutrition(id, json)`; `fetchRecipeById` returns it. Web in-memory DB (`devSeed`) must support it too.
3. `util/nutrition.js`: `nutritionKey(ingredients, servings)` (stable string hash of name|quantity|unit|servings);
   `readCached(recipe)` → parsed value when key matches else null; `fetchNutrition(recipe)` → `apiPost("/nutrition", …)`
   then save `{key, servings, total, per_serving}`; `scaleTotal(perServing, n)`; `formatLine(perServing)`;
   `formatValue(field, v)` (calories/sodium int, grams int ≥10 else 1 decimal). Unit tests.
4. `components/NutritionCard.js`: the overlay (Modal like `AddMenu`): caption `ערכים תזונתיים · הערכה`, segmented
   `למנה | לכל המתכון` (whole = per serving × the servings currently chosen on the page), 4×2 grid (קלוריות, חלבון,
   פחמימות, שומן / סיבים, סוכרים, שומן רווי, נתרן) with units ג׳ / מ״ג, switch `להציג תמיד בדף המתכון` bound to
   `nutritionMode`, small note `הערכה לפי המצרכים. לא ייעוץ תזונתי.` States: loading (spinner + `מחשבים…`), error
   (message + `נסו שוב`), not configured. Reuse `Glass`, `PressableScale`, `useReducedMotion`, tokens `G`, `R`, `SPRING`.
5. `screens/RecipeDetailScreen.js` header redesign in the Home language (see `screens/HomeScreen.js` hero/panel styles):
   full-bleed hero (recipe image, else the Home green gradient), `clear` glass circle buttons (back, share, edit,
   delete) at the top, `darkGlass` panel at the hero bottom with kicker (category · tags), title (display900, white),
   row: total time (white meta) + `light` glass stepper `− N מנות +`. Inline mode adds a hairline and the nutrition line
   (or `✦ הערכת ערכים תזונתיים` when not computed yet; tap computes and opens the card). Keep every existing feature
   (diet flags, scale note/reset, ingredients, substitutes, steps, cooking-mode button, share, edit, delete) working.
   Button mode: render the floating glass button above the content, respecting the safe area, not covering the cook
   button at the end of the scroll (add bottom padding).
6. `screens/SettingsScreen.js`: row in an existing section, `ערכים תזונתיים` with segmented/switch `תמיד בדף המתכון`.
7. `util/devSeed.js`: give 2–3 seeded recipes a cached nutrition value so the web preview shows numbers without an API.
8. Jest tests: inline line renders with cached data and opens the card; button mode shows the button, not the line;
   the card's switch saves `nutritionMode`; whole-recipe toggle multiplies by servings; existing tests stay green.

## Verify

`npx jest`, `cd Backend && pytest`, web preview screenshots (390×844 @2x) of: header inline, button mode, card open,
settings row; before shot is `foodfolio-screens/nutrition/before-recipe.png`.
Note: the backend needs a `sam deploy` for `/nutrition` to work in the app.
