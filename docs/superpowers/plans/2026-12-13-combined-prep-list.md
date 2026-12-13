# AFI-22: Combined prep list for a cooking session

Approved design: `/mnt/project-files/foodfolio-screens/afi-22/prep-mockup.png` (HTML next to it).
Bar's change on approval: the prep step is a **user preference** (Settings switch). Some people prep first, some go
straight to cooking.

## Behaviour

- Pref `prepFirst` (util/prefs.js `normalizePrefs`, default **true**, `p.prepFirst !== false`).
- Settings, section "בזמן הבישול": a toggle row "הכנה מקדימה לפני הבישול", sub
  "חיתוך ומדידה של כל המנות פעם אחת, לפני שמדליקים אש". Same Row/Toggle pattern as the rows next to it.
- CookTogetherScreen phases become `plan | prep | run`.
  - Pref on and the prep list is not empty: the plan shows a glass row under the start buttons:
    title "הכנה מקדימה", sub "N משימות · כ־M דק׳ · חותכים פעם אחת לכל המנות", chevron. Tapping it opens the prep
    phase. "מתחילים עכשיו" also goes to the prep phase first. The plan's "מתחילים" time and the facts line include
    the prep minutes ("כולל M דק׳ הכנה מקדימה"); a finish-by plan starts M minutes earlier, and reminders use that start.
  - Prep phase (same dark cooking background): title "הכנה מקדימה", "X מתוך N · כ־M דק׳ נשארו", a thin progress bar
    (accent color), two sections "חותכים וקולפים" and "מודדים ומניחים בצד", rows with a round check, the ingredient
    name bold + total amount, and under it one entry per dish: the dish's lane color dot + "6 קלופות לעוף".
    Checked rows dim with line-through. Footer: primary Button "מוכן, מתחילים לבשל" and a text button "לדלג".
    ✕ returns to the plan. Both footer actions start the run; "מוכן" starts it with prep done, "לדלג" without.
  - Run with prep done: steps that are only knife/measure work fully covered by the prep list are already done
    (removed from the tracks, so timings shrink); steps that mix prep with cooking keep their text and show a small
    tag under the text (Guided current card + "אחר כך" list, Board too): "✓ <ingredients> כבר חתוכים מההכנה"
    (use correct Hebrew agreement simply: "כבר מוכן מההכנה" is fine when unsure). A quiet line in the Guided view
    "N שלבי חיתוך כבר בוצעו בהכנה" is optional.
  - Checked prep items and whether prep was done are saved with the cook run (planStore saveCookRun) so resume
    rebuilds the same tracks and the prep phase keeps its checks if the app closes mid-prep.
  - Pref off: no row, no prep phase, nothing else changes (existing tests must keep passing untouched in behaviour).
- No emojis, no new colored icons. Calm, restrained (Bar rejected noisy designs).

## Prep list logic (pure, `util/prepList.js`, no React)

`buildPrepList(tracks)` (tracks from buildTracks, which have steps text, ingredients `{name,label,group}`, color, short,
factor) or from resolved items, whichever is cleaner. Returns
`{ cut: [entry], measure: [entry], minutes, count }`, entry =
`{ key, name, total: "8 שיניים", uses: [{ track: n, color, short, text: "6 קלופות" }] }`.

- A step is prep when it has a prep verb: קוצצים/לקצוץ, חותכים, פורסים, מקלפים/קולפים, מגררים, סוחטים, כותשים,
  טוחנים, שוטפים, מנקים (keep the list in one constant; reuse PREP_WORDS from cookSession.js where it fits,
  but מערבבים/מסדרים/יוצרים are not prep).
- Which ingredients a step names: reuse the name matching that `annotateStep` in util/stepQuantities.js already does
  (export a small helper such as `stepMentions(text, ingredients)` from that file rather than duplicating it).
- Per use: the verb's participle form (קצוץ/קצוצים, חתוך, פרוס, קלוף, מגורר, סחוט, כתוש, טחון, שטוף) and an optional
  shape word that follows the ingredient or verb ("לרבעים", "לטבעות", "לקוביות", "דק", "גס").
- "measure" section: ingredients that a שוטפים step names (rice, lentils) and spices (department/known spice names
  and units כפית/כף) used in the chosen dishes. Keep it small; skip salt/pepper/oil/water.
- Merge across dishes by normalized ingredient name (strip ה־, plural/singular handled loosely through the
  existing clean/normalize helpers). Sum amounts with util/unitConversion.js when units are compatible; otherwise
  show the per-dish amounts only.
- Minutes: about 2 per cut entry, 1 per measure entry, rounded up to 5.
- `prepCoverage(tracks, list)`: per step, `"done"` (only prep work, all its ingredients in the list) or `"tagged"`
  (has prep plus other work) or null. buildTracks (or a small wrapper) uses it to drop "done" steps when prep was
  done. Keep track/step indices consistent for resume.

## Code rules (Bar)

- Reusable components: put the prep view in `components/PrepList.js` (pure props), reuse `components/UI/glass.js`
  (Glass, PressableScale), `components/UI/Button.js`, `constants/theme.js` tokens. No raw colors outside theme.js
  (themeColors test enforces it). Add semantic tokens to theme.js if needed.
- Telemetry: add `cook_prep_started` / `cook_prep_finished` (with `skipped`, `item_count`) events in
  constants/telemetryEvents.js if the existing pattern makes that simple; anonymous counts only.
- RTL on native: no absolute `left` positioning; see native gotchas in docs/ or memory.

## Tests

- `util/__tests__/prepList.test.js`: seeded recipes (util/devSeed.js) merge garlic across dishes, totals, uses,
  shape words, measure section, coverage done/tagged, empty list for recipes without prep.
- `util/__tests__/prefs.test.js`: prepFirst default and toggle.
- RNTL flow test `screens/__tests__/CookTogetherPrep.test.js` (same setup as CookTogetherPlan/CookFlows tests):
  pref on → row visible → "מתחילים עכשיו" → prep → check a row → "מוכן, מתחילים לבשל" → run without the pure prep
  step and with the tag; "לדלג" → run with all steps; pref off → straight to run, no row; resume keeps prep state.
- Settings toggle test (like SettingsReminder.test.js).
- Native layout test with testing/nativeLayout.js: prep phase footer and rows are on screen at 393x852.
- `npx jest` fully green.

## Screenshots

Web preview (`npx expo start --web`, devSeed auto-loads) with Playwright, 390x844, deviceScaleFactor 2.
Before (from main, before changes) and after: cooking plan, Settings "בזמן הבישול", prep phase (with 2 checked),
guided run after prep. Save to `/mnt/project-files/foodfolio-screens/afi-22/` as `*-before-after.png` side by side
(prep phase is new: show it alone as `prep-phase.png`).
