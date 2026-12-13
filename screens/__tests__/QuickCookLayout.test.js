// Yoga's wasm loads on the first layout; a slow machine needs more than the default 5s.
jest.setTimeout(30000);
// The picker laid out as the phone does (Yoga). On Android the title, search and list were not drawn at all.
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock("expo-blur", () => ({ BlurView: () => null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("../../util/prefs", () => {
  const { normalizePrefs } = jest.requireActual("../../util/prefs");
  const prefs = normalizePrefs(null);
  return { usePrefs: () => prefs, getPrefs: () => prefs };
});
jest.mock("../../util/planStore", () => ({ savePlannedCook: jest.fn(async () => {}) }));
jest.mock("../../util/reminders", () => ({ syncPlannedReminder: jest.fn(async () => null) }));
const mockRows = [1, 2, 3, 4, 5, 6].map((id) => ({
  id, title: `מתכון ${id}`, servings: 4, totalTime: "60 דקות", categoryNames: "עיקריות", ingredients: "[]",
  instructions: JSON.stringify({ 1: "מבשלים." }), tags: "[]", est_idx: "[]",
}));
jest.mock("../../util/database", () => ({ fetchAllRecipesWithCategories: jest.fn(async () => mockRows) }));

import React from "react";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import QuickCookScreen from "../QuickCookScreen";
import { nativeLayout, layoutOf, expectOnScreen } from "../../testing/nativeLayout";

const SIZE = { width: 393, height: 852 };
const big = (L, el) => {
  const { frame } = layoutOf(L, el);
  expect(frame.width).toBeGreaterThan(0);
  expect(frame.height).toBeGreaterThan(0);
};

// Noon, so the "מוצע לצהריים" chip is there (the rows are mains). Only the clock is faked.
beforeEach(() =>
  jest.useFakeTimers({
    now: new Date(2026, 11, 12, 12, 0, 0),
    doNotFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate", "queueMicrotask", "nextTick", "requestAnimationFrame", "cancelAnimationFrame", "performance", "hrtime", "requestIdleCallback", "cancelIdleCallback"],
  })
);
afterEach(() => jest.useRealTimers());

async function open() {
  const screen = render(<QuickCookScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() }} />);
  await waitFor(() => expect(screen.getByText("מתכון 1")).toBeTruthy());
  return screen;
}

it("draws the back button, title, search, first recipe and the note with nothing picked", async () => {
  const screen = await open();
  const L = await nativeLayout(screen.toJSON(), SIZE);
  for (const el of [
    screen.getByLabelText("חזרה"),
    screen.getByText("בחר מתכונים לבישול"),
    screen.getByLabelText("חיפוש מתכון"),
    screen.getByLabelText("✦ מוצע לצהריים"),
    screen.getByLabelText("הכל · 6"),
    screen.getByLabelText("מתכון 1"),
    screen.getByText("בחרו מתכון אחד או יותר"),
    screen.getByTestId("pick-1"), // the card checkbox
  ]) {
    expectOnScreen(L, el);
    big(L, el);
  }
  // title above the search, search above the list, footer note under the list
  const y = (el) => layoutOf(L, el).frame.y;
  expect(y(screen.getByText("בחר מתכונים לבישול"))).toBeLessThan(y(screen.getByLabelText("חיפוש מתכון")));
  expect(y(screen.getByLabelText("חיפוש מתכון"))).toBeLessThan(y(screen.getByLabelText("✦ מוצע לצהריים")));
  expect(y(screen.getByLabelText("✦ מוצע לצהריים"))).toBeLessThan(y(screen.getByLabelText("מתכון 1")));
  expect(y(screen.getByLabelText("מתכון 1"))).toBeLessThan(y(screen.getByText("בחרו מתכון אחד או יותר")));
});

it("draws both footer buttons side by side once something is picked", async () => {
  const screen = await open();
  fireEvent.press(screen.getByLabelText("מתכון 1"));
  const L = await nativeLayout(screen.toJSON(), SIZE);
  const now = screen.getByText("מבשלים עכשיו");
  const day = screen.getByText("בוחרים יום");
  for (const el of [now, day, screen.getByLabelText("מתכון 2")]) {
    expectOnScreen(L, el);
    big(L, el);
  }
  const a = layoutOf(L, now).frame;
  const b = layoutOf(L, day).frame;
  expect(Math.abs(a.y - b.y)).toBeLessThan(2); // one row
  expect(a.x + a.width <= b.x || b.x + b.width <= a.x).toBe(true); // not on top of each other
  expect(a.y + a.height).toBeLessThanOrEqual(SIZE.height);
});
