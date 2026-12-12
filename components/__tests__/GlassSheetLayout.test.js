// Yoga's wasm loads on the first layout; a slow machine needs more than the default 5s.
jest.setTimeout(30000);
// Lays the cooking-day sheet out the way the phone does (Yoga), at the height MealPlanningScreen gives it.
// Regression: GlassSheet's drag wrapper did not grow, so BatchCooking's `flex: 1` root collapsed to 0, its absolute footer
// floated above the sheet and its scroll area vanished.
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-blur", () => ({ BlurView: () => null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("../../util/prefs", () => {
  const { normalizePrefs } = jest.requireActual("../../util/prefs");
  return { usePrefs: () => normalizePrefs(null), getPrefs: () => normalizePrefs(null) };
});
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("../../util/database", () => ({ getMeta: jest.fn(), setMeta: jest.fn() }));

import React from "react";
import { Dimensions } from "react-native";
import { render, fireEvent, screen, act } from "@testing-library/react-native";
import { GlassSheet } from "../UI/glass";
import BatchCooking from "../BatchCooking";
import { nativeLayout, layoutOf, expectOnScreen } from "../../testing/nativeLayout";

const WIN = { width: 393, height: 852 };
const recipe = (id, title) => ({
  id, title, cat: ["עיקריות"], tags: [], time: 45, servings: 4, fridge: 5, steps: ["א", "ב"], row: { ingredients: "[]" },
});
const recipes = [recipe(1, "מג׳דרה"), recipe(2, "פסטה")];

beforeEach(() => {
  jest.spyOn(Dimensions, "get").mockReturnValue({ ...WIN, scale: 2, fontScale: 1 });
});
afterEach(() => jest.restoreAllMocks());

const mount = () =>
  render(
    <GlassSheet visible onClose={jest.fn()} style={{ height: WIN.height * 0.9 }}>
      <BatchCooking recipes={recipes} meals={["צהריים", "ערב"]} session={null} onSave={jest.fn()} onShopping={jest.fn()} onCookNow={jest.fn()} toast={jest.fn()} onClose={jest.fn()} />
    </GlassSheet>
  );

const lay = () => nativeLayout(screen.toJSON(), WIN);

// the footer button must sit inside the sheet, under the title, with the title and first item drawn
async function expectStep({ title, footer, first }) {
  const L = await lay();
  const sheet = layoutOf(L, screen.getByTestId("sheet-drag")).frame;
  const t = screen.getByText(title);
  const f = screen.getByText(footer);
  const first_ = screen.getByText(first);
  expectOnScreen(L, t);
  expectOnScreen(L, first_);
  expectOnScreen(L, f);
  expect(sheet.height).toBeGreaterThan(WIN.height * 0.8);
  const tf = layoutOf(L, t).frame;
  const ff = layoutOf(L, f).frame;
  expect(ff.y).toBeGreaterThan(tf.y + tf.height);
  expect(ff.y).toBeGreaterThanOrEqual(sheet.y);
  expect(ff.y + ff.height).toBeLessThanOrEqual(sheet.y + sheet.height + 1);
}

it("step 1: title, content and the continue button are inside the sheet", async () => {
  mount();
  await expectStep({ title: "מתי מבשלים?", footer: "המשך", first: "מתי רוצים לסיים" });
});

it("step 2: the recipe list and the footer button are inside the sheet", async () => {
  mount();
  fireEvent.press(screen.getByText("המשך"));
  await expectStep({ title: "מה מבשלים?", footer: "בחרו לפחות מתכון אחד", first: "מג׳דרה" });
});

it("step 3: the dishes and the save buttons are inside the sheet", async () => {
  mount();
  fireEvent.press(screen.getByText("המשך"));
  fireEvent.press(screen.getByLabelText("מג׳דרה"));
  fireEvent.press(screen.getByText("המשך"));
  await expectStep({ title: "התוכנית", footer: "לבשל כבר עכשיו", first: "המנות" });
  const L = await lay();
  const sheet = layoutOf(L, screen.getByTestId("sheet-drag")).frame;
  const save = layoutOf(L, screen.getByText(/^שמירה ל/)).frame;
  expect(save.y).toBeGreaterThanOrEqual(sheet.y);
});
