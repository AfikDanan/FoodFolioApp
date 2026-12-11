# Multi-Recipe Cooking: Clear Plan, Quick Cook and Finish-By Planner — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a person cook several recipes together from a clear, editable plan, either right now ("just cook") or timed to finish by a chosen hour, with a schedule that respects the oven and the burners.

**Architecture:** The pure scheduler in `util/cookSession.js` learns about kitchen resources (oven slots and temperature, burners) from a new pure module `util/kitchen.js`, and a backward "finish by" calculation sits on top of the forward simulation. `CookTogetherScreen` stops depending on cooking-day `picks/people` and takes a generic dish list (`[{ id, servings }]`) that the plan screen can edit (swap, remove, add, change servings). A new `QuickCookScreen` builds that list without dates or meals; the cooking-day flow (`BatchCooking`) gains a finish time and a dish editor on its plan step.

**Tech Stack:** Expo 58 / React Native 0.88, React 19, Jest (`jest-expo`) + `@testing-library/react-native`, SQLite meta store (`getMeta/setMeta`). No new dependencies.

**Spec:** Bar's request in the project thread (2026-12-11), summarised under "Requirements" below. Builds on PR #5 (Linear AFI-8, branch `claude/project-thread-8rdfjq`), which this branch is based on.

## Requirements (from Bar)

1. Multi-recipe flow: a clear plan, and the ability to change recipes in it.
2. "Just cook" mode: pick a few recipes and start cooking. No dates, no splitting into meals.
3. Work planner: e.g. Friday, 6 dishes, done by 18:00. The app computes when to start and the schedule, assuming the oven takes 1–2 dishes at a time depending on size and the stove has 4–5 burners.
4. Known bugs to fix on the way (found while testing AFI-10):
   - The plan puts two dishes in the oven at different temperatures at the same time (chicken 200°, cake 170°).
   - Kitchen time differs between screens: cooking-day plan says 1:33, cooking screen and Home card say 1:13 (the plan step adds 20 minutes of packing to the number).

## Decisions made in this plan (Bar can override)

| Topic | Decision |
|---|---|
| Kitchen defaults | Oven: 2 slots. Burners: 4. Editable in Settings → "המטבח שלי" (oven 1–4 slots, burners 2–6). |
| Dish size in the oven | A dish takes 1 oven slot. It takes 2 ("large") when its amount factor is ≥ 2 or a step says `תבנית גדולה`, `מגש התנור` or `מגש תנור`. Never more than the oven has. |
| Oven temperature | Two dishes share the oven only when their temperatures are within 15°. A step with no temperature fits with anything. |
| What holds a resource | An oven step holds the oven from setup until its timer ends. A stove step (frying, simmering) holds one burner for its duration, hands-on or not. Preheating (`מחממים תנור`) holds nothing. |
| Finish-by buffer | Start = finish − kitchen time − buffer. Buffer = 10% of kitchen time, at least 10 and at most 30 minutes ("מרווח להגשה"). |
| Time input | 15-minute steps with the existing `Stepper`; no date-time picker dependency. |
| Packing time | Cooking-day plan shows the same kitchen time as everywhere else; packing (20 min) is a separate line, not added to the number. |
| Editing during cooking | Recipes can be changed only on the plan screen, before "מתחילים לבשל". |
| Edits from a cooking day | Changes on the kitchen plan apply to this cooking only. The cooking-day plan step (in Meal Plan) is where swaps also update the week. A note on the kitchen plan says so, with a link. |
| Reminders | Bar approved (2026-12-11): a local notification at the computed start time, with a Settings switch to turn it off and a choice of how early (at start, 15, 30 or 60 min before). Default: on, 15 min before. Adds `expo-notifications` (new build). |

## Global Constraints

- All UI copy is Hebrew, RTL, in the app's existing voice (short, plain sentences, `·` separators).
- No new npm dependencies, except `expo-notifications` for Task 10 (approved by Bar). Icons: `Ionicons`, plus `MaterialCommunityIcons` (`stove`, `toaster-oven`) from `@expo/vector-icons`.
- Pure logic stays in `util/` with no React and no database imports, unit-tested.
- With the default kitchen and recipes whose steps use no oven or stove, `simulate()` must return exactly what it returns today (existing `cookSession.test.js` stays green unchanged).
- Bar's rule for every Linear issue: documented, tested, short code comments, before/after screenshots for UI changes. Screenshots go to `/mnt/project-files/foodfolio-screens/afi-8/` (Expo web build + Playwright, 390×844, deviceScaleFactor 2; the web preview auto-seeds sample recipes via `util/devSeed.js`).

## Review Focus

1. **Finish time already passed, or start time in the past.** Expect a clear warning ("כבר מאוחר להתחיל ב־14:10") and the honest alternative ("אם מתחילים עכשיו, מוכן ב־19:25"), never a negative or past start shown as the plan. → Task 4.
2. **Oven over-subscribed with conflicting temperatures, or a dish bigger than the oven.** Expect the dishes to queue one after another with no deadlock; a dish whose slots exceed capacity is clamped to the full oven. → Task 3.
3. **Swapping in a recipe that is already in the list / removing the last dish.** Expect the servings to merge into the existing row; with no dishes left, the start button is disabled with "בחרו לפחות מתכון אחד". → Task 5.
4. **Resuming a saved run after the dish list changed.** Expect no stale resume: the signature changes with any edit, so an old run is ignored. → Task 5.
5. **Finish time after midnight** (finish 00:30, cooking 3 hours). Expect start 21:00-ish the previous evening, computed on real dates, not "minus hours" on a clock. → Task 4.

---

## File Structure

| File | Responsibility |
|---|---|
| `util/kitchen.js` (new) | Kitchen capacities and defaults, reading a step's resource and temperature, oven-slot size of a dish, temperature compatibility, finish-by math. Pure. |
| `util/cookSession.js` (modify) | `classifyStep` adds `resource`/`temp`; `buildTracks` adds per-step `units`; `simulate`, `minutesLeft`, `currentTrack`, `upcoming` respect resources. New `kitchenTotal`. |
| `util/cookItems.js` (new) | The dish list: resolving route params to `[{ r, factor }]`, swap/remove/add/servings edits, signature. Pure. |
| `util/prefs.js` (modify) | `kitchen: { ovenSlots, burners }` in prefs. |
| `util/planStore.js` (modify) | `finishBy` ("HH:MM" or null) in the cooking-day session. |
| `components/FinishBy.js` (new) | "Start now / finish by" control: day chips (optional) + time stepper + computed start line. |
| `components/DishEditor.js` (new) | Rows of dishes with servings stepper, swap, remove, and "+ מתכון"; uses `RecipePickerSheet`. |
| `screens/CookTogetherScreen.js` (modify) | Plan header (start, finish, hands-on, oven/stove), editable dishes, finish-by, appliance icons in the work order, waiting-for-oven state while cooking. |
| `screens/QuickCookScreen.js` (new) | Multi-select recipes with servings, then start. |
| `components/BatchCooking.js` (modify) | Finish time on step 1, dish editor and start time on step 3, packing line fix. |
| `screens/HomeScreen.js`, `screens/MealPlanningScreen.js`, `App.js` (modify) | Entry points to quick cook; start time on the cooking-day card; consistent kitchen time. |
| `screens/SettingsScreen.js` (modify) | "המטבח שלי" section. |

---

### Task 1: Read the oven, stove and temperature from a step

**Files:**
- Create: `util/kitchen.js`
- Modify: `util/cookSession.js` (`classifyStep`, `buildTracks`)
- Test: `util/__tests__/kitchen.test.js`, `util/__tests__/cookSession.test.js`

**Interfaces:**
- Produces:
  - `DEFAULT_KITCHEN = { ovenSlots: 2, burners: 4 }`
  - `stepResource(text: string) -> "oven" | "stove" | null`
  - `stepTemp(text: string) -> number | null` (°C, from `180 מעלות`, `180°`, `ב־180`)
  - `dishOvenUnits(steps: string[], factor: number) -> 1 | 2`
  - `tempsFit(a: number|null, b: number|null) -> boolean` (|a−b| ≤ 15, or either null)
  - `classifyStep(text)` now returns `{ kind, minutes, stated, resource, temp }`
  - each `track.steps[i]` gains `resource`, `temp`, `units` (oven: `dishOvenUnits`, stove: 1, none: 0)

- [ ] **Step 1: Write failing tests** in `util/__tests__/kitchen.test.js`:

```js
expect(stepResource("מכניסים לתנור ל־40 דקות")).toBe("oven");
expect(stepResource("צולים את העוף 50 דקות")).toBe("oven");
expect(stepResource("מבשלים בסיר על אש נמוכה 30 דקות")).toBe("stove");
expect(stepResource("מטגנים את הבצל במחבת")).toBe("stove");
expect(stepResource("מחממים תנור ל־180 מעלות")).toBe(null); // preheat holds nothing
expect(stepResource("קוצצים את הבצל")).toBe(null);
expect(stepTemp("אופים ב־170 מעלות 35 דקות")).toBe(170);
expect(stepTemp("בתנור 200° כשעה")).toBe(200);
expect(stepTemp("מבשלים 20 דקות")).toBe(null);
expect(dishOvenUnits(["אופים בתבנית גדולה"], 1)).toBe(2);
expect(dishOvenUnits(["אופים 30 דקות"], 2)).toBe(2);
expect(dishOvenUnits(["אופים 30 דקות"], 1)).toBe(1);
expect(tempsFit(170, 180)).toBe(true);
expect(tempsFit(170, 200)).toBe(false);
expect(tempsFit(null, 200)).toBe(true);
```

And in `cookSession.test.js`: `buildTracks` on a recipe with an oven step gives that step `{ resource: "oven", temp: 180, units: 1 }`.

- [ ] **Step 2:** `npx jest util/__tests__/kitchen.test.js` → FAIL (module not found).
- [ ] **Step 3: Implement** `util/kitchen.js`. Oven regex: `תנור|אופים|לאפות|צולים|לצלות|גריל` minus preheat (`מחממים|מחמם|חימום` + `תנור`). Stove regex: `סיר|מחבת|על (?:ה)?אש|מבשלים|לבשל|מטגנים|מקפיצים|מרתיחים|מצמצמים|מאדים|צורבים|משחימים|קולים|מזהיבים|wok|ווק`. Oven wins over stove. Overnight steps (the existing `לילה` branch) get `resource: null`. Wire into `classifyStep` and `buildTracks`. Short comment on each rule.
- [ ] **Step 4:** `npx jest util/__tests__` → PASS (existing tests unchanged).
- [ ] **Step 5: Commit** `feat(kitchen): read oven, stove and temperature from recipe steps`.

### Task 2: Kitchen settings

**Files:**
- Modify: `util/prefs.js`, `screens/SettingsScreen.js`
- Test: `util/__tests__/prefs.test.js` (new)

**Interfaces:**
- Consumes: `DEFAULT_KITCHEN` (Task 1)
- Produces: `prefs.kitchen: { ovenSlots: 1..4, burners: 2..6 }`; `saveKitchen(patch)`.

- [ ] **Step 1: Failing test:** `normalizePrefs(null).kitchen` equals `{ ovenSlots: 2, burners: 4 }`; `normalizePrefs({ kitchen: { ovenSlots: 9, burners: 1 } }).kitchen` equals `{ ovenSlots: 4, burners: 2 }`; non-numbers fall back to defaults.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement** clamping in `normalizePrefs` and `saveKitchen`. Settings: new section "המטבח שלי" with two `Stepper` rows: "מקומות בתנור" (hint: "תבנית גדולה תופסת שניים") and "להבות בכיריים", below the cooking section.
- [ ] **Step 4:** run → PASS. Screenshot Settings before/after.
- [ ] **Step 5: Commit** `feat(settings): oven slots and burners`.

### Task 3: Resource-aware scheduler, and one kitchen time everywhere

**Files:**
- Modify: `util/cookSession.js` (`simulate`, `minutesLeft`, `currentTrack`, `upcoming`), `components/BatchCooking.js` (packing line), `screens/HomeScreen.js`
- Test: `util/__tests__/cookSession.test.js`

**Interfaces:**
- Consumes: Task 1 step fields, Task 2 `prefs.kitchen`
- Produces:
  - `simulate(tracks, init?, last?, kitchen = DEFAULT_KITCHEN)`; `init[ti].hold` optional `{ resource, units, temp }` held until `freeIn`. Result adds `order[k].resource` and `waits: [{ at, ti, resource, minutes }]` (time a ready step waited for the oven/burner).
  - `minutesLeft(tracks, run, now, kitchen)`
  - `blockedBy(tracks, run, ti, kitchen) -> "oven" | "stove" | null` (live: the current step of track `ti` cannot start because a running timer holds the resource)
  - `currentTrack(tracks, run, preferred, kitchen)` skips blocked tracks; returns -1 when all ready tracks are blocked.
  - `kitchenTotal(tracks, kitchen) -> minutes` = `Math.round(simulate(...).total)`, the one number every screen shows.

Rule in `simulate`: a ready step whose resource is full (oven: units used + needed > `ovenSlots`, or any oven dish at a temperature that does not `tempsFit`; stove: burners used = `burners`) is not eligible. If nothing is eligible, time jumps to the earliest moment a track becomes free or a resource is released. Units above capacity are clamped to capacity.

- [ ] **Step 1: Failing tests:**

```js
test("two oven dishes at 200° and 170° do not bake together", () => {
  // chicken: "צולים ב־200 מעלות 60 דקות"; cake: "אופים ב־170 מעלות 40 דקות"
  const p = simulate(tracks, undefined, null, { ovenSlots: 2, burners: 4 });
  const [a, b] = ovenSpans(p); // helper in the test: passive oven segments
  expect(a.end <= b.start || b.end <= a.start).toBe(true);
});
test("two oven dishes at the same temperature share a 2-slot oven", ...) // spans overlap
test("a large dish fills the oven", ...) // factor 2 + another 180° dish → no overlap
test("a 1-slot oven runs oven dishes one at a time", ...)
test("five simmering pots on four burners: the fifth waits", ...) // p.waits has one stove entry
test("a dish larger than the oven still gets scheduled", ...) // ovenSlots 1, large dish → finishes, no infinite loop
test("no oven or stove steps: same result as before", ...) // deep-equal to the pre-change fixture
test("currentTrack skips a recipe waiting for a busy oven", ...)
test("minutesLeft counts a running oven timer as holding the oven", ...)
```

- [ ] **Step 2:** `npx jest util/__tests__/cookSession.test.js` → new tests FAIL.
- [ ] **Step 3: Implement** in `simulate` a `holds` list `[{ ti, resource, units, temp, until }]`, freed when `t >= until`. Pass `prefs.kitchen` from every caller (`CookTogetherScreen`, `BatchCooking`, `HomeScreen`) and replace their own `Math.round(simulate(...).total)` with `kitchenTotal`. In `BatchCooking` step 3 show `timeLabel(kitchenMinutes)` as "במטבח" and a separate line "ועוד כ־20 דק׳ חלוקה לקופסאות".
- [ ] **Step 4:** run → PASS; full `npx jest` → PASS.
- [ ] **Step 5: Commit** `fix(cook-together): respect oven slots, oven temperature and burners; one kitchen time on every screen`.

### Task 4: Finish-by math

**Files:**
- Modify: `util/kitchen.js`
- Test: `util/__tests__/kitchen.test.js`

**Interfaces:**
- Produces:
  - `serveBuffer(totalMin) -> minutes` (10% of total, clamped 10..30)
  - `planStart({ totalMin, finishAt: Date, now: Date }) -> { startAt: Date, bufferMin, late: boolean, readyIfNow: Date }`
  - `finishDate(day: Date, hhmm: "HH:MM") -> Date`
  - `shiftTime(hhmm, deltaMin) -> "HH:MM"` (wraps at 24h, 15-min steps used by the UI)

- [ ] **Step 1: Failing tests:**

```js
const now = new Date(2026, 11, 11, 9, 0);
const r = planStart({ totalMin: 180, finishAt: new Date(2026, 11, 11, 18, 0), now });
expect(r.bufferMin).toBe(18);
expect(r.startAt).toEqual(new Date(2026, 11, 11, 14, 42));
expect(r.late).toBe(false);
const late = planStart({ totalMin: 180, finishAt: new Date(2026, 11, 11, 11, 0), now });
expect(late.late).toBe(true);
expect(late.readyIfNow).toEqual(new Date(2026, 11, 11, 12, 18));
expect(serveBuffer(40)).toBe(10);
expect(serveBuffer(600)).toBe(30);
// after midnight
const night = planStart({ totalMin: 180, finishAt: finishDate(new Date(2026, 11, 12), "00:30"), now });
expect(night.startAt).toEqual(new Date(2026, 11, 11, 21, 12));
expect(shiftTime("23:45", 15)).toBe("00:00");
```

- [ ] **Step 2:** run → FAIL. **Step 3:** implement with `Date` arithmetic in ms. **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(kitchen): compute the start time from a finish time`.

### Task 5: The dish list (generic input for cooking together)

**Files:**
- Create: `util/cookItems.js`
- Test: `util/__tests__/cookItems.test.js`

**Interfaces:**
- Produces (`items` is `[{ id: number, servings: number }]`):
  - `itemsFromParams(params, recipes) -> items` — accepts `{ dishes }` (quick cook) or `{ picks, people }` (cooking day: `servings = k * people`).
  - `resolveItems(items, recipes) -> [{ r, factor }]` (`factor = servings / r.servings`, recipes missing from the DB dropped)
  - `swapItem(items, fromId, toId)` keeps servings; if `toId` is already listed, servings merge into that row.
  - `removeItem(items, id)`, `addItem(items, recipe)` (servings = `recipe.servings || 4`; merges if present), `setServings(items, id, n)` (min 1).
  - `itemsSignature(items) -> string` (sorted, used for resume).

- [ ] **Step 1: Failing tests** covering: picks `{5: 2}` with people 3 → `[{ id: 5, servings: 6 }]`; swap keeps 6 servings on the new id; swap onto an existing id merges (6 + 4 = 10, one row); remove last → `[]`; signature differs after any edit and is order-independent.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat(cook-together): a dish list that can be edited`.

### Task 6: A clear, editable kitchen plan

**Files:**
- Create: `components/DishEditor.js`, `components/FinishBy.js`
- Modify: `screens/CookTogetherScreen.js`
- Test: `screens/__tests__/CookTogetherPlan.test.js` (new; mock `util/database` like `RecipeDetailStages.test.js`)

**Interfaces:**
- Consumes: Tasks 3–5.
- Produces:
  - `<DishEditor items recipes onChange />` — row per dish: image, title, `{servings} מנות` stepper, "החלפה" (opens `RecipePickerSheet`, then `swapItem`), remove (×); footer "+ עוד מתכון" (`addItem`). Empty list shows "בחרו לפחות מתכון אחד".
  - `<FinishBy value={{ mode: "now" | "by", day?: Date, time: "HH:MM" }} days? totalMin onChange />` — chips "מתחילים עכשיו" / "לסיים עד"; optional day chips (היום, מחר, then day names, 7 days) when `days` is passed; time stepper ±15 min; result line from `planStart`: "מתחילים ב־14:42 · מוכן ב־18:00 (כולל 18 דק׳ מרווח)" or, when late, "כבר מאוחר להתחיל ב־… · אם מתחילים עכשיו, מוכן ב־…".
  - `CookTogetherScreen` route params: `{ dishes }` or `{ picks, people }`, plus optional `finishBy: "HH:MM"`, `date: "YYYY-MM-DD"`, `fromCookDay: boolean`.

Plan screen layout, top to bottom:
1. Header: `{n} מתכונים · מתחילים {start} · מוכן {end}`; sub-line `{hands-on} עבודה · {passive} מתבשל לבד · תנור {k} מנות · עד {m} להבות יחד`.
2. `FinishBy` (day chips only in quick mode; cooking day passes its date).
3. "המנות" — `DishEditor`. When `fromCookDay`: note "השינויים כאן לבישול הזה בלבד. לשינוי החלוקה לשבוע:" + link "עריכת יום הבישול".
4. The existing lane chart; oven/stove segments get the `toaster-oven`/`stove` icon at their start.
5. "סדר העבודה" with clock times from the planned start (or now). A block that waited shows "מחכים לתנור" / "מחכים ללהבה".
6. CTA "מתחילים לבשל" (disabled when the list is empty). Before the planned start it still starts now; times shift to now.

While cooking: when `currentTrack` is -1 because of a resource, the guided view shows "התנור תפוס עד {time}" instead of an empty card.

- [ ] **Step 1: Failing render tests:** plan shows the start/finish header; tapping "הסרה" on one of two dishes leaves one row and the header updates; with finish 18:00 and 3 recipes the start line shows the time from `planStart`; empty list disables the CTA; with a saved run whose signature no longer matches, the plan (not the run) opens.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement; items live in screen state, `tracks` rebuilt from `resolveItems` on change; resume signature uses `itemsSignature`. **Step 4:** run → PASS.
- [ ] **Step 5:** Screenshots before/after of the plan screen (3 recipes incl. an oven pair at different temperatures), the swap sheet, the late warning, and the "oven busy" state.
- [ ] **Step 6: Commit** `feat(cook-together): clear plan with start and finish, change recipes before cooking`.

### Task 7: "Just cook" mode

**Files:**
- Create: `screens/QuickCookScreen.js`
- Modify: `App.js` (stack route `QuickCook`), `screens/HomeScreen.js`, `screens/MealPlanningScreen.js`
- Test: `screens/__tests__/QuickCookScreen.test.js`

**Interfaces:**
- Consumes: `DishEditor`-style rows (Task 6), `addItem/removeItem/setServings` (Task 5)
- Produces: navigation to `CookTogether` with `{ dishes: items }`.

Screen: title "מבשלים עכשיו", sub "בוחרים מתכונים ומתחילים. בלי תאריכים ובלי חלוקה לארוחות." Search box + category chips (same as cooking day step 2), each row "+ בחירה" → selected rows show a servings stepper. Sticky footer: "{n} מתכונים · כ־{kitchenTotal} במטבח" and CTA "לתוכנית" → CookTogether. Recipes without steps show "אין שלבים" and cannot be picked.

Entry points: Home quick action "מבשלים עכשיו" (flame icon) next to the existing ones; Meal Plan header button "מבשלים עכשיו" next to "✦ מילוי אוטומטי".

- [ ] **Step 1: Failing render tests:** picking two recipes shows "2 מתכונים"; servings stepper changes the count; CTA navigates with `{ dishes: [{ id, servings }, …] }`; a recipe without steps cannot be picked.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Screenshots: Home with the new action, picker with 3 picked, plan screen opened from it.
- [ ] **Step 6: Commit** `feat: just-cook mode, pick recipes and start`.

### Task 8: Cooking day with a finish time and dish changes

**Files:**
- Modify: `util/planStore.js` (`normalizeCookSession`), `components/BatchCooking.js`, `screens/HomeScreen.js`, `screens/MealPlanningScreen.js` (`cookNow` params)
- Test: `util/__tests__/planStore.test.js` (new), `components/__tests__/BatchCooking.test.js` (new)

**Interfaces:**
- Consumes: `FinishBy` (Task 6), `planStart` (Task 4), `kitchenTotal` (Task 3)
- Produces: session field `finishBy: "HH:MM" | null`; CookTogether params `{ picks, people, finishBy, date, fromCookDay: true }`.

Changes:
- Step 1 "מתי": `FinishBy` without day chips under the calendar; default "מתחילים עכשיו" (null).
- Step 3 "התוכנית": stats row shows start time when `finishBy` is set; new "המנות" list (title, `{k} ארוחות`, "החלפה" via `RecipePickerSheet` replacing the id in `picks` and keeping `k`, remove); distribution recomputes automatically (existing `useMemo`).
- Home cooking-day card: "מתחילים ב־{start} כדי לסיים עד {finishBy}" when set; kitchen time from `kitchenTotal`.

- [ ] **Step 1: Failing tests:** `normalizeCookSession` keeps `"18:00"`, drops `"25:00"` and junk to null; BatchCooking step 3 swap replaces the recipe and keeps its meal count; the "במטבח" stat equals `kitchenTotal` (no +20) and the packing line is present.
- [ ] **Step 2–4:** FAIL → implement → PASS; full `npx jest` → PASS.
- [ ] **Step 5:** Screenshots: step 1 with finish time, step 3 with the dish list and start time, Home card with start time, and the 1:13 vs 1:33 bug before/after.
- [ ] **Step 6: Commit** `feat(cooking-day): finish time, computed start, swap dishes`.

### Task 10: Start-time reminder

**Files:**
- Create: `util/reminders.js`
- Modify: `util/prefs.js` (`reminder: { on: true, lead: 15 }`), `screens/SettingsScreen.js`, `screens/MealPlanningScreen.js` (schedule on save), `screens/CookTogetherScreen.js` (quick-cook "תזכירו לי"), `app.json`, `package.json`
- Test: `util/__tests__/reminders.test.js` (mock `expo-notifications`)

**Interfaces:**
- Consumes: `planStart` (Task 4), `kitchenTotal` (Task 3)
- Produces:
  - `reminderTime({ startAt: Date, lead: number, now: Date }) -> Date | null` (null when already past)
  - `scheduleCookReminder({ startAt, finishBy, title, prefs }) -> Promise<string | null>` (cancels the previous one first; no-op when off, on web, or permission denied)
  - `cancelCookReminder() -> Promise<void>`
  - prefs `reminder: { on: boolean, lead: 0 | 15 | 30 | 60 }`

Copy: title "מתחילים לבשל", body "כדי שהכל יהיה מוכן ב־{finishBy}, הגיע הזמן להתחיל ({n} מתכונים)." With lead > 0: "בעוד {lead} דק׳ מתחילים לבשל".

- [ ] **Step 1: Failing tests:** reminder time = start − lead; null when in the past; scheduling while off calls nothing; a second schedule cancels the first id; `normalizePrefs` defaults `{ on: true, lead: 15 }` and rejects lead 7.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Settings screenshot with the reminder switch and lead chips.
- [ ] **Step 6: Commit** `feat: remind me when to start cooking`.

### Task 9: Docs, Linear and PR

- [ ] README "Features": add just-cook mode, finish-by planner and kitchen settings.
- [ ] `npx jest` full run, paste the count into the PR.
- [ ] Push `claude/project-thread-w6gnfv`, open a PR to `main` (note: contains PR #5's commits until #5 merges; merge #5 first).
- [ ] Linear AFI-8: comment with test results and the screenshots; move to Done only after Bar reviews.

---

## Open questions for Bar (defaults above are used unless Bar says otherwise)

1. Kitchen defaults: oven 2 slots and 4 burners, adjustable in Settings. OK?
2. (answered: reminders yes, with a setting) Should "just cook" also be reachable from a recipe page ("לבשל עם עוד מתכונים")? Not in this plan.
3. A reminder notification at the computed start time needs `expo-notifications` (new native dependency, new build). Worth adding next?
