# Liquid Glass redesign of Home, cooking day and cooking together (AFI-10)

Approved by Bar on 2026-12-11 from the mockups in
`/mnt/project-files/foodfolio-screens/afi-10/liquid-glass-mockups.png`
(HTML source: `/mnt/project-files/foodfolio-screens/afi-10/glass.html`; the
individual screens are `/tmp/shots/glass-{home,add,when,pick,cook}.png` when present).
Open the PNG and HTML before starting: match them closely.

Built on top of the AFI-8 branch (PR 7). **Presentation only**: never change
scheduling or data logic in `util/` (cookSession.js, kitchen.js, cookItems.js,
planner.js, planStore.js…). Keep every behaviour AFI-8 added, in particular:
- Cook Together board: the blocked state "מחכים לתנור עד …".
- BatchCooking step 3: buttons disabled when the dish list is empty.
- Home "מבשלים עכשיו" card, DishEditor, FinishBy, QuickCookScreen.

The app is Hebrew, RTL. Test on the web preview (`npx expo start --web`), which
auto-seeds sample recipes. Run `npx jest` before you finish; all tests must pass.

## Design language (iOS 26 Liquid Glass, see the apple-design guidelines)

- **Glass is a floating functional layer** over content: tab bar, toolbar buttons,
  sheets, the + button, panels over photos. Content runs edge to edge under it.
- Glass look in RN: `expo-blur` `BlurView` (intensity ~40–60, tint light / dark /
  systemChromeMaterial) + a translucent white gradient fill + a 1px bright border
  (`rgba(255,255,255,.5–.9)`) + a soft shadow. On web BlurView uses backdrop-filter.
- Shapes are capsules and large concentric radii: tab bar 32, sheets 40–46, cards 26,
  rows 22. Buttons are capsules or circles (44px).
- Type (Heebo): large title 34/800, letterSpacing -0.7; title3 20/700; body 17;
  subheadline 15 secondary; footnote 13 secondary. Hierarchy by weight, not many sizes.
- Colours: background `#F4F3EF`, label `#121310`, secondary `rgba(18,19,16,.6)`,
  tertiary `.36`, separators `.09`, fills `rgba(118,118,110,.12)`, accent `#2E8B57`.
  Cook screens are dark (`#0B0A08`) with a soft ambient glow in the current dish colour.
- Secondary info is quiet: fridge life is plain footnote text "5 ימים במקרר" /
  "עדיף טרי", no coloured tags or snowflake pills.
- Motion: every pressable scales to ~0.96 on press-in with a spring
  (Animated.spring, damping ratio 1, response ~0.3s → use `speed`/`bounciness: 0`
  or stiffness/damping equivalent). Sheets: spring with slight bounce only after a
  flick (drag release velocity). Reduce Motion (`AccessibilityInfo.isReduceMotionEnabled`
  + change listener) → no scale/slide, short opacity fades. Reduce Transparency
  (`isReduceTransparencyEnabled`, iOS) → glass becomes a solid surface.

## Shared foundation (task 1, must land first)

- `npx expo install expo-blur`.
- `constants/theme.js`: add `G` (glass/surface colours above), `T` (type styles),
  `R` (radii), `SPRING` presets. Keep `C`/`F` for existing screens.
- `components/UI/glass.js`:
  - `useReducedMotion()`, `useReducedTransparency()` hooks.
  - `<Glass variant="light|dark|tint|clear" radius style>` — BlurView + fill +
    highlight border + shadow; solid when reduced transparency.
  - `<PressableScale onPress style scaleTo={0.96}>` — spring press feedback,
    fires on press-in visually, respects reduced motion, passes accessibility props.
  - `<GlassButton icon|label variant size>` built from the two above.
  - `<GlassSheet visible onClose>` — floating sheet (inset 8px, radius 44) over a dim
    scrim; grabber; drag down follows the finger 1:1 (PanResponder), on release
    project with velocity (`v/1000*0.998/(1-0.998)`) and either spring back or close;
    reduced motion → fade.
- `components/MyTabs.js`: floating glass capsule tab bar (inset 16, bottom = safe area
  + 10, height 64) with 4 tabs (היום, מתכונים, תכנון, קניות; selected tab gets a soft
  inner capsule and accent colour; keep the shopping badge), plus a separate 64px
  green tinted glass **+** circle beside it (left side in RTL). Tapping + opens an
  anchored glass menu that grows from the button (scale from its corner + fade, spring):
  "מקישור" (אתר, אינסטגרם, טיקטוק), "מצילום מסך" (או תמונה של מתכון),
  "כתיבה ידנית", "מקובץ PDF"; a dim/blur scrim; the + turns into ✕.
  Each item navigates to `AddRecipe` with `{ start: "link"|"screenshot"|"manual"|"pdf", at: Date.now() }`.
  Screens must add bottom padding so content scrolls under the floating bar
  (export a `TAB_BAR_SPACE` constant).
- `screens/AddRecipeScreen.js`: honour `route.params.start` (focus the link field /
  open the image picker / go straight to the manual form / open the PDF picker if one
  exists, else the link form). Do not change import logic.

## Home (task 2) — `screens/HomeScreen.js`

Per `glass-home.png`: full-bleed hero (top ~470px) with tonight's dish photo via
`RecipeImage` (fallback: its tint gradient), dark gradient at top and bottom for
legibility; floating glass circle buttons (search → All Recipes search, avatar/settings
→ Settings); date + large title "ערב טוב" (keep existing greeting logic) in white over
the photo; a glass panel over the lower photo with "הערב · time", the dish name, a
light glass capsule "מתחילים לבשל" and time/servings. Then: week strip of capsule
days (today filled dark, dots for planned meals), "יום בישול" row card (orange icon
tile, chevron) that opens the cooking day, the AFI-8 "מבשלים עכשיו" card restyled as
glass, then the existing sections (today's meals, recently added) in the new style
(white 26-radius groups, inset hairlines, horizontal cards with 18-radius images).
Keep all navigation and data behaviour.

## Cooking day (task 3) — `components/BatchCooking.js`, `screens/MealPlanningScreen.js`, `components/DishEditor.js`, `components/FinishBy.js`

Per `glass-when.png` and `glass-pick.png`. Present the cooking day flow in a
`GlassSheet` over the plan screen (opened from Home's card / `openCookDay` param and
from the plan tab's segment). Header: grabber, glass circle close/back button, page
dots (active = wide accent pill), large question title per step ("מתי מבשלים?",
"מה מבשלים?", step 3 title). Step 1: horizontal day capsules (selected dark, covered
days accent tint), footnote "האוכל מכסה עד …", grouped list with glass capsule
steppers (− value +) for ימים / סועדים and capsule toggles for meals. Step 2: chips,
grouped list rows with 40px rounded thumbnails, title, footnote "45 דק׳ · 5 ימים במקרר",
round check (tinted glass when on). Floating glass footer: summary + "השלמה אוטומטית"
link + tinted glass capsule CTA. Step 3 and DishEditor/FinishBy: same language.
Fix the DishEditor row where × overlaps "החלפה".

## Cooking together (task 4) — `screens/CookTogetherScreen.js`, `screens/QuickCookScreen.js`, Settings sections "המטבח שלי" / "תזכורות"

Per `glass-cook.png`: dark screen, ambient radial glow in the current recipe tint,
top row of dark glass circles (close, timers) and a dark glass segmented control
(מודרך / לוח). Big tabular countdown (72px, weight 300, `fontVariant: ['tabular-nums']`)
with "הכל מוכן ב־HH:MM" above. Current step on a dark glass card (dot in recipe
colour, "recipe · שלב x מתוך y", step text 28/700). "במקביל" list of dark glass rows
with timer rings (react-native-svg is NOT installed: draw rings with a View border
trick or a simple progress bar; do not add native deps besides expo-blur) and the
blocked "מחכים לתנור עד …" state. Bottom: dark glass circle (back) + white capsule
"סיימתי, הלאה". Board view, kitchen plan screen and finish screen in the same
language. QuickCookScreen and the two Settings sections: restyle with Glass/grouped lists.

## Done means
- `npx jest` passes; add render tests for `Glass`/`PressableScale` (reduced motion and
  reduced transparency paths) and for the + menu navigation params.
- No logic changes in `util/`.
- Web preview runs with no console errors.
